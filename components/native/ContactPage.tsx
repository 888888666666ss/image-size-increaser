import type { NativeRouteProps } from "./registry";
import { SiteHeader,SiteFooter } from "@/components/site/SiteChrome";
import { renderCopy } from "./renderCopy";
import { ContactForm } from "./ContactForm";
export default function ContactPage({content,config}:NativeRouteProps){return <><SiteHeader config={config} currentPath="/contact/"/><main id="main" className="contact-page"><section className="contact-hero shell"><div><h1>{content.h1}</h1><p>{renderCopy(content.heroText)}</p></div><ContactForm/></section>{content.sections.map(s=><section id={s.id} key={s.id} className="contact-section"><div className="shell prose-grid"><div><h2>{s.title}</h2><p>{renderCopy(s.body)}</p></div>{s.items&&<div className="contact-notes">{s.items.map(i=><article key={i.title}><h3>{i.title}</h3><p>{renderCopy(i.body)}</p></article>)}</div>}</div></section>)}</main><SiteFooter config={config}/></>}
