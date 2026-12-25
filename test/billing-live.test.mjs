import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, sign, verify, createHash } from "node:crypto";
import worker from "../worker.mjs";
import { handleBillingLive, liveEnabled } from "../lib/billing-live.mjs";
const origin="https://increaserimagesize.online";
const now=Date.parse("2026-12-25T05:30:00Z");
const keyPair=()=>generateKeyPairSync("rsa",{modulusLength:2048});
const google=keyPair(),waffo=keyPair(),merchant=keyPair();
const pem=(key)=>key.export({format:"pem",type:key.type==="private"?"pkcs8":"spki"});
class LocalD1{
 constructor(){this.db=new DatabaseSync(":memory:");this.db.exec(readFileSync(new URL("../production/billing-schema.sql",import.meta.url),"utf8"));}
 prepare(sql){const db=this.db;return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}};}
 async batch(ops){this.db.exec("BEGIN");try{let out=[];for(const o of ops)out.push(await o.run());this.db.exec("COMMIT");return out;}catch(e){this.db.exec("ROLLBACK");throw e;}}
}
const envFor=()=>({SHIPSITE_ENVIRONMENT:"production",BILLING_LIVE_ENABLED:"true",BILLING_LIVE_SALES_ENABLED:"true",BILLING_FREE_LIMIT_ENABLED:"true",BILLING_LIVE_ORIGIN:origin,BILLING_LIVE_DB:new LocalD1(),GOOGLE_LIVE_CLIENT_ID:"test-client",GOOGLE_LIVE_CLIENT_SECRET:"synthetic-secret",WAFFO_LIVE_ONLY:"true",WAFFO_LIVE_STORE_ID:"STO_fixture",WAFFO_LIVE_MERCHANT_ID:"MER_fixture",WAFFO_LIVE_PRO_MONTHLY_ID:"PROD_fixture",WAFFO_LIVE_PRO_YEARLY_ID:"PROD_yearfixture",WAFFO_LIVE_PRIVATE_KEY:pem(merchant.privateKey),WAFFO_LIVE_WEBHOOK_PUBLIC_KEY:pem(waffo.publicKey)});
const plans=[{id:"free"},{id:"pro-monthly"},{id:"pro-yearly"}];
const cookies=r=>r.headers.getSetCookie().map(s=>s.split(";")[0]).join("; ");
const json=r=>r.json();
const setup=()=>{
 const env=envFor();let user="user-a",nonce="",fetches=[],lastCheckout=null;
 const fetcher=async(url,opts={})=>{
  fetches.push(String(url));
  // Match the older Cloudflare Worker runtime: redirect:"error" is not supported.
  assert.equal(opts.redirect,"manual");
  if(String(url)==="https://oauth2.googleapis.com/token"){
   const body=new URLSearchParams(opts.body);assert.equal(body.get("grant_type"),"authorization_code");assert.equal(body.get("redirect_uri"),origin+"/api/auth/google/callback");assert.ok(body.get("code_verifier").length>=43);
   const h=Buffer.from(JSON.stringify({alg:"RS256",kid:"fixture"})).toString("base64url");
   const p=Buffer.from(JSON.stringify({iss:"https://accounts.google.com",aud:env.GOOGLE_LIVE_CLIENT_ID,sub:user,email:user+"@example.com",email_verified:true,nonce,exp:Math.floor(now/1000)+3600,iat:Math.floor(now/1000),name:user})).toString("base64url");
   const sig=sign("RSA-SHA256",Buffer.from(h+"."+p),google.privateKey).toString("base64url");
   return Response.json({id_token:[h,p,sig].join(".")});
  }
  if(String(url)==="https://www.googleapis.com/oauth2/v3/certs")return Response.json({keys:[{...google.publicKey.export({format:"jwk"}),kid:"fixture",alg:"RS256",use:"sig"}]});
  if(String(url)==="https://api.waffo.ai/v1/graphql"){
   assert.equal(opts.headers["X-Environment"],"prod");
   const canonical="POST\n/v1/graphql\n"+opts.headers["X-Timestamp"]+"\n"+createHash("sha256").update(opts.body).digest("base64");
   assert.ok(verify("RSA-SHA256",Buffer.from(canonical),merchant.publicKey,Buffer.from(opts.headers["X-Signature"],"base64")));
   const q=JSON.parse(opts.body);assert.match(q.query,/^query/);assert.equal(q.variables.storeId,env.WAFFO_LIVE_STORE_ID);
   return Response.json({data:{store:{id:env.WAFFO_LIVE_STORE_ID,status:"active",prodEnabled:true,subscriptionProducts:[{id:env.WAFFO_LIVE_PRO_MONTHLY_ID,status:"active",billingPeriod:"monthly",prices:[{currency:"USD",priceInfo:{amount:"6.99"}}]},{id:env.WAFFO_LIVE_PRO_YEARLY_ID,status:"active",billingPeriod:"yearly",prices:[{currency:"USD",priceInfo:{amount:env.fixtureYearlyPrice||"60.00"}}]}]}}},{headers:{"X-Waffo-Environment":env.fixtureProviderEnvironment||"prod"}});
  }
  if(String(url)==="https://api.waffo.ai/v1/actions/checkout/create-session"){
   assert.equal(opts.headers["X-Environment"],"prod");
   assert.equal(opts.headers["X-Merchant-Id"],env.WAFFO_LIVE_MERCHANT_ID);
   const body=JSON.parse(opts.body);const canonical="POST\n/v1/actions/checkout/create-session\n"+opts.headers["X-Timestamp"]+"\n"+createHash("sha256").update(opts.body).digest("base64");
   assert.ok(verify("RSA-SHA256",Buffer.from(canonical),merchant.publicKey,Buffer.from(opts.headers["X-Signature"],"base64")));
   assert.ok(["pro-monthly","pro-yearly"].includes(body.metadata.planId));assert.equal(body.productId,body.metadata.planId==="pro-yearly"?env.WAFFO_LIVE_PRO_YEARLY_ID:env.WAFFO_LIVE_PRO_MONTHLY_ID);assert.equal(body.currency,"USD");assert.equal(body.metadata.checkoutRef,body.orderMerchantExternalId);assert.equal(opts.headers["X-Idempotency-Key"],body.orderMerchantExternalId);assert.equal(body.withTrial,false);assert.equal(body.allowPromotionCodes,false);
   lastCheckout=body;
   return Response.json({data:{sessionId:"cs_fixture",checkoutUrl:"https://pancake.waffo.ai/store/fixture/checkout/cs_fixture"}});
  }
  throw new Error("unexpected provider");
 };
 const req=(path,{method="GET",cookie="",body,headers={},at=now}={})=>{const url=new URL(path,origin);return handleBillingLive(new Request(url,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==="POST"?{Origin:origin,"Content-Type":"application/json"}:{}),...headers},body:body===undefined?undefined:typeof body==="string"?body:JSON.stringify(body)}),env,url,plans,{fetcher,now:at});};
 async function login(name){
  user=name;
  const start=await req("/api/auth/google/start?returnTo=%2Fpricing%2F");assert.equal(start.status,303);
  const loc=new URL(start.headers.get("Location"));nonce=loc.searchParams.get("nonce");assert.equal(loc.origin,"https://accounts.google.com");assert.equal(loc.searchParams.get("scope"),"openid email profile");assert.equal(loc.searchParams.get("code_challenge_method"),"S256");
  const callback="/api/auth/google/callback?state="+loc.searchParams.get("state")+"&code=synthetic";
  const bad=await req(callback,{cookie:""});assert.equal(bad.status,400);
  const cb=await req(callback,{cookie:cookies(start)});assert.equal(cb.status,303);assert.equal(cb.headers.get("Location"),"/pricing/");
  assert.match(cb.headers.getSetCookie().find(s=>s.includes("__Host-iis_live_session")),/Secure; SameSite=Lax; HttpOnly/);
  const replay=await req(callback,{cookie:cookies(start)});assert.equal(replay.status,400);
  return cookies(cb);
 }
 const webEvent=(type,id,{timestamp=now,store=env.WAFFO_LIVE_STORE_ID,mode="prod",order="ORD_fixture",data={},ref,alterSignature=false,wrongHeader=false,at=now}={})=>{
   const metadata=lastCheckout?.metadata||{};const reference=ref??lastCheckout?.orderMerchantExternalId;
   const e={id,timestamp:new Date(timestamp).toISOString(),eventType:type,eventId:id,storeId:store,mode,data:{orderId:order,orderMerchantExternalId:reference,orderMetadata:metadata,currency:"USD",orderStatus:"active",billingPeriod:"monthly",periodNumber:1,currentPeriodEnd:"2027-01-25",...data}};
   const raw=JSON.stringify(e),sig=sign("RSA-SHA256",Buffer.from(String(at)+"."+raw),waffo.privateKey).toString("base64");
   return req("/api/webhooks/waffo",{method:"POST",body:alterSignature?raw+" ":raw,headers:{"X-Waffo-Signature":"t="+at+",v1="+sig,"X-Waffo-Event":wrongHeader?"refund.succeeded":type},at});
 };
 return {env,req,login,webEvent,get lastCheckout(){return lastCheckout;},fetches};
};
test("production remains disabled even if test configuration is accidentally present",async()=>{
 const env=envFor();env.BILLING_LIVE_ENABLED="false";
 const u=new URL(origin+"/api/pay/status");
 assert.equal(liveEnabled(env,u),false);
 const status=await worker.fetch(new Request("https://increaserimagesize.online/api/pay/status"),env,{});
 assert.equal((await json(status)).keysBound,false);
 const plan=await worker.fetch(new Request("https://increaserimagesize.online/api/pay/plan"),env,{});
 assert.equal((await json(plan)).publicSalesAllowed,false);
});
test("live billing requires its pinned origin and isolated database",async()=>{
 const env=envFor();
 assert.equal(liveEnabled(env,new URL(origin)),true);
 assert.equal(liveEnabled(env,new URL("https://unrelated.example")),false);
 assert.equal(liveEnabled({...env,BILLING_LIVE_DB:undefined},new URL(origin)),false);
 assert.equal(liveEnabled({...env,BILLING_LIVE_ORIGIN:"https://wrong.example"},new URL("https://increaserimagesize.online")),false);
});
test("Google login, anti-CSRF state, signed claims, session and logout",async()=>{
 const s=setup();const a=await s.login("user-a");
 const data=await json(await s.req("/api/auth/me",{cookie:a}));assert.equal(data.user.email,"user-a@example.com");assert.equal(data.plan,"free");
 assert.equal((await s.req("/api/auth/me")).status,401);
 const out=await s.req("/api/auth/logout",{method:"POST",cookie:a});assert.equal(out.status,200);
 assert.equal((await s.req("/api/auth/me",{cookie:a})).status,401);
});
test("checkout requires user, pinned product, no arbitrary metadata, no repeat and signed provider request",async()=>{
 const s=setup();const status=await json(await s.req("/api/pay/status"));assert.equal(status.live_checkout_ready,true);assert.equal(status.publicSalesAllowed,true);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",body:{plan:"pro-monthly"}})).status,401);
 const a=await s.login("user-a");
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"studio-monthly"}})).status,400);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly",price:0}})).status,400);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,headers:{Origin:"https://unrelated.example"},body:{plan:"pro-monthly"}})).status,403);
 const r=await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}});assert.equal(r.status,200);const result=await json(r);assert.equal(result.mode,"prod");assert.equal(new URL(result.checkoutUrl).searchParams.has("test"),false);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}})).status,409);
 assert.equal(s.fetches.filter(x=>x.includes("create-session")).length,1);
});
test("signed webhook activation, payment-only, forgery, cross-store, cross-user, replay, cancellation, renewal and refunds",async()=>{
 const s=setup(),a=await s.login("user-a"),b=await s.login("user-b");
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}})).status,200);
 const me=async(cookie=a,at=now)=>json(await s.req("/api/auth/me",{cookie,at}));
 const batch=async(cookie=a,sizes=[100,200])=>s.req("/api/pay/batch/authorize",{method:"POST",cookie,body:{sizes}});
 assert.equal((await batch()).status,403);
 assert.equal((await s.webEvent("subscription.activated","act0",{alterSignature:true})).status,401);
 assert.equal((await s.webEvent("subscription.activated","act0",{store:"STO_other"})).status,403);
 assert.equal((await s.webEvent("subscription.activated","act0",{mode:"test"})).status,403);
 assert.equal((await s.webEvent("subscription.activated","act0",{wrongHeader:true})).status,400);
 assert.equal((await s.webEvent("subscription.activated","unrelated",{ref:"not_ours"})).status,200);
 assert.equal((await s.webEvent("subscription.payment_succeeded","PAY_receipt")).status,200);
 assert.equal((await me()).plan,"free","receipt alone never activates");
 assert.equal((await s.webEvent("subscription.activated","act1")).status,200);
 assert.equal((await me()).plan,"pro-monthly");
 assert.equal((await me(b)).plan,"free");
 assert.equal((await batch(b)).status,403);
 assert.equal((await s.webEvent("subscription.activated","act1")).status,200);
 assert.equal((await json(await batch())).used,2);
 assert.equal((await batch(a,Array(21).fill(100))).status,400);
 assert.equal((await batch(a,[30_000_000,30_000_000])).status,400);
 assert.equal((await s.webEvent("subscription.canceling","canceling",{timestamp:now+3,data:{orderStatus:"canceling"}})).status,200);
 assert.equal((await me()).status,"canceling");
 assert.equal((await s.webEvent("subscription.uncanceled","uncancel",{timestamp:now+4})).status,200);
 assert.equal((await me()).status,"active");
 assert.equal((await s.webEvent("subscription.canceled","cancel",{timestamp:now+5,data:{orderStatus:"canceled"}})).status,200);
 assert.equal((await me()).plan,"free");
 // Stale activation arriving after cancellation cannot restore access.
 assert.equal((await s.webEvent("subscription.activated","old",{timestamp:now+1})).status,200);
 assert.equal((await me()).plan,"free");
 assert.equal((await s.webEvent("subscription.renewed","renew",{timestamp:now+6,data:{periodNumber:2,currentPeriodEnd:"2027-02-25"}})).status,200);
 assert.equal((await me()).plan,"pro-monthly");
 const refund={periodNumber:2,paymentId:"PAY_fixture",refundStatus:"succeeded",refundedAmount:"2.00",originalChargedAmount:"6.99"};
 assert.equal((await s.webEvent("refund.succeeded","refund1",{timestamp:now+7,data:refund})).status,200);
 assert.equal((await me()).plan,"pro-monthly");
 assert.equal((await s.webEvent("refund.succeeded","refund1",{timestamp:now+7,data:refund})).status,200);
 assert.equal((await me()).plan,"pro-monthly","replayed refund not double counted");
 assert.equal((await s.webEvent("refund.succeeded","refund2",{timestamp:now+8,data:{...refund,refundedAmount:"4.99"}})).status,200);
 assert.equal((await me()).plan,"free");
 assert.equal((await batch()).status,403);
});
test("invalid keys fail closed; production configuration disabled does not create checkout",async()=>{
 const s=setup();s.env.WAFFO_LIVE_PRIVATE_KEY="";
 const status=await json(await s.req("/api/pay/status"));assert.equal(status.live_checkout_ready,false);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",body:{plan:"pro-monthly"}})).status,503);
 assert.equal(s.fetches.filter(x=>x.includes("api.waffo.ai")).length,0);
});
test("registered provider live callback can verify without either private key or Google OAuth, but never grants access for sample order",async()=>{
 const s=setup();s.env.WAFFO_LIVE_PRIVATE_KEY="";s.env.GOOGLE_LIVE_CLIENT_SECRET="";
 const status=await json(await s.req("/api/pay/status"));assert.equal(status.live_checkout_ready,false);assert.equal(status.live_webhook_ready,true);
 assert.equal((await s.webEvent("subscription.activated","sample",{ref:"sample-ref"})).status,200);
 assert.equal((await s.webEvent("subscription.activated","sample",{ref:"sample-ref",alterSignature:true})).status,401);
 assert.equal(s.env.BILLING_LIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM billing_events").get().n,0);
});

test("OAuth token transport rejects redirects without forwarding client credentials",async()=>{
 const env=envFor();
 let attempts=0;
 const fetcher=async(url,opts)=>{
  attempts++; assert.equal(String(url),"https://oauth2.googleapis.com/token");
  assert.equal(opts.redirect,"manual"); assert.equal(typeof opts.body,"string");
  return new Response(null,{status:302,headers:{Location:"https://example.invalid/never-send-secret"}});
 };
 const req=async(path,cookie="")=>{const url=new URL(path,origin);return handleBillingLive(new Request(url,{headers:{Cookie:cookie}}),env,url,plans,{fetcher,now});};
 const start=await req("/api/auth/google/start"); assert.equal(start.status,303);
 const state=new URL(start.headers.get("Location")).searchParams.get("state");
 const cb=await req("/api/auth/google/callback?state="+state+"&code=synthetic",cookies(start));
 assert.equal(cb.status,502); assert.equal((await cb.json()).error,"google_exchange_failed");
 assert.equal(attempts,1);
 assert.equal(env.BILLING_LIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM billing_sessions").get().n,0);
});
test("OAuth token transport errors are sanitized and consumed state is not replayable",async()=>{
 const env=envFor();
 const fetcher=async()=>{throw new Error("private diagnostic must not be exposed");};
 const req=async(path,cookie="")=>{const url=new URL(path,origin);return handleBillingLive(new Request(url,{headers:{Cookie:cookie}}),env,url,plans,{fetcher,now});};
 const start=await req("/api/auth/google/start"); const state=new URL(start.headers.get("Location")).searchParams.get("state");
 const path="/api/auth/google/callback?state="+state+"&code=synthetic";
 const cb=await req(path,cookies(start));assert.equal(cb.status,502); assert.deepEqual(await cb.json(),{error:"google_token_transport_unavailable"});
 const replay=await req(path,cookies(start));assert.equal(replay.status,400); assert.equal((await replay.json()).error,"oauth_state_expired");
});

test("malformed or pasted callback URL is never payment ready; escaped test PEM can be verified",async()=>{
 const s=setup();
 s.env.WAFFO_LIVE_PRIVATE_KEY="https://example.invalid/api/auth/google/callback";
 let result=await json(await s.req("/api/pay/status")); assert.equal(result.live_key_format_valid,false);assert.equal(result.live_checkout_ready,false);
 s.env.WAFFO_LIVE_PRIVATE_KEY=pem(merchant.privateKey).replace(/\n/g,"\\n");
 result=await json(await s.req("/api/pay/status"));assert.equal(result.live_key_format_valid,true);
 assert.equal((await s.req("/api/pay/verify-live")).status,401);
 const a=await s.login("user-a");const v=await s.req("/api/pay/verify-live",{cookie:a});assert.equal(v.status,200);
 const vj=await json(v);assert.equal(vj.ready,true);assert.equal(vj.usdPriceVerified,true);assert.equal(s.env.BILLING_LIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM billing_checkouts").get().n,0);
});

test("raw hosted Base64 RSA private keys authenticate in both PKCS#8 and PKCS#1; public or garbage keys do not",async()=>{
 const s=setup();const a=await s.login("user-a");
 for(const type of ["pkcs8","pkcs1"]){
  s.env.WAFFO_LIVE_PRIVATE_KEY=merchant.privateKey.export({format:"der",type}).toString("base64");
  const status=await json(await s.req("/api/pay/status"));assert.equal(status.live_key_format_valid,true);assert.equal(status.live_checkout_ready,true);
  const v=await s.req("/api/pay/verify-live",{cookie:a});assert.equal(v.status,200);assert.equal((await json(v)).ready,true);
 }
 for(const invalid of [merchant.publicKey.export({format:"der",type:"spki"}).toString("base64"),"A".repeat(1000),"https://example.invalid/callback"]){
  s.env.WAFFO_LIVE_PRIVATE_KEY=invalid;const status=await json(await s.req("/api/pay/status"));assert.equal(status.live_key_format_valid,false);assert.equal(status.live_checkout_ready,false);
 }
 assert.equal(s.env.BILLING_LIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM billing_checkouts").get().n,0);
});

test("annual checkout verifies $60 yearly catalog, grants distinct signed annual access and blocks duplicate subscriptions",async()=>{
 const s=setup();const a=await s.login("year-user");const status=await json(await s.req("/api/pay/status"));assert.equal(status.live_annual_configured,true);
 const v=await json(await s.req("/api/pay/verify-live?plan=pro-yearly",{cookie:a}));assert.equal(v.ready,true);assert.equal(v.yearly,true);assert.equal(v.usdPriceVerified,true);
 const order=await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-yearly"}});assert.equal(order.status,200);
 assert.equal(s.lastCheckout.productId,"PROD_yearfixture");
 const bad=await s.webEvent("subscription.activated","wrong_period");assert.equal(bad.status,400);
 const good=await s.webEvent("subscription.activated","annual_activated",{data:{billingPeriod:"yearly",currentPeriodEnd:"2027-12-25"}});assert.equal(good.status,200);
 const me=await json(await s.req("/api/auth/me",{cookie:a}));assert.equal(me.plan,"pro-yearly");assert.equal(me.periodEnd,"2027-12-25T00:00:00.000Z");
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}})).status,409);
 const usage=await json(await s.req("/api/pay/batch/authorize",{method:"POST",cookie:a,body:{sizes:[100,200]}}));assert.equal(usage.used,2);assert.equal(usage.limit,2000);
});

