import { cn } from "@/lib/utils";

/**
 * Mark: two nodes joined by a line — a question routed from the AI (filled)
 * to a person (ring). The handoff is the product's core idea.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden className={cn("size-7", className)}>
      <rect width="28" height="28" rx="7" fill="var(--ink-panel)" />
      <path d="M9 18.5c3.5 0 4-9 10-9" stroke="#7FD1C7" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <circle cx="9" cy="18.5" r="3" fill="#7FD1C7" />
      <circle cx="19" cy="9.5" r="2.6" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-heading text-lg font-semibold tracking-tight">SupportFlow</span>
    </span>
  );
}
