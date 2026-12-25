// Production billing candidate, ported from the verified sandbox. Explicitly opt-in, exact host and isolated live DB only.
// Provider contracts: Google OIDC web-server flow and Waffo signed REST/webhook docs.
// Secrets are injected only as Worker runtime secrets, never returned to the client.
import { createHash, createPrivateKey, createPublicKey, randomBytes, timingSafeEqual, sign, verify } from "node:crypto";

const SESSION = "__Host-iis_live_session", STATE = "__Host-iis_live_state", HINT = "shipsite_session_hint", GUEST="__Host-iis_free_trial";
const MONTHLY_JOBS = 2000, BATCH_MAX = 20, TOTAL_BYTES = 50_000_000;
const MONTH_PLAN = "pro-monthly", YEAR_PLAN="pro-yearly";
const PLAN_CATALOG = Object.freeze({
  "pro-monthly":Object.freeze({env:"WAFFO_LIVE_PRO_MONTHLY_ID",period:"monthly",price:699}),
  "pro-yearly":Object.freeze({env:"WAFFO_LIVE_PRO_YEARLY_ID",period:"yearly",price:6000})
});
const planDefinition=(env,plan)=>Object.hasOwn(PLAN_CATALOG,plan)?{...PLAN_CATALOG[plan],id:env[PLAN_CATALOG[plan].env]}:null;
const validProduct=(p)=>p&&/^PROD_[A-Za-z0-9]+$/.test(p.id||"");
const MAX_OAUTH_MS = 10 * 60_000, MAX_SESSION_MS = 7 * 86400_000, MAX_CHECKOUT_MS = 30 * 60_000;
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs";
// Workers compat dates before 2026-12-22 reject redirect:"error" before any fetch.
// "manual" prevents forwarding credentials to redirects; every caller still rejects !response.ok.
const PROVIDER_REDIRECT = "manual";
const WAFFO_API = "https://api.waffo.ai/v1/actions/checkout/create-session";
const REDIRECT = "/api/auth/google/callback";
const hash = (s) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("base64url");
const validToken = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);
const str = (s, max = 200) => typeof s === "string" && s.length > 0 && s.length <= max;
const safeEq = (a,b) => typeof a === "string" && typeof b === "string" && a.length === b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const sensitive = {"Cache-Control":"private, no-store", "X-Robots-Tag":"noindex, nofollow", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff"};
const respond = (body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8",...sensitive,...extra}});
const redirect = (dest,cookies=[]) => { const headers=new Headers({...sensitive,Location:dest}); for(const cookie of cookies)headers.append("Set-Cookie",cookie); return new Response(null,{status:303,headers}); };
function cookie(name,value,seconds,httpOnly=true) {
  return name+"="+value+"; Path=/; Max-Age="+seconds+"; Secure; SameSite=Lax"+(httpOnly?"; HttpOnly":"");
}
function cookieValue(req,name) {
  const values = (req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"=")).map(x=>x.slice(name.length+1));
  return values.length===1?values[0]:"";
}
function returnPath(value) {
  if (typeof value!=="string" || !value.startsWith("/") || value.startsWith("//") || /[\\\x00-\x1f]/.test(value) || value.length>1000) return "/";
  const u=new URL(value,"https://return.invalid");
  return u.origin==="https://return.invalid" && !u.pathname.startsWith("/api/") ? u.pathname+u.search : "/";
}
export function liveEnabled(env,url){
  return env.SHIPSITE_ENVIRONMENT==="production" &&
    env.BILLING_LIVE_ENABLED==="true" && Boolean(env.BILLING_LIVE_DB) &&
    env.BILLING_LIVE_ORIGIN==="https://increaserimagesize.online" &&
    url.origin==="https://increaserimagesize.online";
}
function googleReady(env){return str(env.GOOGLE_LIVE_CLIENT_ID,400)&&str(env.GOOGLE_LIVE_CLIENT_SECRET,1000);}
function webhookReady(env){return env.WAFFO_LIVE_ONLY==="true"&&str(env.WAFFO_LIVE_WEBHOOK_PUBLIC_KEY,12000)&&/^STO_[A-Za-z0-9]+$/.test(env.WAFFO_LIVE_STORE_ID||"")&&/^PROD_[A-Za-z0-9]+$/.test(env.WAFFO_LIVE_PRO_MONTHLY_ID||"");}
function paymentKey(env){
  const input=env.WAFFO_LIVE_PRIVATE_KEY;
  if(!str(input,12000))return null;
  // Official Pancake SDK accepts PEM and raw Base64 PKCS#1/PKCS#8.
  // Never emit the secret or its contents in diagnostics.
  let value=input.trim().replace(/\\n/g,"\n").replace(/\r\n/g,"\n").trim();
  if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1).trim();
  const m=value.match(/^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]+)-----END \1-----$/);
  const b64=(m?m[2]:value).replace(/\s/g,"");
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)||b64.length<128||b64.length%4===1)return null;
  // Rewrap only syntactically valid Base64; neither a callback URL nor a public key will pass.
  const labels=m?[m[1]]:["PRIVATE KEY","RSA PRIVATE KEY"];
  for(const label of labels){
    const pem="-----BEGIN "+label+"-----\n"+b64.match(/.{1,64}/g).join("\n")+"\n-----END "+label+"-----";
    try{const key=createPrivateKey(pem);if(key.type==="private"&&key.asymmetricKeyType==="rsa")return key;}catch{}
  }
  return null;
}
function paymentReady(env,plan=MONTH_PLAN){return webhookReady(env)&&googleReady(env)&&str(env.WAFFO_LIVE_MERCHANT_ID,100)&&validProduct(planDefinition(env,plan))&&Boolean(paymentKey(env));}
function waffoHeaders(env,key,path,body,now,ref){
  const stamp=String(Math.floor(now/1000));
  const canonical="POST\n"+path+"\n"+stamp+"\n"+createHash("sha256").update(body).digest("base64");
  return {"Content-Type":"application/json","X-Merchant-Id":env.WAFFO_LIVE_MERCHANT_ID,"X-Timestamp":stamp,"X-Signature":sign("RSA-SHA256",Buffer.from(canonical),key).toString("base64"),"X-Environment":"prod",...(ref?{"X-Idempotency-Key":ref}:{})};
}
async function providerCatalog(env,fetcher,now,plan=MONTH_PLAN){
  const key=paymentKey(env);
  if(!key)return {mode:"prod",ready:false,error:"waffo_key_format_invalid"};
  if(!paymentReady(env,plan))return {mode:"prod",ready:false,error:"waffo_live_config_incomplete"};
  const def=planDefinition(env,plan);
  const path="/v1/graphql",body=JSON.stringify({query:"query($storeId: String!) { store(id: $storeId) { id status prodEnabled subscriptionProducts { id billingPeriod prices { currency priceInfo { amount } } status } } }",variables:{storeId:env.WAFFO_LIVE_STORE_ID}});
  let result;
  try { result=await fetcher("https://api.waffo.ai"+path,{method:"POST",headers:waffoHeaders(env,key,path,body,now),body,redirect:PROVIDER_REDIRECT}); }
  catch {return {mode:"prod",ready:false,error:"waffo_read_transport_failed"};}
  const environment=result.headers.get("X-Waffo-Environment");
  // Environment is intentionally fail-closed: never use a test key on the live site, even if mirrored test IDs exist. 
  if(environment!=="prod")return {mode:"prod",ready:false,error:"waffo_live_environment_unconfirmed",environmentConfirmed:false};
  if(!result.ok)return {mode:"prod",ready:false,error:"waffo_read_rejected",providerStatus:result.status};
  let data;
  try{data=await result.json();}catch{return {mode:"prod",ready:false,error:"waffo_read_invalid_response"};}
  if(data.errors?.length)return {mode:"prod",ready:false,error:"waffo_graphql_rejected",providerStatus:result.status};
  const store=data.data?.store;
  const pro=store?.subscriptionProducts?.find(p=>p.id===def.id);
  const usd=pro?.prices?.find(p=>p.currency==="USD");
  const ready=store?.id===env.WAFFO_LIVE_STORE_ID&&store?.status==="active"&&store?.prodEnabled===true&&pro?.status==="active"&&pro?.billingPeriod===def.period&&minor(usd?.priceInfo?.amount)===def.price;
  return {mode:"prod",plan,ready:Boolean(ready),providerStatus:result.status,environmentConfirmed:true,storeVerified:store?.id===env.WAFFO_LIVE_STORE_ID,merchantEnabled:store?.prodEnabled===true,productVerified:Boolean(pro),monthly:pro?.billingPeriod==="monthly",yearly:pro?.billingPeriod==="yearly",usdPriceVerified:minor(usd?.priceInfo?.amount)===def.price};
}
async function getUser(req,db,now) {
  const token=cookieValue(req,SESSION);
  if(!validToken(token))return null;
  return await db.prepare("SELECT u.id,u.email,u.display_name FROM billing_sessions s JOIN billing_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_ms>?").bind(hash(token),now).first();
}
const sameOrigin=(req,url)=>req.headers.get("Origin")===url.origin && !["cross-site","none"].includes(req.headers.get("Sec-Fetch-Site"));
async function bodyJson(req){
  if(!req.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))throw new Error("bad_content_type");
  const s=await req.text();if(s.length>8192)throw new Error("body_too_large");return JSON.parse(s);
}
function statusFor(e){switch(e){
  case "subscription.activated":case "subscription.renewed":case "subscription.recovered":case "subscription.uncanceled":return "active";
  case "subscription.canceling":return "canceling";
  case "subscription.canceled":return "canceled";
  case "subscription.past_due":return "past_due";
  case "subscription.plan_changed":return "review";
  default:return null;
}}
const periodDate=(value)=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(value+"T00:00:00.000Z"):NaN;
const minor = v => typeof v==="string"&&/^\d{1,8}(\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):null;

