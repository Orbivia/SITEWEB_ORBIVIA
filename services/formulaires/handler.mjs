import {validEmail} from './smtp.mjs';
export const MAX_FILE=5_000_000;
const LIMIT=MAX_FILE+60_000;
const allowed=new Set(['https://orbivia.fr','https://www.orbivia.fr']);
const subjects={contact:'Orbivia | Nouveau contact',projet:'Orbivia | Demande de projet',fdm:'Orbivia | Demande de devis impression 3D',retractation:'Orbivia | Rétractation à traiter'};
const text=(d,k,n)=>typeof d.get(k)==='string'?d.get(k).trim().slice(0,n):'';
export function createHandler({send,verify}) {
  return async (r,env) => {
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
    let d;try{d=await r.formData();}catch{return out(400,{ok:false});}
    if(text(d,'_honey',200))return out(400,{ok:false});
    const kind=text(d,'kind',12),reply=text(d,'email',255),message=text(d,'message',4000),summary=text(d,'recapitulatif',16000);
    const withdrawal=kind==='retractation';
    const name=text(d,'name',101), contract=text(d,'commande',151);
    if(withdrawal&&(!name||name.length>100||!contract||contract.length>150||/[\r\n]/.test(name+contract)||d.get('confirmation')!=='oui'))return out(400,{ok:false});
    if(!Object.hasOwn(subjects,kind)||!validEmail(reply)||(!withdrawal&&!message&&!summary))return out(400,{ok:false});
    const tel=text(d,'telephone',40),call=text(d,'retour',12)==='rappel';
    if(call&&!tel)return out(400,{ok:false});
    const files=d.getAll('attachment').filter(f=>typeof f!=='string'&&f.size>0);
    if(files.length>1||files.length&&kind!=='fdm')return out(400,{ok:false});
    const attachment=files[0];
    if(attachment&&!/\.(stl|3mf|step|stp)$/i.test(attachment.name))return out(400,{ok:false,error:'format'});
    if(attachment&&attachment.size>MAX_FILE)return out(413,{ok:false,error:'taille'});
    const token=text(d,'cf-turnstile-response',2048);
    if(!token)return out(403,{ok:false,error:'verification'});
    try{
      const hostname=new URL(origin).hostname;
      if(!await verify(env,token,hostname))return out(403,{ok:false,error:'verification'});
    }catch{return out(503,{ok:false,error:'verification'});}
    const ref=crypto.randomUUID();
    if(withdrawal){
      const submittedAt=new Date().toISOString();
      const declaration='Je vous notifie par la présente ma rétractation du contrat indiqué ci-dessous.';
      const receipt={ref,submittedAt,name,contract,email:reply,declaration};
      const body=['DEMANDE DE RÉTRACTATION','Référence de réception : '+ref,'Date et heure UTC : '+submittedAt,'Nom : '+name,'Contrat : '+contract,'Adresse de réception : '+reply,'',declaration].join('\r\n');
      try{await send(env,{reply,subject:subjects[kind],body,ref});}
      catch{return out(502,{ok:false,error:'relais'});}
      return out(200,{ok:true,ref,receipt});
    }
    const lines=['Référence : '+ref,'E-mail : '+reply];
    for(const [k,l,n] of [['name','Nom / entreprise',100],['telephone','Téléphone',40],['disponibilites','Disponibilités',180],['projet_reference','Projet de référence',100],['page_origine','Origine',100]]){const v=text(d,k,n);if(v)lines.push(l+' : '+v);}
    if(call)lines.push('Préférence : rappel');
    if(message)lines.push('','Message :',message);
    if(summary)lines.push('','Récapitulatif déclaratif :',summary);
    try{await send(env,{reply,subject:subjects[kind],body:lines.join('\r\n'),attachment,ref});}
    catch{return out(502,{ok:false,error:'relais'});}
    return out(200,{ok:true,ref});
  };
}
