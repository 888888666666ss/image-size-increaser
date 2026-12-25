"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useLiveStatus } from "./LiveBilling";
import type { UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";
import { checkExactGuideTarget } from "@/lib/exact-guide-target";
import { padImageBytes, PaddingConstraintError, MAX_OUTPUT_BYTES } from "@/lib/format-safe-image-padding";

type Result = { url:string; blob:Blob; name:string; width:number; height:number; mime:string; sourceBytes:number; targetText:string };
type Mode = "exact" | "range" | "preset";
const allowed = ["image/jpeg", "image/png", "image/webp"];
const fmt = (mime:string) => mime === "image/jpeg" ? "JPG" : mime === "image/png" ? "PNG" : "WebP";
const presetValues = [100, 250, 500, 1000];

type Unit = "KB" | "MB";
type InitialTarget = { mode?: Mode; value?: number; unit?: Unit };

export function ImageByteTool({ t, initialTarget, jpgOnly = false }:{ t:UiStrings; initialTarget?:InitialTarget; jpgOnly?:boolean }) {
  const accepts = jpgOnly ? ["image/jpeg"] : allowed;
  const invalidFileMessage = jpgOnly ? "Choose a valid static JPG or JPEG image." : t.invalidImage;
  const initialMode = initialTarget?.mode ?? "exact";
  const initialValue = String(initialTarget?.value ?? 100);
  const initialUnit = initialTarget?.unit ?? "KB";
  const initialMax = String(Math.max((initialTarget?.value ?? 100) + 1, Math.ceil((initialTarget?.value ?? 100) * 1.2)));
  const input = useRef<HTMLInputElement>(null);
  const selectedFile = useRef<File | null>(null);
  const targetValue = useRef(initialValue);
  const targetMax = useRef(initialMax);
  const targetUnit = useRef<Unit>(initialUnit);
  const billing=useLiveStatus();const [billingMessage,setBillingMessage]=useState("");const exportInFlight=useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<Mode>(initialMode);
  const [value, setValue] = useState(initialValue);
  const [max, setMax] = useState(initialMax);
  const [preset, setPreset] = useState("500");
  const [unit, setUnit] = useState(initialUnit);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  const [downloadStarted, setDownloadStarted] = useState(false);
  const downloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);
  useEffect(() => {
    setDownloadStarted(false);
    return () => { if (downloadTimer.current !== null) clearTimeout(downloadTimer.current); };
  }, [result]);

  async function startDownload(event: MouseEvent<HTMLAnchorElement>){
    const link=event.currentTarget;
    if(link.getAttribute("aria-disabled")==="true"||exportInFlight.current){event.preventDefault();return;}
    link.setAttribute("aria-disabled","true");
    // Do not interrupt the established free path while public payments are not ready.
    if(!billing.ready||billing.freeDailyLimit!==1){setDownloadStarted(true);downloadTimer.current=setTimeout(()=>link.removeAttribute("aria-disabled"),1200);return;}
    event.preventDefault();exportInFlight.current=true;setBillingMessage("");
    try {
      const r=await fetch("/api/pay/single/authorize",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:"{}"});
      const data=await r.json();
      if(!r.ok||data.ok!==true){setBillingMessage(data.error==="free_daily_limit_reached"?"Today's free image export has been used. Sign in or choose Pro to continue.":data.error==="monthly_limit_reached"?"Your Pro monthly image quota has been used.":"Could not verify your image allowance. Please try again later.");return}
      const exportLink=document.createElement("a");exportLink.href=link.href;exportLink.download=link.download;exportLink.click();setDownloadStarted(true);
    }catch{setBillingMessage("Could not verify your image allowance. Please try again later.")}
    finally{exportInFlight.current=false;downloadTimer.current=setTimeout(()=>link.removeAttribute("aria-disabled"),1200)}
  }

  function setTarget(nextValue:string, nextMax:string, nextUnit:Unit) {
    targetValue.current = nextValue;
    targetMax.current = nextMax;
    targetUnit.current = nextUnit;
    setValue(nextValue);
    setMax(nextMax);
    setUnit(nextUnit);
  }

  function pick(nextFile?:File) {
    setBillingMessage("");setError("");
    setResult(null);
    selectedFile.current = nextFile ?? null;
    if (!nextFile) { setFile(null); return; }
    if (!accepts.includes(nextFile.type)) { setFile(null); setError(invalidFileMessage); return; }
    if (nextFile.size > 50_000_000) { setFile(null); setError(t.tooLarge); return; }
    setFile(nextFile);
    const useMb = nextFile.size >= 1_000_000;
    const nextUnit = useMb ? "MB" : "KB";
    const multiplier = useMb ? 1_000_000 : 1_000;
    const currentTarget = Number(targetValue.current) * (targetUnit.current === "MB" ? 1_000_000 : 1_000);
    if (!initialTarget && kind === "exact" && (!Number.isFinite(currentTarget) || currentTarget <= nextFile.size)) {
      const next = Math.floor(nextFile.size / multiplier) + 1;
      setTarget(String(next), String(Math.max(next + 1, Math.ceil(next * 1.2))), nextUnit);
    }
  }

  useEffect(() => {
    const capture = (event:Event) => {
      const control = event.target;
      if (control instanceof HTMLInputElement && control.dataset.toolInput === "source") {
        selectedFile.current = control.files?.[0] ?? null;
      }
    };
    document.addEventListener("input", capture, true);
    document.addEventListener("change", capture, true);
    return () => {
      document.removeEventListener("input", capture, true);
      document.removeEventListener("change", capture, true);
    };
  }, []);

  async function run() {
    const selected = input.current?.files?.item(0) ?? selectedFile.current ?? file;
    if (!selected) { setError(error || t.waitingFile); input.current?.focus(); return; }
    if (!accepts.includes(selected.type)) { setFile(null); setResult(null); setError(invalidFileMessage); return; }
    const activeUnit = targetUnit.current;
    const multiplier = activeUnit === "MB" ? 1_000_000 : 1_000;
    let low = kind === "preset" ? Math.round(Number(preset) * 1_000) : Math.round(Number(targetValue.current) * multiplier);
    let high = Math.round(Number(targetMax.current) * multiplier);
    if (!Number.isSafeInteger(low) || low <= 0 || low > MAX_OUTPUT_BYTES) { setResult(null); setError("Enter a valid target up to 100 MB."); return; }
    // An uploaded file can be larger than the visible default (and automated file
    // injection can bypass the input's React change handler). Keep the increase
    // workflow usable by moving that stale default to the next whole unit.
    const fixedExactGuide = initialTarget !== undefined && kind === "exact";
    if (fixedExactGuide && !checkExactGuideTarget(selected.size, low)) { setFile(selected); setResult(null); setError("The source exceeds the exact target, or the target is invalid. Choose a smaller image or use a compressor."); return; }
    if (!fixedExactGuide && kind === "exact" && low < selected.size) {
      low = (Math.floor(selected.size / multiplier) + 1) * multiplier;
      const nextValue = String(low / multiplier);
      const nextMax = String(Math.max(low / multiplier + 1, Math.ceil((low / multiplier) * 1.2)));
      setTarget(nextValue, nextMax, activeUnit);
      high = Number(nextMax) * multiplier;
    }
    if (kind === "range" && (!Number.isSafeInteger(high) || high < low || high > MAX_OUTPUT_BYTES)) {
      setResult(null); setError("Enter a valid range, with maximum at least minimum and no more than 100 MB."); return;
    }
    if (kind === "preset" && low < selected.size) {
      setResult(null); setError(t.invalidTarget); return;
    }
    setFile(selected);
    setResult(null);
    track("condition_submitted", { target_type: kind, unit: activeUnit });
    track("used_tool", { target_type: kind, unit: activeUnit });
    track("task_start", { capability: "increase-image-file-bytes", target_type: kind, unit: activeUnit });
    setBusy(true);
    setError("");
    setProgress(25);
    try {
      const sourceUrl = URL.createObjectURL(selected);
      const dimensions = await new Promise<{width:number;height:number}>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve({ width:image.naturalWidth, height:image.naturalHeight });
        image.onerror = reject;
        image.src = sourceUrl;
      });
      URL.revokeObjectURL(sourceUrl);
      setProgress(60);
      const padded = padImageBytes(new Uint8Array(await selected.arrayBuffer()), selected.type, low, kind === "range" ? high : low);
      const blob = new Blob([padded.buffer], { type:selected.type });
      setProgress(90);
      const name = selected.name.replace(/\.[^.]+$/, "") + `-${blob.size}b.${fmt(selected.type).toLowerCase()}`;
      const url = URL.createObjectURL(blob);
      try {
        const verified = await new Promise<{width:number;height:number}>((resolve,reject) => {
          const image = new Image();
          image.onload = () => resolve({width:image.naturalWidth,height:image.naturalHeight});
          image.onerror = reject; image.src = url;
        });
        if (verified.width !== dimensions.width || verified.height !== dimensions.height) throw new Error("Output dimensions changed");
      } catch (e) { URL.revokeObjectURL(url); throw e; }
      if (result) URL.revokeObjectURL(result.url);
      setResult({ url, blob, name, width:dimensions.width, height:dimensions.height, mime:selected.type, sourceBytes:selected.size, targetText:kind === "range" ? `${low} B to ${high} B` : `${low} B` });
      track("task_complete", { capability: "increase-image-file-bytes", target_type: kind, unit: activeUnit });
      setProgress(100);
    } catch (error) {
      setError(error instanceof PaddingConstraintError ? error.message : invalidFileMessage);
    } finally {
      setBusy(false);
    }
  }

  const state = error ? "error" : result ? "success" : busy ? "processing" : file ? "ready" : "empty";
  return <section id="tool" className="tool-card" data-capability="increase-image-file-bytes" data-operation="tool-spec" data-state={state} data-shipsite-manual-tasks>
    <div className="tool-grid">
      <label className="upload-zone"><span>{file ? t.replaceImage : t.chooseImage}</span><small>{file ? `${file.name} · ${file.size} B` : jpgOnly ? "JPG or JPEG — up to 50 MB" : t.fileHint}</small><input ref={input} id="source" name="source" data-tool-input="source" type="file" accept={jpgOnly ? "image/jpeg,.jpg,.jpeg" : "image/jpeg,image/png,image/webp"} onChange={event => pick(event.target.files?.[0])}/></label>
      <div className="target-panel">
        <label className="mode-tabs">{t.targetType}<select data-tool-input="target-type" value={kind} onChange={event => setKind(event.target.value as Mode)}><option value="exact">{t.exact}</option><option value="range">{t.range}</option><option value="preset">{t.preset}</option></select></label>
        <div className="target-controls">
          {kind !== "preset" && <label>{kind === "range" ? t.lowerLimit : t.targetSize}<input data-tool-input="target-value" type="number" min="0.001" value={value} onChange={event => { targetValue.current = event.target.value; setValue(event.target.value); }}/></label>}
          <label className={kind === "range" ? "" : "range-reference"}>{kind === "range" ? t.upperLimit : `${t.upperLimit} (${t.range.toLowerCase()})`}<input data-tool-input="range-max" type="number" value={max} onChange={event => { targetMax.current = event.target.value; setMax(event.target.value); }}/></label>
          {kind === "preset" && <label>{t.presetSize}<select data-tool-input="preset-value" value={preset} onChange={event => setPreset(event.target.value)}>{presetValues.map(number => <option key={number} value={number}>{number >= 1000 ? `${number / 1000} MB` : `${number} KB`}</option>)}</select></label>}
          {kind !== "preset" && <label>{t.unit}<select data-tool-input="unit" value={unit} onChange={event => { const nextUnit: Unit = event.target.value === "MB" ? "MB" : "KB"; targetUnit.current = nextUnit; setUnit(nextUnit); }}><option>KB</option><option>MB</option></select></label>}
        </div>
      </div>
    </div>
    {file ? <button data-jtbd-action data-tool-action="submit" data-tool-primary className="primary tool-run" type="button" aria-disabled={busy} onClick={run}>{busy ? t.processing : t.start}</button> : <button data-jtbd-action data-tool-primary className="primary tool-run" type="button" onClick={() => input.current?.click()}>{t.chooseImage}</button>}
    {error && <p className="error" data-tool-output role="alert">{error}</p>}
    {busy && <div className="working"><p>{t.processing}</p><div className="progress" role="progressbar" aria-label={t.progress} aria-valuenow={progress}><i style={{ width:`${progress}%` }}/></div></div>}
    {result && <div className="result" data-tool-output><div className="result-head"><div><h2>{t.resultTitle}</h2><strong className="pass">{t.passed}</strong></div><a className="primary button" data-tool-download data-image-download href={result.url} download={result.name} onClick={startDownload}>{t.download}</a></div><div role="status">{downloadStarted ? t.downloadStarted : ""}</div>{billingMessage&&<p role="alert">{billingMessage} <a href="/pricing/">View plans</a></p>}<div className="result-visual"><img src={result.url} alt={`Processed preview of ${result.name}`}/><div className="result-stats"><dl><div><dt>{t.source} · {t.actualBytes}</dt><dd>{result.sourceBytes} B</dd></div><div><dt>{t.output} · {t.actualBytes}</dt><dd>{result.blob.size} B</dd></div><div><dt>{t.dimensions}</dt><dd>{result.width} × {result.height}</dd></div><div><dt>{t.format}</dt><dd>{fmt(result.mime)}</dd></div><div><dt>{t.target}</dt><dd>{result.targetText}</dd></div></dl><button type="button" className="secondary" onClick={() => { setResult(null); setFile(null); if (input.current) input.current.value = ""; }}>{t.reset}</button></div></div></div>}
  </section>;
}
