"use client";
import { useState } from "react";
import { zipSync, strToU8 } from "fflate";
import { useAccount } from "@/components/AccountArea";
import { useSandboxStatus } from "./SandboxBilling";
import { padImageBytes } from "@/lib/format-safe-image-padding";

type Item = { file: File; target: string };
type Row = { file: string; status: string; source: number; target: number; output: number|string; message: string };
const MAX_TOTAL=50_000_000, MIME=["image/jpeg","image/png","image/webp"];
function csvCell(value:unknown){let t=String(value??"");if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"';}

export default function SandboxBatch() {
  const status=useSandboxStatus();
  return status.sandbox?<SandboxBatchInner/>:null;
}
function SandboxBatchInner(){
  const account=useAccount(), [items,setItems]=useState<Item[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[results,setResults]=useState<Row[]>([]);
  if(account.status!=="signed-in"||!["pro-monthly","pro-yearly"].includes(account.plan)||!account.subscription)return null;
  function choose(files:FileList|null){
    setMessage("");setResults([]);
    const list=Array.from(files||[]);
    if(!list.length||list.length>20||list.some(f=>!MIME.includes(f.type)||f.size<=0)||list.reduce((sum,f)=>sum+f.size,0)>MAX_TOTAL){setItems([]);setMessage("Choose 1–20 JPG, PNG or WebP images up to 50 MB total.");return;}
    setItems(list.map(f=>({file:f,target:String(Math.max(100,Math.ceil(f.size/1000)+1))})));
  }
  async function run(){
    if(busy||!items.length)return;
    const batch=items.map(i=>({...i,bytes:Math.round(Number(i.target)*1000)}));
    if(batch.some(i=>!Number.isSafeInteger(i.bytes)||i.bytes<i.file.size||i.bytes>MAX_TOTAL)||batch.reduce((sum,i)=>sum+i.bytes,0)>MAX_TOTAL){setMessage("Each target must be at least the original size; combined targets must not exceed 50 MB.");return;}
    setBusy(true);setMessage("");setResults([]);
    try{
      const auth=await fetch("/api/pay/batch/authorize",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({sizes:batch.map(i=>i.file.size)})});
      if(!auth.ok){setMessage("Paid test access or monthly quota could not be verified. No images were processed.");return;}
      const quota=await auth.json();if(quota.mode!=="test"||quota.ok!==true){setMessage("Test entitlement verification failed.");return;}
      const rows:Row[]=[], archive:Record<string,Uint8Array>={};
      for(const [idx,item] of batch.entries()){
        try{
          const original=await createImageBitmap(item.file);
          const w=original.width,h=original.height;original.close();
          const output=padImageBytes(new Uint8Array(await item.file.arrayBuffer()),item.file.type,item.bytes,item.bytes);
          const checked=await createImageBitmap(new Blob([output.buffer],{type:item.file.type}));
          const dimensionsMatch=checked.width===w&&checked.height===h;checked.close();
          if(output.byteLength!==item.bytes||!dimensionsMatch)throw new Error("Output verification failed");
          const extension=item.file.type==="image/jpeg"?"jpg":item.file.type==="image/png"?"png":"webp";
          const stem=item.file.name.replace(/\.[^.]+$/,"").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,50)||"image";
          const name=String(idx+1).padStart(2,"0")+"-"+stem+"-"+item.bytes+"B."+extension;
          archive[name]=output;rows.push({file:item.file.name,status:"verified",source:item.file.size,target:item.bytes,output:output.byteLength,message:"Pixel dimensions unchanged"});
        }catch(e){rows.push({file:item.file.name,status:"failed",source:item.file.size,target:item.bytes,output:"",message:e instanceof Error?e.message.slice(0,160):"Processing failed"});}
      }
      archive["results.csv"]=strToU8(["file,status,source_bytes,target_bytes,output_bytes,message",...rows.map(r=>[r.file,r.status,r.source,r.target,r.output,r.message].map(csvCell).join(","))].join("\r\n"));
      const zip=zipSync(archive,{level:0}), blob=new Blob([zip.buffer as ArrayBuffer],{type:"application/zip"}), href=URL.createObjectURL(blob);
      const a=document.createElement("a");a.href=href;a.download="imagesize-test-batch.zip";a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
      setResults(rows);setMessage("ZIP + verification CSV downloaded. Test monthly jobs used: "+quota.used+" / "+quota.limit+".");
    }catch{setMessage("Could not verify or complete the test batch. Recheck access before trying again.")}
    finally{setBusy(false);}
  }
  return <section className="tool-card shell" id="sandbox-batch"><h2>Pro test batch tool</h2><p>Sandbox entitlement verified. Images stay in your browser. Choose up to 20 files, 50 MB aggregate input and output. Set one exact KB target per file; download one ZIP and CSV.</p>
    <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>choose(e.target.files)} disabled={busy} aria-label="Choose test batch images"/>
    {items.map((item,idx)=><label key={idx} style={{display:"block",margin:"8px 0"}}>{item.file.name} ({item.file.size} B) Target KB <input type="number" min="0.001" step="0.001" value={item.target} disabled={busy} onChange={e=>setItems(old=>old.map((x,j)=>j===idx?{...x,target:e.target.value}:x))}/></label>)}
    <button className="primary button" type="button" disabled={busy||!items.length} onClick={run}>{busy?"Processing test batch…":"Process test batch and download ZIP"}</button>
    {message&&<p role="status">{message}</p>}
    {results.length>0&&<ul>{results.map((r,i)=><li key={i}>{r.file}: {r.status} {r.output} {r.message}</li>)}</ul>}
  </section>;
}
