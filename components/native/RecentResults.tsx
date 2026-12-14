"use client";
import { useEffect, useState } from "react";

export function RecentResults() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    fetch("/api/_site/recent-results").then(response => response.ok ? response.json() : null).then(data => setCount(Number(data?.count ?? 0))).catch(() => undefined);
  }, []);
  return count > 0 ? <p className="recent-results">{count.toLocaleString()} verified {count === 1 ? "result" : "results"} completed in the last 7 days.</p> : null;
}
