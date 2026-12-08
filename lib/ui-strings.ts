const primary = {
  skipToContent: "跳到主要内容",
  openMenu: "打开菜单",
  closeMenu: "关闭菜单",
  chooseImage: "选择图片",
  replaceImage: "更换图片",
  fileHint: "JPG、PNG 或 WebP，最大 50 MB",
  targetType: "目标类型",
  exact: "准确值",
  range: "闭区间",
  targetSize: "目标大小",
  upperLimit: "上限",
  unit: "单位",
  waitingFile: "先选择一张图片",
  start: "增大并核对",
  processing: "正在生成并复核文件…",
  progress: "处理进度",
  invalidImage: "请选择有效的 JPG、PNG 或 WebP 静态图片",
  tooLarge: "图片不能超过 50 MB",
  invalidTarget: "请输入大于当前文件体积的目标大小",
  invalidRange: "上限必须大于或等于下限",
  resultTitle: "核对结果",
  source: "原图",
  output: "导出文件",
  actualBytes: "实际字节",
  dimensions: "像素",
  format: "格式",
  target: "目标",
  passed: "达标",
  failed: "未达标",
  download: "下载结果",
  reset: "重新开始",
  localNote: "图片只在当前浏览器内处理，不会上传。",
  footerProduct: "产品",
  footerSupport: "支持",
  footerTrust: "信任"
} as const;
export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;
const translations: Record<string, Partial<UiStrings>> = {};
export function uiStringsFor(language: string): UiStrings { const code=(language||"").toLowerCase(); return {...primary,...(translations[code]??{})}; }
export function formatMessage(template:string, values:Record<string,string|number>){return template.replace(/\{(\w+)\}/g,(slot,name)=>name in values?String(values[name]):slot)}
export function formatNumber(value:number,language:string,options?:Intl.NumberFormatOptions){return new Intl.NumberFormat(language||"zh",options).format(value)}
export function formatPrice(amount:number,currency:string,language:string){return new Intl.NumberFormat(language||"zh",{style:"currency",currency}).format(amount)}
