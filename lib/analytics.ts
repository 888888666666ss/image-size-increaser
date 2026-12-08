"use client";

import { siteConfig } from "@/lib/site-config";

export type SiteEventName =
  | "task_start"
  | "task_complete"
  | "export"
  | "checkout"
  | "purchase"
  | "limit_reached"
  | "condition_submitted"
  | "result_unmet"
  | "page_view";

type MeasurementWindow = Window & {
  __shipsiteEvents?: Array<{ name: SiteEventName; path: string; at: string }>;
  gtag?: (command: "event", name: string, props: Record<string, unknown>) => void;
  plausible?: (name: string, options: { props: Record<string, unknown> }) => void;
  clarity?: (command: "event" | "set", name: string, value?: string) => void;
};

/** One first-party event path used for every measurable visitor action. */
export function reportSiteEvent(name: SiteEventName, props: Record<string, unknown> = {}): void {
  if (typeof window === "undefined") return;
  const measuredWindow = window as MeasurementWindow;
  const analyticsTags = siteConfig.analyticsTags ?? {};
  const path = window.location.pathname;
  measuredWindow.__shipsiteEvents ??= [];
  measuredWindow.__shipsiteEvents.push({ name, path, at: new Date().toISOString() });

  if (process.env.NEXT_PUBLIC_BUILD_ENV === "production" && Object.keys(analyticsTags).length) {
    measuredWindow.gtag?.("event", name, props);
    measuredWindow.plausible?.(name, { props });
    measuredWindow.clarity?.("event", name);
    measuredWindow.clarity?.("set", "funnel_step", name);
  }

  const body = JSON.stringify({ name, path, props });
  if (navigator.sendBeacon) {
    navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    return;
  }
  void fetch("/api/_site/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).then((response) => response.body?.cancel()).catch(() => undefined);
}
