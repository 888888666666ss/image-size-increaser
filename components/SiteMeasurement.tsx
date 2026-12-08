"use client";

import { useEffect } from "react";
import { reportSiteEvent } from "@/lib/analytics";

export function SiteMeasurement() {
  useEffect(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const externalReferrer = document.referrer ? new URL(document.referrer).hostname : "";
    const entrance = navigation?.type !== "reload" && (!externalReferrer || externalReferrer !== window.location.hostname);
    const source = new URL(window.location.href).searchParams.get("utm_source");
    reportSiteEvent("page_view", {
      ...(entrance ? { entrance: true } : {}),
      ...(entrance && externalReferrer ? { referrer: externalReferrer } : {}),
      ...(entrance && source ? { utm_source: source.slice(0, 100) } : {}),
    });
  }, []);
  return null;
}
