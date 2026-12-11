"use client";

import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsConfig = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[][] };
};

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;

    const tags = siteConfig.analyticsTags as AnalyticsConfig;
    const analyticsWindow = window as AnalyticsWindow;
    const appendScript = (src: string, options: { async?: boolean; defer?: boolean; attributes?: Record<string, string> } = {}) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = options.async ?? false;
      script.defer = options.defer ?? false;
      for (const [name, value] of Object.entries(options.attributes ?? {})) script.setAttribute(name, value);
      document.head.appendChild(script);
    };

    if (tags.ga4) {
      analyticsWindow.dataLayer ||= [];
      analyticsWindow.gtag = function (...args: unknown[]) { analyticsWindow.dataLayer?.push(args); };
      analyticsWindow.gtag("js", new Date());
      analyticsWindow.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`, { async: true });
    }

    if (tags.clarity) {
      analyticsWindow.clarity ||= Object.assign(
        (...args: unknown[]) => { (analyticsWindow.clarity!.q ||= []).push(args); },
        { q: [] as unknown[][] },
      );
      appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`, { async: true });
    }

    if (tags.gtm) {
      analyticsWindow.dataLayer ||= [];
      analyticsWindow.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`, { async: true });
    }

    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        defer: true,
        attributes: { "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }) },
      });
    }

    if (tags.plausible?.src && tags.plausible.domain) {
      appendScript(tags.plausible.src, { defer: true, attributes: { "data-domain": tags.plausible.domain } });
    }
  }, []);

  return null;
}
