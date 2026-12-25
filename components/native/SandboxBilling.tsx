"use client";
import { useEffect, useRef, useState } from "react";
import { AccountArea, useAccount, refreshAccount } from "@/components/AccountArea";

type SandboxStatus = { sandbox: boolean; ready: boolean; annualReady: boolean };
export function useSandboxStatus(): SandboxStatus {
  const [status,setStatus] = useState<SandboxStatus>({sandbox:false,ready:false,annualReady:false});
  useEffect(()=>{
    // The live/custom domain does not even hit the test-only status endpoint.
    if(!window.location.hostname.endsWith(".workers.dev"))return;
    let alive=true;
    fetch("/api/pay/status",{credentials:"same-origin",cache:"no-store"})
      .then(r=>r.ok?r.json():null).then(o=>{if(alive&&o?.sandbox===true&&o?.mode==="test")setStatus({sandbox:true,ready:o.test_checkout_ready===true,annualReady:o.test_annual_checkout_ready===true});}).catch(()=>{});
    return ()=>{alive=false;};
  },[]);
  return status;
}

export function SandboxAccount() {
  const {sandbox}=useSandboxStatus();
  if(!sandbox)return null;
  return <AccountArea planName={p=>(p==="pro-monthly"||p==="pro-yearly")?"Pro (test)":p==="free"?"Free":p} portalHref="/pricing/#sandbox-subscription" labels={{manage:"Test subscription status"}}/>;
}

export function SandboxCheckout({plan}:{plan:string}) {
  const {sandbox,ready,annualReady}=useSandboxStatus();
  // Mount the account hook only for sandbox, leaving live site behavior unchanged.
  return sandbox&&["pro-monthly","pro-yearly"].includes(plan) ? <SandboxButton plan={plan} ready={plan==="pro-yearly"?annualReady:ready}/> : <span className="secondary button" aria-disabled="true">Not yet available for purchase</span>;
}

function SandboxButton({ready,plan}:{ready:boolean;plan:string}) {
  const account=useAccount(), [pending,setPending]=useState(false), [message,setMessage]=useState("");
  const inFlight=useRef(false);
  useEffect(()=>{
    if(!new URLSearchParams(window.location.search).has("sandbox_return"))return;
    setMessage("Returned from test checkout. Access updates only after verified provider confirmation.");
    const t=setTimeout(()=>void refreshAccount(),1500);
    return ()=>clearTimeout(t);
  },[]);
  async function checkout(){
    if(!ready||inFlight.current)return;
    inFlight.current=true;setPending(true);setMessage("");
    try{
      const r=await fetch("/api/pay/checkout",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan})});
      const data=await r.json();
      if(!r.ok||data.mode!=="test"||typeof data.checkoutUrl!=="string"){
        setMessage(data.error==="test_annual_product_not_verified"?"The test annual offer is not verified. No checkout was created.":data.error==="checkout_already_pending"?"An existing test checkout is still pending. Do not create a duplicate; wait for it to expire.":"Test checkout is not ready. No payment was submitted.");
        return;
      }
      const url=new URL(data.checkoutUrl);
      if(url.protocol!=="https:"||!["pancake.waffo.ai","checkout.waffo.ai"].includes(url.hostname)||url.username||url.password||url.port)throw new Error("invalid_checkout");
      window.location.assign(url.href);
    }catch{setMessage("Could not confirm checkout creation. Do not repeat immediately; verify the previous request first.");}
    finally{setPending(false);inFlight.current=false;}
  }
  return <div id="sandbox-subscription" className="sandbox-payment">
    <p role="note"><strong>Sandbox only</strong> · no real charges; verify Waffo shows Test Mode before proceeding.</p>
    {account.status==="signed-in"&&account.subscription?<><strong>Verified test subscription: Pro ({account.plan==="pro-yearly"?"annual":"monthly"})</strong><p>Batch tool is available on the home page.</p><a className="primary button" href="/#sandbox-batch">Open test batch tool</a></>:
    account.status==="signed-out"&&account.signInReady?<a className="primary button" href="/api/auth/google/start?returnTo=%2Fpricing%2F">Sign in with Google for test checkout</a>:
    account.status==="signed-in"&&ready?<button className="primary button" type="button" onClick={checkout} disabled={pending}>{pending?"Preparing test checkout…":`Test Pro checkout · ${plan==="pro-yearly"?"$60/year":"$6.99/month"}`}</button>:
    <span className="secondary button">Test configuration pending</span>}
    {message&&<p role="status">{message}</p>}
    {account.status==="signed-in"&&<button className="secondary button" onClick={()=>void refreshAccount()}>Refresh verified subscription</button>}
  </div>;
}