test("production sales remain off unless explicitly armed, even with credentials; single tool remains free",async()=>{
 const s=setup();s.env.BILLING_LIVE_SALES_ENABLED="false";const a=await s.login("user-a");
 const st=await json(await s.req("/api/pay/status"));assert.equal(st.publicSalesAllowed,false);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}})).status,503);
 assert.equal((await json(await s.req("/api/pay/single/authorize",{method:"POST",body:{}}))).limited,false);
});
test("production single export quota: one guest/browser and one signed-in free account UTC day, no lockout if unarmed",async()=>{
 const s=setup();const first=await s.req("/api/pay/single/authorize",{method:"POST",body:{}});assert.equal(first.status,200);assert.equal((await json(first)).used,1);
 const g=cookies(first);assert.match(g,/__Host-iis_free_trial=/);
 assert.equal((await s.req("/api/pay/single/authorize",{method:"POST",cookie:g,body:{}})).status,429);
 const a=await s.login("user-a");
 assert.equal((await s.req("/api/pay/single/authorize",{method:"POST",cookie:a,body:{}})).status,200);
 assert.equal((await s.req("/api/pay/single/authorize",{method:"POST",cookie:a,body:{}})).status,429);
});
test("production DB marker rejects an incorrectly bound test database",async()=>{
 const s=setup();s.env.BILLING_LIVE_DB.db.prepare("UPDATE billing_environment SET value='test'").run();
 assert.equal((await s.req("/api/pay/status")).status,503);
});

test("cannot arm production checkout with test or ambiguous provider environment or mismatched annual price",async()=>{
 const s=setup();const a=await s.login("user-a");
 for(const env of ["test","unknown"]){s.env.fixtureProviderEnvironment=env;const status=await json(await s.req("/api/pay/status"));assert.equal(status.publicSalesAllowed,false);const r=await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}});assert.equal(r.status,503);}
 s.env.fixtureProviderEnvironment="prod";s.env.fixtureYearlyPrice="999.00";
 assert.equal((await json(await s.req("/api/pay/status"))).publicSalesAllowed,false);
 assert.equal((await s.req("/api/pay/checkout",{method:"POST",cookie:a,body:{plan:"pro-monthly"}})).status,503);
 assert.equal(s.fetches.filter(x=>x.includes("create-session")).length,0);
 assert.equal(s.env.BILLING_LIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM billing_checkouts").get().n,0);
});
