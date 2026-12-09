"use client";

import { useEffect } from "react";

type ClarityQueue = ((...args: unknown[]) => void) & { q: IArguments[] };

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ClarityQueue;
};

export function AnalyticsTags({ ga4, clarity }: { ga4?: string | null; clarity?: string | null }) {
  useEffect(() => {
    const analyticsWindow = window as AnalyticsWindow;
    const added: HTMLScriptElement[] = [];

    if (ga4) {
      analyticsWindow.dataLayer = analyticsWindow.dataLayer ?? [];
      analyticsWindow.gtag = function gtag() {
        analyticsWindow.dataLayer?.push(arguments);
      };
      analyticsWindow.gtag("js", new Date());
      analyticsWindow.gtag("config", ga4);
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`;
      script.dataset.shipsiteAnalytics = "ga4";
      document.head.appendChild(script);
      added.push(script);
    }

    if (clarity) {
      const clarityQueue: ClarityQueue = Object.assign(
        function clarityCommand() {
          clarityQueue.q.push(arguments);
        },
        { q: [] as IArguments[] },
      );
      analyticsWindow.clarity = clarityQueue;
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`;
      script.dataset.shipsiteAnalytics = "clarity";
      document.head.appendChild(script);
      added.push(script);
    }

    return () => {
      added.forEach((script) => script.remove());
    };
  }, [ga4, clarity]);

  return null;
}
