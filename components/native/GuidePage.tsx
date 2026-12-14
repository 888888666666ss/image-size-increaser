import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { renderCopy } from "./renderCopy";

export default function GuidePage({ content, config }: NativeRouteProps) {
  return <><SiteHeader config={config} currentPath="/increase-image-size-to-100-kb/"/><main id="main" className="document-page guide-document"><header className="document-hero shell"><h1>{content.h1}</h1><p>{renderCopy(content.heroText)}</p><a className="primary button" href="/#tool">Open the image size tool</a></header><div className="document-body shell">{content.sections.map(section => <section id={section.id} key={section.id}><h2>{section.title}</h2>{section.body&&<p>{renderCopy(section.body)}</p>}{section.steps&&<ol>{section.steps.map(step=><li key={step.title}><strong>{step.title}</strong><p>{renderCopy(step.body)}</p></li>)}</ol>}</section>)}</div></main><SiteFooter config={config}/></>;
}
