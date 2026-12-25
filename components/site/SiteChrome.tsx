"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SandboxAccount } from "@/components/native/SandboxBilling";

export function SiteHeader({config,currentPath:_currentPath}:{config:SiteConfig;currentPath?:string}){
 const [open,setOpen]=useState(false); const pathname=usePathname(); const t=uiStringsFor(config.language);
 return <><a className="skip-link" href="#main">{t.skipToContent}</a><header className="site-header"><div className="shell header-inner"><a className="brand" href="/"><img src={config.brandLogo ?? "/brand/logo.svg"} alt="" width="36" height="36"/><span>{config.brandName}</span></a><button className="menu-button" type="button" aria-expanded={open} aria-controls="site-nav" onClick={()=>setOpen(!open)}>{open?t.closeMenu:t.openMenu}</button><nav id="site-nav" className={open?"nav open":"nav"} aria-label="Main navigation">{config.nav.map((item)=><a key={item.href} href={item.href} aria-current={pathname===item.href?"page":undefined}>{item.label}</a>)}<SandboxAccount/></nav></div></header></>
}
export function SiteFooter({config}:{config:SiteConfig}){return <footer className="site-footer"><div className="shell footer-grid"><div className="footer-brand"><strong>{config.brandName}</strong><p>{config.footerNote}</p></div>{(config.footerGroups ?? []).map(group=><div key={group.title}><strong>{group.title}</strong>{group.links.map(link=><a key={link.href} href={link.href}>{link.label}</a>)}</div>)}</div></footer>}
