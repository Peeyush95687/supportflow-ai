"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * While something is happening in the background (documents indexing, the
 * assistant drafting a reply), re-render the server page every few seconds so
 * the result appears without a manual reload. Pauses in hidden tabs and gives
 * up after `maxMs`; the page then shows whatever state it reached.
 */
export function AutoRefresh({ active, intervalMs = 2500, maxMs = 3 * 60 * 1000 }: { active: boolean; intervalMs?: number; maxMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - started > maxMs) return clearInterval(id);
      router.refresh();
    }, intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs, maxMs, router]);
  return null;
}
