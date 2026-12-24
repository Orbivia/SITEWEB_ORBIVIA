const eol = '\r\n';
const encoder = new TextEncoder();
const utf8 = s => encoder.encode(s);
const binary64 = bytes => {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  let s = '';
  for (let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
};
const encodeHeader = value => '=?UTF-8?B?'+binary64(utf8(value))+'?=';
const encodedParts = function* (bytes) {
  for(let i=0;i<bytes.length;i+=57*128) {
    const b=binary64(bytes.subarray(i,i+57*128));
    yield b.replace(/.{1,76}/g,'$&'+eol);
  }
};
export const recipient = 'pierre.charlier@orbivia.fr';
export const validEmail = s => /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s) && s.length<=254;
export async function* mime({from,reply,subject,body,attachment,ref,to=recipient,autoReply=false}) {
  if (!validEmail(from)||!validEmail(reply)||!validEmail(to)) throw Error('address');
  const boundary='orbivia-'+crypto.randomUUID();
  const head=[`From: Orbivia Formulaires <${from}>`,`To: ${to}`,`Reply-To: ${reply}`,`Subject: ${encodeHeader(subject)}`,`Date: ${new Date().toUTCString()}`,`Message-ID: <${ref}@orbivia.fr>`,'MIME-Version: 1.0'];
  if(autoReply)head.push('Auto-Submitted: auto-replied','X-Auto-Response-Suppress: All');
  const plain=['Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',''];
  if (!attachment) yield [...head,...plain].join(eol);
  else yield [...head,`Content-Type: multipart/mixed; boundary="${boundary}"`,'',`--${boundary}`,...plain].join(eol);
  yield* encodedParts(utf8(body));
  if (attachment) {
    const name=attachment.name.normalize('NFKD').replace(/[^A-Za-z0-9._ -]/g,'_').slice(-100);
    yield [`--${boundary}`,'Content-Type: application/octet-stream','Content-Transfer-Encoding: base64',`Content-Disposition: attachment; filename="${name}"`,'',''].join(eol);
    // Groups of 57 input bytes fill one MIME line without carrying partial groups.
    const fp=attachment.stream().getReader();
    let pending=new Uint8Array();
    try {
      while(true) {
        const {value,done}=await fp.read(); if(done)break;
        const chunk=new Uint8Array(pending.length+value.length);
        chunk.set(pending);chunk.set(value,pending.length);
        const cut=chunk.length-chunk.length%57;
        yield* encodedParts(chunk.subarray(0,cut));pending=chunk.slice(cut);
      }
      yield* encodedParts(pending);
    } finally {fp.releaseLock();}
    yield `--${boundary}--`+eol;
  }
}
async function deliver(connect,env,msg,to,autoReply=false) {
  const from=env.SMTP_USER;
  if(!validEmail(to)||!validEmail(from??'')||!from.endsWith('@orbivia.fr')||!env.SMTP_PASSWORD)throw Error('config');
  const socket=connect({hostname:'smtp.ionos.fr',port:465},{secureTransport:'on'});
  const timer=setTimeout(()=>{socket.close().catch(()=>{});},15000);
  const rd=socket.readable.getReader(), wr=socket.writable.getWriter();
  let buf=''; const decoder=new TextDecoder();
  const write=s=>wr.write(utf8(s));
  async function response(...expected) {
    let line;
    do{
      while(!buf.includes(eol)){
        const {value,done}=await rd.read();if(done)throw Error('socket_closed');
        buf+=decoder.decode(value,{stream:true}); if(buf.length>32768)throw Error('reply_limit');
      }
      const i=buf.indexOf(eol);line=buf.slice(0,i);buf=buf.slice(i+2);
      if(!/^[0-9]{3}[- ]/.test(line))throw Error('smtp_reply_format');
    }while(line[3]==='-');
    if(!expected.includes(Number(line.slice(0,3))))throw Error('smtp_status_'+line.slice(0,3));
  }
  async function cmd(text,...expect){await write(text+eol); await response(...expect);}
  try{
    await response(220);
    await cmd('EHLO orbivia.fr',250);
    await cmd('AUTH LOGIN',334);
    await cmd(binary64(utf8(from)),334);
    await cmd(binary64(utf8(env.SMTP_PASSWORD)),235);
    await cmd('MAIL FROM:<'+from+'>',250);
    await cmd('RCPT TO:<'+to+'>',250,251);
    await cmd('DATA',354);
    let batch='';
    for await(const part of mime({...msg,from,to,autoReply})){
      batch+=part;
      if(batch.length>=32768){await write(batch);batch='';}
    }
    await write(batch+'.'+eol); await response(250);
  } finally {clearTimeout(timer);rd.releaseLock();wr.releaseLock();socket.close().catch(()=>{});}
}

export function sendSMTP(connect,env,msg){return deliver(connect,env,msg,recipient);}
export function sendAcknowledgement(connect,env,{reply,kind,ref}) {
  if(!validEmail(reply)||!['contact','projet','fdm'].includes(kind)||!/^[a-f0-9-]{36}$/.test(ref))throw Error('ack_address');
  if(reply.toLowerCase()===recipient)return;
  const label={contact:'message',projet:'demande de projet',fdm:'demande de devis impression 3D'}[kind];
  const body=['Bonjour,','','Votre envoi a été transmis à Orbivia.','Objet : '+label,'Référence : '+ref,'','Nous reviendrons vers vous après examen de votre demande. Cet accusé ne vaut ni devis, ni commande.','','Vous pouvez répondre à ce message en conservant la référence.','','ORBIVIA | Bureau d’études','orbivia.fr'].join(eol);
  return deliver(connect,env,{reply:recipient,subject:'Orbivia | Accusé de réception '+ref.slice(0,8),body,ref:ref+'-ack'},reply,true);
}
