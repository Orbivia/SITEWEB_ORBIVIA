export async function acknowledge(env,msg,send){
    // Désactivé par défaut. Sans les trois limiteurs, aucune émission client.
    if(env.ACKNOWLEDGEMENTS_ENABLED!=='1'||!msg.ip||!env.ACK_GLOBAL||!env.ACK_IP||!env.ACK_EMAIL)return;
    if(!(await env.ACK_GLOBAL.limit({key:'ack'})).success)return;
    const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
    if(!(await env.ACK_IP.limit({key:await digest(msg.ip)})).success)return;
    if(!(await env.ACK_EMAIL.limit({key:await digest(msg.reply.toLowerCase())})).success)return;
    await send(env,msg);
}