// Validate Google ID token signature and claims after backend-only code exchange.
// No Google access/refresh tokens are kept.
export async function verifyGoogleIdToken(idToken,clientId,nonce,fetcher,now){
  const pieces=typeof idToken==="string"?idToken.split("."):[];
  if(pieces.length!==3 || pieces.some(p=>!p||p.length>20_000)) throw new Error("invalid_id_token");
  const h=JSON.parse(Buffer.from(pieces[0],"base64url").toString("utf8")), p=JSON.parse(Buffer.from(pieces[1],"base64url").toString("utf8"));
  if(h.alg!=="RS256"||!str(h.kid,128)||!["https://accounts.google.com","accounts.google.com"].includes(p.iss)||p.aud!==clientId||(p.azp&&p.azp!==clientId)||p.nonce!==nonce||!Number.isInteger(p.exp)||p.exp*1000<=now||!Number.isInteger(p.iat)||p.iat*1000>now+60_000||!str(p.sub,255)||p.email_verified!==true||!str(p.email,254)) throw new Error("invalid_identity_claims");
  const response=await fetcher(GOOGLE_JWKS,{headers:{Accept:"application/json"},redirect:PROVIDER_REDIRECT});if(!response.ok)throw new Error("google_keys_unavailable");
  const jwks=await response.json();const key=jwks.keys?.find(k=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
  if(!key||!verify("RSA-SHA256",Buffer.from(pieces[0]+"."+pieces[1]),createPublicKey({key,format:"jwk"}),Buffer.from(pieces[2],"base64url")))throw new Error("invalid_identity_signature");
  return {id:p.sub,email:p.email.trim().toLowerCase(),name:typeof p.name==="string"?p.name.slice(0,120):null};
}
async function authStart(req,db,env,url,now){
  if(!googleReady(env))return respond({error:"google_not_configured"},503);
  const state=random(),verifier=random()+random(),nonce=random();
  const back=returnPath(url.searchParams.get("returnTo"));
  await db.prepare("DELETE FROM billing_oauth_states WHERE expires_ms<=?").bind(now).run();
  await db.prepare("INSERT INTO billing_oauth_states(state_hash,verifier,nonce,return_to,expires_ms) VALUES(?,?,?,?,?)").bind(hash(state),verifier,nonce,back,now+MAX_OAUTH_MS).run();
  const target=new URL(GOOGLE_AUTH);
  for(const [k,v] of Object.entries({client_id:env.GOOGLE_LIVE_CLIENT_ID,redirect_uri:url.origin+REDIRECT,response_type:"code",scope:"openid email profile",access_type:"online",state,nonce,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256",prompt:"select_account"}))target.searchParams.set(k,v);
  return redirect(target.href,[cookie(STATE,state,600)]);
}
async function authCallback(req,db,env,url,fetcher,now) {
  if(!googleReady(env))return respond({error:"google_not_configured"},503);
  const state=url.searchParams.get("state"), code=url.searchParams.get("code");
  if(!validToken(state)||!safeEq(state,cookieValue(req,STATE))||!str(code,2048))return respond({error:"oauth_state_invalid"},400);
  // Consume atomically: a callback can never be reused, even after a failed exchange.
  const saved=await db.prepare("DELETE FROM billing_oauth_states WHERE state_hash=? AND expires_ms>? RETURNING verifier,nonce,return_to").bind(hash(state),now).first();
  if(!saved)return respond({error:"oauth_state_expired"},400);
  let resp;
  try {
    resp=await fetcher(GOOGLE_TOKEN,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:env.GOOGLE_LIVE_CLIENT_ID,client_secret:env.GOOGLE_LIVE_CLIENT_SECRET,code,grant_type:"authorization_code",redirect_uri:url.origin+REDIRECT,code_verifier:saved.verifier}).toString(),redirect:PROVIDER_REDIRECT});
  } catch { return respond({error:"google_token_transport_unavailable"},502); }
  if(!resp.ok)return respond({error:"google_exchange_failed"},502);
  let identity;try{identity=await verifyGoogleIdToken((await resp.json()).id_token,env.GOOGLE_LIVE_CLIENT_ID,saved.nonce,fetcher,now);}catch{return respond({error:"google_identity_invalid"},401);}
  const token=random(),previous=cookieValue(req,SESSION);
  const ops=[db.prepare("INSERT INTO billing_users(id,email,display_name,created_ms,updated_ms) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,updated_ms=excluded.updated_ms").bind(identity.id,identity.email,identity.name,now,now),db.prepare("DELETE FROM billing_sessions WHERE expires_ms<=?").bind(now),db.prepare("INSERT INTO billing_sessions(token_hash,user_id,expires_ms) VALUES(?,?,?)").bind(hash(token),identity.id,now+MAX_SESSION_MS)];
  if(validToken(previous))ops.push(db.prepare("DELETE FROM billing_sessions WHERE token_hash=?").bind(hash(previous)));
  try { await db.batch(ops); } catch { return respond({error:"google_session_storage_failed"},503); }
  return redirect(returnPath(saved.return_to),[cookie(STATE,"",0),cookie(SESSION,token,MAX_SESSION_MS/1000),cookie(HINT,"1",MAX_SESSION_MS/1000,false)]);
}
async function entitlement(db,user,now){
  // Only a verified paid-period lifecycle event can create access. Payment/receipt alone cannot.
  const result=await db.prepare(`SELECT c.ref,c.plan,c.provider_order_id,e.status,e.period_end_ms,e.period_number,e.occurred_ms
  FROM billing_checkouts c JOIN billing_events e ON e.ref=c.ref AND e.order_id=c.provider_order_id
  WHERE c.user_id=? AND c.plan IN (?,?) AND e.status IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM billing_events n WHERE n.ref=e.ref AND n.order_id=e.order_id AND n.status IS NOT NULL AND (n.occurred_ms>e.occurred_ms OR (n.occurred_ms=e.occurred_ms AND n.status IN ('canceled','review','past_due') AND e.status NOT IN ('canceled','review','past_due'))))
  ORDER BY e.occurred_ms DESC`).bind(user.id,MONTH_PLAN,YEAR_PLAN).all();
  for(const e of result.results||[]){
    if(!["active","canceling"].includes(e.status)||!Number.isSafeInteger(e.period_end_ms)||e.period_end_ms<=now)continue;
    // Full refunds for THIS paid period revoke that period, not unrelated renewals.
    // Older/unmatched refunds do not activate anything. Partial refunds accumulate.
    const refund=await db.prepare(`SELECT payment_id,SUM(refunded_minor) AS refunded,MAX(original_minor) AS original
      FROM billing_events WHERE ref=? AND event_type='refund.succeeded' AND period_number=? AND payment_id IS NOT NULL
      GROUP BY payment_id HAVING original>0 AND refunded>=original LIMIT 1`).bind(e.ref,e.period_number).first();
    if(!refund)return {plan:e.plan,subscription:true,periodEnd:new Date(e.period_end_ms).toISOString(),status:e.status};
  }
  return {plan:"free",subscription:false,status:"free"};
}
async function checkout(req,db,env,url,fetcher,now){
  if(env.BILLING_LIVE_SALES_ENABLED!=="true"||!paymentReady(env))return respond({error:"billing_not_configured"},503);
  if(!sameOrigin(req,url))return respond({error:"origin_rejected"},403);
  const user=await getUser(req,db,now);if(!user)return respond({error:"sign_in_required"},401);
  let payload;try{payload=await bodyJson(req);}catch{return respond({error:"invalid_request"},400);}
  if(!Object.hasOwn(PLAN_CATALOG,payload.plan) || Object.keys(payload).some(k=>k!=="plan"))return respond({error:"unsupported_plan"},400);
  if(!paymentReady(env,payload.plan))return respond({error:"billing_not_configured"},503);
  const chosen=payload.plan,def=planDefinition(env,chosen);
  if((await entitlement(db,user,now)).subscription)return respond({error:"already_subscribed"},409);
  if(user.email.length>64)return respond({error:"billing_email_too_long"},400);
  // Before creating any order, verify the live environment, store, product and exact price/cadence.
  const verified=await Promise.all([providerCatalog(env,fetcher,now,MONTH_PLAN),providerCatalog(env,fetcher,now,YEAR_PLAN)]);if(!verified.every(x=>x.ready))return respond({error:"live_product_not_verified"},503);
  const ref="iis_"+random();
  const record=await db.prepare(`INSERT INTO billing_checkouts(ref,user_id,plan,product_id,created_ms,expires_ms)
    SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM billing_checkouts WHERE user_id=? AND expires_ms>? AND provider_order_id IS NULL)`).bind(ref,user.id,chosen,def.id,now,now+MAX_CHECKOUT_MS,user.id,now).run();
  if(record.meta?.changes!==1)return respond({error:"checkout_already_pending"},409);
  const body=JSON.stringify({productId:def.id,currency:"USD",buyerEmail:user.email,successUrl:url.origin+"/pricing/?billing_return=1",expiresInSeconds:1800,metadata:{app:"iis-live-v1",checkoutRef:ref,planId:chosen},orderMerchantExternalId:ref,allowPromotionCodes:false,withTrial:false,language:"en"});
  const path="/v1/actions/checkout/create-session";
  let response, data;
  try{
    response=await fetcher(WAFFO_API,{method:"POST",headers:waffoHeaders(env,paymentKey(env),path,body,now,ref),body,redirect:PROVIDER_REDIRECT});
    if(response.headers.get("X-Waffo-Environment")==="test")return respond({error:"provider_environment_mismatch"},502);
    if(!response.ok) return respond({error:"provider_checkout_failed",providerStatus:response.status},502);
    data=(await response.json()).data;
  }catch{return respond({error:"provider_checkout_unavailable"},502);}
  let target;try{target=new URL(data.checkoutUrl);}catch{return respond({error:"invalid_provider_response"},502);}
  if(!str(data.sessionId,128)||target.protocol!=="https:"||!["pancake.waffo.ai","checkout.waffo.ai"].includes(target.hostname)||target.username||target.password||target.port||!target.pathname.includes("/checkout/"))return respond({error:"invalid_provider_response"},502);
  await db.prepare("UPDATE billing_checkouts SET provider_session_id=? WHERE ref=?").bind(data.sessionId,ref).run();
  if(target.searchParams.has("test"))return respond({error:"provider_environment_mismatch"},502);
  return respond({mode:"prod",checkoutUrl:target.href});
}
export function verifiedWaffoEvent(raw,signatureHeader,publicKey,now){
  if(!signatureHeader||raw.length>100_000)return null;
  const pieces=signatureHeader.split(",");if(pieces.length!==2)return null;
  const fields=Object.fromEntries(pieces.map(p=>{const i=p.indexOf("=");return [p.slice(0,i).trim(),p.slice(i+1).trim()];}));
  if(!/^\d{13}$/.test(fields.t||"")||Math.abs(now-Number(fields.t))>45*60_000||!fields.v1||!/^[A-Za-z0-9+/]+={0,2}$/.test(fields.v1))return null;
  try{
    if(!verify("RSA-SHA256",Buffer.from(fields.t+"."+raw),publicKey,Buffer.from(fields.v1,"base64")))return null;
    return JSON.parse(raw);
  }catch{return null;}
}
async function webhook(req,db,env,now){
  if(!webhookReady(env))return respond({error:"billing_not_configured"},503);
  const length=Number(req.headers.get("Content-Length")||0);if(length>100_000)return respond({error:"payload_too_large"},413);
  const raw=await req.text();
  const event=verifiedWaffoEvent(raw,req.headers.get("X-Waffo-Signature"),env.WAFFO_LIVE_WEBHOOK_PUBLIC_KEY,now);
  if(!event)return respond({error:"invalid_signature"},401);
  if(event.mode!=="prod"||event.storeId!==env.WAFFO_LIVE_STORE_ID)return respond({error:"wrong_store_or_environment"},403);
  const type=event.eventType, data=event.data||{}, ts=Date.parse(event.timestamp);
  if(!str(type,100)||!str(event.eventId,250)||!Number.isFinite(ts)||ts>now+60_000)return respond({error:"invalid_event"},400);
  if(req.headers.get("X-Waffo-Event")&&req.headers.get("X-Waffo-Event")!==type)return respond({error:"event_header_mismatch"},400);
  const status=statusFor(type);
  if(!status&&!["subscription.payment_succeeded","refund.succeeded","refund.failed"].includes(type))return respond({accepted:true,ignored:true});
  const ref=data.orderMerchantExternalId, order=data.orderId;
  if(!/^iis_[a-zA-Z0-9_-]{43}$/.test(ref||"")||!/^ORD_[A-Za-z0-9]+$/.test(order||""))return respond({accepted:true,ignored:true});
  const c=await db.prepare("SELECT * FROM billing_checkouts WHERE ref=?").bind(ref).first();
  const def=c&&planDefinition(env,c.plan);
  if(!c||!validProduct(def)||c.product_id!==def.id||!c.provider_session_id||c.created_ms>ts+60_000||(c.provider_order_id&&c.provider_order_id!==order))return respond({accepted:true,ignored:true});
  // Merchant-side metadata and the unguessable local order reference must agree.
  if((data.productId&&data.productId!==def.id)||data.orderMetadata?.app!=="iis-live-v1"||data.orderMetadata?.checkoutRef!==ref||data.orderMetadata?.planId!==c.plan)return respond({accepted:true,ignored:true});
  const period=Number.isInteger(data.periodNumber)&&data.periodNumber>0?data.periodNumber:null;
  const end=periodDate(data.currentPeriodEnd);
  if(["active","canceling"].includes(status)&&(!period||!Number.isFinite(end)||data.billingPeriod!==def.period||data.currency!=="USD"||!["active","canceling"].includes(data.orderStatus)))return respond({error:"invalid_subscription_period"},400);
  const paymentId=/^PAY_[A-Za-z0-9]+$/.test(data.paymentId||"")?data.paymentId:null;
  const refunded=type==="refund.succeeded"&&data.refundStatus==="succeeded"?minor(data.refundedAmount):null;
  const original=type==="refund.succeeded"?minor(data.originalChargedAmount):null;
  if(type==="refund.succeeded"&&(!period||!paymentId||refunded===null||original===null||original<=0||data.refundStatus!=="succeeded"))return respond({accepted:true,review:true});
  // D1 batch binds the first observed merchant order and inserts an event atomically.
  // A conflict cannot associate a second order with the same checkout.
  await db.batch([
    db.prepare("UPDATE billing_checkouts SET provider_order_id=? WHERE ref=? AND (provider_order_id IS NULL OR provider_order_id=?)").bind(order,ref,order),
    db.prepare(`INSERT OR IGNORE INTO billing_events(event_type,event_id,order_id,ref,occurred_ms,status,period_end_ms,period_number,payment_id,refunded_minor,original_minor)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM billing_checkouts WHERE ref=? AND provider_order_id=?)`).bind(type,event.eventId,order,ref,ts,status,Number.isFinite(end)?end:null,period,paymentId,refunded,original,ref,order)
  ]);
  return respond({accepted:true});
}
async function chargeImages(db,user,now,n){
  const month=new Date(now).toISOString().slice(0,7);
  return db.prepare("INSERT INTO billing_usage(user_id,month,jobs) VALUES(?,?,?) ON CONFLICT(user_id,month) DO UPDATE SET jobs=jobs+excluded.jobs WHERE jobs+excluded.jobs<=? RETURNING jobs").bind(user.id,month,n,MONTHLY_JOBS).first();
}
async function authorizeBatch(req,db,url,now){
  if(!sameOrigin(req,url))return respond({error:"origin_rejected"},403);
  const user=await getUser(req,db,now);if(!user)return respond({error:"sign_in_required"},401);
  if(!(await entitlement(db,user,now)).subscription)return respond({error:"paid_plan_required"},403);
  let body;try{body=await bodyJson(req);}catch{return respond({error:"invalid_request"},400);}
  const sizes=body.sizes;if(!Array.isArray(sizes)||sizes.length<1||sizes.length>BATCH_MAX||sizes.some(n=>!Number.isSafeInteger(n)||n<=0||n>TOTAL_BYTES)||sizes.reduce((s,n)=>s+n,0)>TOTAL_BYTES)return respond({error:"batch_limit_exceeded"},400);
  const updated=await chargeImages(db,user,now,sizes.length);
  if(!updated)return respond({error:"monthly_limit_reached"},429);
  return respond({ok:true,mode:"prod",used:updated.jobs,limit:MONTHLY_JOBS});
}

async function authorizeSingle(req,db,env,url,now,fetcher){
  if(!sameOrigin(req,url))return respond({error:"origin_rejected"},403);
  // Local processing remains available while sales are disabled or catalog is not confirmed.
  if(env.BILLING_FREE_LIMIT_ENABLED!=="true"||env.BILLING_LIVE_SALES_ENABLED!=="true")return respond({ok:true,limited:false});
  const live=await Promise.all([providerCatalog(env,fetcher,now,MONTH_PLAN),providerCatalog(env,fetcher,now,YEAR_PLAN)]);
  if(!live.every(x=>x.ready))return respond({ok:true,limited:false});
  const user=await getUser(req,db,now);
  if(user&&(await entitlement(db,user,now)).subscription){
    const updated=await chargeImages(db,user,now,1);if(!updated)return respond({error:"monthly_limit_reached"},429);
    return respond({ok:true,limited:true,used:updated.jobs,limit:MONTHLY_JOBS});
  }
  let guest=cookieValue(req,GUEST);
  const fresh=!validToken(guest);if(fresh)guest=random();
  const subject=user?"u_"+hash(user.id):"g_"+hash(guest),day=new Date(now).toISOString().slice(0,10);
  const updated=await db.prepare("INSERT INTO billing_free_usage(subject,day,exports) VALUES(?,?,1) ON CONFLICT(subject,day) DO UPDATE SET exports=exports+1 WHERE exports<1 RETURNING exports").bind(subject,day).first();
  const r=updated?respond({ok:true,limited:true,used:1,limit:1}):respond({error:"free_daily_limit_reached",limit:1},429);
  if(!user&&fresh)r.headers.append("Set-Cookie",cookie(GUEST,guest,60*60*24*31));
  return r;
}
export async function handleBillingLive(req,env,url,plans,{fetcher=(input,init)=>fetch(input,init),now=Date.now()}={}) {
  if(!liveEnabled(env,url))return null;
  const path=url.pathname, db=env.BILLING_LIVE_DB, method=req.method;
  if(!path.startsWith("/api/auth/")&&!path.startsWith("/api/pay/")&&path!=="/api/webhooks/waffo")return null;
  try{
    // Explicit DB marker prevents accidental test/events database reuse.
    const marker=await db.prepare("SELECT value FROM billing_environment WHERE name=?").bind("mode").first();
    if(marker?.value!=="prod")return respond({error:"billing_database_environment_unconfirmed"},503);
    if(path==="/api/auth/config"&&method==="GET")return respond({connected:googleReady(env),sign_in_ready:googleReady(env),provider:"google",mode:"prod"});
    if(path==="/api/auth/google/start"&&method==="GET")return await authStart(req,db,env,url,now);
    if(path===REDIRECT&&method==="GET")return await authCallback(req,db,env,url,fetcher,now);
    if(path==="/api/auth/me"&&method==="GET"){const user=await getUser(req,db,now);if(!user)return respond({signedIn:false,authenticated:false,plan:"free"},401);return respond({signedIn:true,authenticated:true,user:{email:user.email,name:user.display_name,picture:null},...await entitlement(db,user,now)});}
    if(path==="/api/auth/logout"&&method==="POST"){
      if(!sameOrigin(req,url))return respond({error:"origin_rejected"},403);
      const token=cookieValue(req,SESSION);if(validToken(token))await db.prepare("DELETE FROM billing_sessions WHERE token_hash=?").bind(hash(token)).run();
      const r=respond({ok:true});r.headers.append("Set-Cookie",cookie(SESSION,"",0));r.headers.append("Set-Cookie",cookie(HINT,"",0,false));return r;
    }
    if(path==="/api/pay/status"&&method==="GET"){const configured=paymentReady(env); const armed=env.BILLING_LIVE_SALES_ENABLED==="true"; const canVerify=armed&&configured&&paymentReady(env,YEAR_PLAN); const results=canVerify?await Promise.all([providerCatalog(env,fetcher,now,MONTH_PLAN),providerCatalog(env,fetcher,now,YEAR_PLAN)]):[]; const ready=results.length===2&&results.every(x=>x.ready); return respond({keysBound:Boolean(configured),mode:"prod",sandbox:false,live_checkout_ready:ready,live_key_format_valid:Boolean(paymentKey(env)),live_webhook_ready:webhookReady(env),live_annual_configured:paymentReady(env,YEAR_PLAN),publicSalesAllowed:ready,freeDailyLimit:ready&&env.BILLING_FREE_LIMIT_ENABLED==="true"?1:null});}
    if(path==="/api/pay/verify-live"&&method==="GET"){if(!await getUser(req,db,now))return respond({error:"sign_in_required"},401);const plan=url.searchParams.get("plan")||MONTH_PLAN;if(!Object.hasOwn(PLAN_CATALOG,plan))return respond({error:"unsupported_plan"},400);return respond(await providerCatalog(env,fetcher,now,plan));}
    if(path==="/api/pay/plan"&&method==="GET"){const offers=env.BILLING_LIVE_SALES_ENABLED==="true"?await Promise.all([providerCatalog(env,fetcher,now,MONTH_PLAN),providerCatalog(env,fetcher,now,YEAR_PLAN)]):[];return respond({publicSalesAllowed:offers.length===2&&offers.every(x=>x.ready),plans});}
    if(path==="/api/pay/checkout"&&method==="POST")return await checkout(req,db,env,url,fetcher,now);
    if(path==="/api/webhooks/waffo"&&method==="POST")return await webhook(req,db,env,now);
    if(path==="/api/pay/batch/authorize"&&method==="POST")return await authorizeBatch(req,db,url,now);
    if(path==="/api/pay/single/authorize"&&method==="POST")return await authorizeSingle(req,db,env,url,now,fetcher);
    return respond({error:"billing_route_unavailable"},404);
  }catch{return respond({error:"billing_service_unavailable"},503);}
}
