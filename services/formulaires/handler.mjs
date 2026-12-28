import {validEmail} from './smtp.mjs';
import {validatedFdm,signedIntake} from './intake.mjs';
export const MAX_FILE=5_000_000;
const LIMIT=MAX_FILE+60_000;
const allowed=new Set(['https://orbivia.fr','https://www.orbivia.fr']);
const subjects={contact:'Orbivia | Nouveau contact',projet:'Orbivia | Demande de projet',fdm:'Orbivia | Demande de devis impression 3D',retractation:'Orbivia | Rétractation à traiter'};
const text=(d,k,n)=>typeof d.get(k)==='string'?d.get(k).trim().slice(0,n):'';
export function createHandler({send,verify}) {
  return async (r,env) => {
    const receivedAt=new Date().toISOString();
    const origin=r.headers.get('origin')??'';
    const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','Vary':'Origin'};
    if(allowed.has(origin))headers['Access-Control-Allow-Origin']=origin;
    const out=(status,values)=>Response.json(values,{status,headers});
    if(new URL(r.url).pathname!=='/demande')return out(404,{ok:false});
    if(!allowed.has(origin))return out(403,{ok:false});
    if(r.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS'}});
    if(r.method!=='POST')return out(405,{ok:false});
    if(!/^multipart\/form-data;/i.test(r.headers.get('content-type')??''))return out(415,{ok:false});
    const bytes=Number(r.headers.get('content-length'));
    if(!Number.isSafeInteger(bytes)||bytes<=0||bytes>LIMIT)return out(413,{ok:false,error:'taille'});
    let d;
    try{
      const reader=r.body.getReader(), chunks=[];
      let total=0;
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        total+=value.byteLength;
        if(total>bytes){reader.cancel().catch(()=>{});return out(413,{ok:false,error:'taille'});}
        chunks.push(value);
      }
      if(total!==bytes)return out(400,{ok:false});
      d=await new Response(new Blob(chunks),{headers:{'Content-Type':r.headers.get('content-type')}}).formData();
    }catch{return out(400,{ok:false});}
    const seen=new Set();
    for(const [key,value] of d){
      if(seen.has(key)||((key==='attachment')!==(typeof value!=='string')))return out(400,{ok:false});
      seen.add(key);
    }
    const file=d.get('attachment');
    if(file&&file.name&&!file.size)return out(400,{ok:false,error:'format'});
    if(text(d,'_honey',200))return out(400,{ok:false});
    const kind=text(d,'kind',12),reply=text(d,'email',255),message=text(d,'message',4000),summary=text(d,'recapitulatif',16000);
    const withdrawal=kind==='retractation';
    const name=typeof d.get('name')==='string'?d.get('name').trim():'';
    const contract=typeof d.get('commande')==='string'?d.get('commande').trim():'';
    if(withdrawal){
      if(env.ORBIVIA_WITHDRAWAL_ENABLED!=='true')return out(503,{ok:false,error:'relais'});
      const keys=new Set(['kind','name','commande','email','confirmation','_honey','cf-turnstile-response']);
      if([...d.keys()].some(k=>!keys.has(k))||bytes>20000||d.get('kind')!=='retractation'||
         !name||name.length>100||!contract||contract.length>150||/[\x00-\x1f\x7f]/.test(name+contract)||
         typeof d.get('email')!=='string'||d.get('email').trim().length>254||
         d.get('confirmation')!=='oui')return out(400,{ok:false});
    }
    if(!Object.hasOwn(subjects,kind)||!validEmail(reply)||(!withdrawal&&!message&&!summary))return out(400,{ok:false});
    const tel=text(d,'telephone',40),call=text(d,'retour',12)==='rappel';
    if(call&&!tel)return out(400,{ok:false});
    const files=d.getAll('attachment').filter(f=>typeof f!=='string'&&f.size>0);
    if(files.length>1||files.length&&kind!=='fdm')return out(400,{ok:false});
    const attachment=files[0];
    if(attachment&&!/\.(stl|3mf|step|stp)$/i.test(attachment.name))return out(400,{ok:false,error:'format'});
    if(attachment&&attachment.size>MAX_FILE)return out(413,{ok:false,error:'taille'});
    const fdm=kind==='fdm'?validatedFdm(d):null;
    if(kind==='fdm'&&!fdm)return out(400,{ok:false,error:'parametres'});
    const token=text(d,'cf-turnstile-response',2048);
    if(!token)return out(403,{ok:false,error:'verification'});
    try{
      const hostname=new URL(origin).hostname;
      if(!await verify(env,token,hostname))return out(403,{ok:false,error:'verification'});
    }catch{return out(503,{ok:false,error:'verification'});}
    const ref=crypto.randomUUID();
    if(withdrawal){
      const submittedAt=receivedAt;
      const declaration='Je vous notifie par la présente ma rétractation du contrat indiqué ci-dessous.';
      const receipt={ref,submittedAt,name,contract,email:reply,declaration};
      const statement=[declaration,'Nom : '+name,'Contrat : '+contract,'E-mail : '+reply].join('\r\n');
      const acknowledgement=['Objet : Accusé de réception de votre déclaration de rétractation','', 'Bonjour,','Nous accusons réception de votre déclaration de rétractation ci-dessous.','Référence : '+ref,'Date et heure de soumission (UTC, horodatage serveur) : '+submittedAt,'',statement,'','Cet accusé confirme la réception de votre déclaration, sans préjuger de ses suites.','Orbivia'].join('\r\n');
      const body=['DEMANDE DE RÉTRACTATION — ACCUSÉ À ADRESSER SANS RETARD','Vérifier la référence et l’adresse indiquée. Répondre manuellement ; aucune annulation ni aucun remboursement automatique.','',acknowledgement].join('\r\n');
      try{await send(env,{kind,reply,subject:subjects[kind],body,ref});}
      catch(e){return out(502,{ok:false,error:e?.message==='incertain'?'incertain':'relais'});}
      return out(200,{ok:true,ref,receipt});
    }
    let intake;
    if(fdm){
      try{intake=await signedIntake(env.ORBIVIA_INTAKE_ED25519_PKCS8,env.ORBIVIA_INTAKE_ED25519_PUBLIC,{ref,ts:Math.floor(Date.now()/1000),email:reply,fdm,attachment});}
      catch{return out(503,{ok:false,error:'relais'});}
    }
    const lines=['Référence : '+ref,'E-mail : '+reply];
    for(const [k,l,n] of [['name','Nom / entreprise',100],['telephone','Téléphone',40],['disponibilites','Disponibilités',180],['projet_reference','Projet de référence',100],['page_origine','Origine',100]]){const v=text(d,k,n);if(v)lines.push(l+' : '+v);}
    if(call)lines.push('Préférence : rappel');
    if(message)lines.push('','Message :',message);
    if(summary)lines.push('','Récapitulatif déclaratif :',summary);
    try{await send(env,{kind,reply,subject:subjects[kind],body:lines.join('\r\n'),attachment,ref,...(intake?{intake}:{})});}
    catch(e){return out(502,{ok:false,error:e?.message==='incertain'?'incertain':'relais'});}
    return out(200,{ok:true,ref});
  };
}
