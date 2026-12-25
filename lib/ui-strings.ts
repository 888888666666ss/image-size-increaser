const primary = {
  skipToContent: "Skip to main content",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  chooseImage: "Choose an image",
  replaceImage: "Replace image",
  fileHint: "JPG, PNG, or WebP — up to 50 MB",
  targetType: "Sizing mode",
  exact: "Exact size",
  range: "Size range",
  preset: "Common preset",
  targetSize: "Target file size",
  lowerLimit: "Minimum file size",
  upperLimit: "Maximum file size",
  presetSize: "Preset target",
  unit: "Unit",
  waitingFile: "Choose an image first",
  start: "Increase and verify",
  processing: "Creating and checking your file…",
  progress: "Processing progress",
  invalidImage: "Choose a valid static JPG, PNG, or WebP image",
  tooLarge: "The image must be no larger than 50 MB",
  invalidTarget: "Enter a target larger than the current file size",
  invalidRange: "The maximum must be greater than or equal to the minimum",
  resultTitle: "Verified result",
  source: "Original",
  output: "Output file",
  actualBytes: "Actual bytes",
  dimensions: "Dimensions",
  format: "Format",
  target: "Target",
  passed: "Target met",
  failed: "Target not met",
  download: "Download result",
  downloadStarted: "Download requested. Check your browser’s downloads.",
  reset: "Start over",
  localNote: "KB and MB are decimal units (1 KB = 1,000 bytes; 1 MB = 1,000,000 bytes). Your image stays in this browser.",
  footerProduct: "Product",
  footerSupport: "Support",
  footerTrust: "Trust"
} as const;
export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;
const chineseDownload = { download: "下载结果", downloadStarted: "已请求下载，请查看浏览器的下载记录。" };
const translations: Record<string, Partial<UiStrings>> = { zh: chineseDownload, "zh-cn": chineseDownload, "zh-hans": chineseDownload };
export function uiStringsFor(language: string): UiStrings { const code=(language||"").toLowerCase(); return {...primary,...(translations[code]??{})}; }
export function formatMessage(template:string, values:Record<string,string|number>){return template.replace(/\{(\w+)\}/g,(slot,name)=>name in values?String(values[name]):slot)}
export function formatNumber(value:number,language:string,options?:Intl.NumberFormatOptions){return new Intl.NumberFormat(language||"en",options).format(value)}
export function formatPrice(amount:number,currency:string,language:string){return new Intl.NumberFormat(language||"en",{style:"currency",currency}).format(amount)}
