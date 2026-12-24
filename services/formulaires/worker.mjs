import {connect} from 'cloudflare:sockets';
import {acknowledge} from './ack.mjs';
import {createHandler} from './handler.mjs';
import {sendSMTP,sendAcknowledgement} from './smtp.mjs';
const fetchHandler=createHandler({
  send:(env,message)=>sendSMTP(connect,env,message),
  acknowledge:(env,msg)=>acknowledge(env,msg,(e,m)=>sendAcknowledgement(connect,e,m)),
  verify:async (env,token,hostname)=>{
    if(!env.TURNSTILE_SECRET)return false;
    const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token}),signal:AbortSignal.timeout(6000),
    });
    const data=await r.json();return data.success===true&&data.hostname===hostname&&data.action==='orbivia_form';
  }
});
export default {fetch: fetchHandler};
