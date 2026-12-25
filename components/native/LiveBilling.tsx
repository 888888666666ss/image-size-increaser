"use client";
import {useEffect,useRef,useState} from "react";
import {AccountArea,useAccount,refreshAccount} from "@/components/AccountArea";
type LiveStatus={active:boolean;ready:boolean;freeDailyLimit:number|null};
const initial:LiveStatus={active:false,ready:false,freeDailyLimit:null};
let last:LiveStatus|null=null,pending:Promise<LiveStatus>|null=null;
function getStatus(){
 if(typeof window==="undefined"||window.location.origin!=="https://increaserimagesize.online")return Promise.resolve(initial);
 if(last)return Promise.resolve(last);
 pending??=fetch("/api/pay/status",{credentials:"same-origin",cache:"no-store"}).then(r=>r.ok?r.json():null).then(o=>{last=o?.mode==="prod"?{active:true,ready:o.publicSalesAllowed===true&&o.live_checkout_ready===true,freeDailyLimit:o.freeDailyLimit===1?1:null}:initial;return last;}).catch(()=>initial).finally(()=>{pending=null});
 return pending;
}
export function useLiveStatus():LiveStatus{
 const [status,setStatus]=useState<LiveStatus>(initial);useEffect(()=>{let active=true;void getStatus().then(s=>{if(active)setStatus(s)});return()=>{active=false}},[]);return status;
}
export function LiveAccount(){const {active}=useLiveStatus();return active?<AccountArea planName={p=>p==="pro-monthly"?"Pro (monthly)":p==="pro-yearly"?"Pro (annual)":p==="free"?"Free":p} portalHref="/pricing/#subscription-support" labels={{manage:"Manage subscription"}}/>:null}
export function LiveFreeLimit(){const {freeDailyLimit}=useLiveStatus();return freeDailyLimit===1?<li>One free verified export per UTC day, per browser or signed-in account.</li>:null}
export function LivePricingIntro(){const {ready}=useLiveStatus();return <p role="status">{ready?"Choose Monthly or Annual, then sign in and review the full amount at secure Waffo checkout.":"Free image processing is available. Paid subscriptions are being verified and are not yet open for public checkout."}</p>}
export function LiveCheckout({plan}:{plan:string}){
 const {active,ready}=useLiveStatus();
 return active?<LiveCheckoutInner plan={plan} ready={ready}/>:<span className="secondary button" aria-disabled="true">Not yet available for purchase</span>;
}
function LiveCheckoutInner({plan,ready}:{plan:string;ready:boolean}){
 const a=useAccount(), [message,setMessage]=useState(""),[busy,setBusy]=useState(false);const inFlight=useRef(false);
 const annual=plan==="pro-yearly";const offer=annual?"$60/year":"$6.99/month";
 useEffect(()=>{if(new URLSearchParams(window.location.search).has("billing_return")){setMessage("Returned from checkout. Access activates only after the payment provider confirms it.");const t=setTimeout(()=>void refreshAccount(),1500);return()=>clearTimeout(t)}},[]);
 async function go(){
  if(!ready||inFlight.current)return;
  inFlight.current=true;setBusy(true);setMessage("");
  try{
   const r=await fetch("/api/pay/checkout",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({plan})});
   const data=await r.json();if(!r.ok||data.mode!=="prod"||typeof data.checkoutUrl!=="string"){setMessage(data.error==="checkout_already_pending"?"A checkout is still pending. Please do not repeat it; contact support if it does not resolve.":"Could not verify checkout. No payment was submitted here.");return}
   const url=new URL(data.checkoutUrl);if(url.protocol!=="https:"||!["pancake.waffo.ai","checkout.waffo.ai"].includes(url.hostname)||url.username||url.password||url.port||url.searchParams.has("test"))throw Error("invalid_checkout");
   window.location.assign(url.href);
  }catch{setMessage("Could not confirm checkout creation. Please verify before retrying.")}finally{setBusy(false);inFlight.current=false}
 }
 return <div className="sandbox-payment" id="subscription-support">
  {a.status==="signed-in"&&a.subscription?<><strong>Pro membership active</strong><p>Your plan: {a.plan==="pro-yearly"?"annual":"monthly"}. Manage or cancel via the Waffo receipt or contact support.</p><a className="primary button" href="/#live-batch">Open Pro batch tool</a><a href="/refunds/">Cancellation and refund information</a></>:!ready?<span className="secondary button" aria-disabled="true">Not yet available for purchase</span>:a.status==="signed-out"&&a.signInReady?<a className="primary button" href={"/api/auth/google/start?returnTo="+encodeURIComponent("/pricing/?plan="+(annual?"annual":"monthly"))}>Sign in to choose Pro · {offer}</a>:a.status==="signed-in"?<button type="button" className="primary button" onClick={go} disabled={busy}>{busy?"Preparing secure checkout…":"Choose Pro · "+offer}</button>:<span className="secondary button" aria-disabled="true">Checking account…</span>}
  {message&&<p role="status">{message}</p>}
  {a.status==="signed-in"&&<button className="secondary button" onClick={()=>void refreshAccount()}>Refresh subscription status</button>}
 </div>;
}
