import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ImageByteTool } from "./ImageByteTool";
import { renderCopy } from "./renderCopy";
import { exactGuideTargetKB } from "@/lib/exact-guide-target";

export default function GuidePage({ route, content, config }: NativeRouteProps) {
  const exactTarget = exactGuideTargetKB(route.path);
  const uploadHelp = route.path.replace(/\/+$/, '') === '/photo-file-size-too-small';
  const jpgOnly = route.path.replace(/\/+$/, '') === '/increase-image-size-in-kb-jpg';
  const initialTarget = exactTarget ?? (uploadHelp || jpgOnly ? 100 : undefined);
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main" className="document-page guide-document"><header className="document-hero shell"><h1>{content.h1}</h1><p>{renderCopy(content.heroText)}</p>{initialTarget !== undefined ? <ImageByteTool t={uiStringsFor(config.language)} initialTarget={{ mode:"exact", value:initialTarget, unit:"KB" }} jpgOnly={jpgOnly}/> : <a className="primary button" href="/#tool">Open the image size tool</a>}</header><div className="document-body shell">{content.sections.map(section => <section id={section.id} key={section.id}><h2>{section.title}</h2>{section.body&&<p>{renderCopy(section.body)}</p>}{section.steps&&<ol>{section.steps.map(step=><li key={step.title}><strong>{step.title}</strong><p>{renderCopy(step.body)}</p></li>)}</ol>}</section>)}{content.faq?.length ? <section id="faq"><h2>Frequently asked questions</h2>{content.faq.map(entry => <div key={entry.question}><h3>{entry.question}</h3><p>{renderCopy(entry.answer)}</p></div>)}</section> : null}</div></main><SiteFooter config={config}/></>;
}
