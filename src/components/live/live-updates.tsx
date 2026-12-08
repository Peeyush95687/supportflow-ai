"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api/client";

/**
 * Keeps open pages current without websockets (Vercel's free tier has no
 * long-lived connections). Polls a tiny cursor endpoint while the tab is
 * visible, checks again the moment it becomes visible, and re-renders the
 * server page only when the cursor moves. Errors back off to a minute; a
 * signed-out response stops polling.
 */
type LiveState = { unread: number; setUnread: (n: number) => void };

const LiveContext = createContext<LiveState>({ unread: 0, setUnread: () => {} });
export const useLiveUpdates = () => useContext(LiveContext);

const INTERVAL_MS = 10_000;
const MAX_BACKOFF_MS = 60_000;

export function LiveUpdatesProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const cursor = useRef<string | null>(null);

  const check = useCallback(async () => {
    const result = await apiFetch<{ cursor: string; unread: number }>("/api/updates", { cache: "no-store" });
    if (!result.ok) return result.status === 401 ? "stop" : "error";
    setUnread(result.data.unread);
    if (cursor.current !== null && cursor.current !== result.data.cursor) router.refresh();
    cursor.current = result.data.cursor;
    return "ok";
  }, [router]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = INTERVAL_MS;
    let stopped = false;
    let running = false;

    const tick = async () => {
      clearTimeout(timer);
      if (stopped) return;
      if (document.visibilityState === "visible" && !running) {
        running = true;
        const outcome = await check();
        running = false;
        if (outcome === "stop") {
          stopped = true;
          return;
        }
        delay = outcome === "error" ? Math.min(delay * 2, MAX_BACKOFF_MS) : INTERVAL_MS;
      }
      timer = setTimeout(tick, delay);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };

    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  const value = useMemo(() => ({ unread, setUnread }), [unread]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
