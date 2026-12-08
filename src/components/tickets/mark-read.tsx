"use client";

import { useEffect } from "react";
import { markReadAction } from "@/actions/tickets";

/** Marks the conversation read once it has been shown, instead of writing during a GET render. */
export function MarkRead({ ticketId, hasUnread }: { ticketId: string; hasUnread: boolean }) {
  useEffect(() => {
    if (hasUnread) void markReadAction(ticketId);
  }, [ticketId, hasUnread]);
  return null;
}
