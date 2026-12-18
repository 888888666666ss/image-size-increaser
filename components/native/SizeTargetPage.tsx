import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ImageByteTool } from "./ImageByteTool";
import { renderCopy } from "./renderCopy";

export default function SizeTargetPage({ route, content, config }: NativeRouteProps) {
  const initialTargetKB = route.path === "/increase-image-size-to-50-kb/" ? 50 : 200;
  return <>
    <SiteHeader config={config} currentPath={route.path} />
    <main id="main">
      <section className="hero shell" aria-labelledby="page-title">
        <div className="hero-copy"><h1 id="page-title">{content.h1}</h1></div>
        <ImageByteTool t={uiStringsFor(config.language)} initialTargetKB={initialTargetKB} />
        <div className="tool-after"><p>{renderCopy(content.heroText)}</p></div>
      </section>
      <div className="document-body shell">
        {content.sections.map(section => <section id={section.id} key={section.id}>
          <h2>{section.title}</h2>
          <p>{renderCopy(section.body)}</p>
        </section>)}
        {content.faq?.length ? <section id="faq">
          <h2>Frequently asked questions</h2>
          {content.faq.map(entry => <details key={entry.question}>
            <summary>{entry.question}</summary>
            <p>{renderCopy(entry.answer)}</p>
          </details>)}
        </section> : null}
      </div>
    </main>
    <SiteFooter config={config} />
  </>;
}
