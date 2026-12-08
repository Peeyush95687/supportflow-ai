"use client";

import { useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type VolumePoint = { day: string; assistant: number; team: number };

const SERIES = [
  { key: "assistant", label: "Assistant only", swatch: "bg-series-assistant" },
  { key: "team", label: "Team stepped in", swatch: "bg-series-team" },
] as const;

const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en", { timeZone: "UTC", ...opts }).format(new Date(iso));

/** Clean 1/2/5 × 10^n steps; at most four gridlines above the baseline. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  // Counts are whole numbers, so never step by less than 1.
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? power * 10);
  const ticks = [0];
  while (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/**
 * Conversations started per day, stacked by who handled them. Bars grow from
 * one baseline, capped at 24px wide with a 2px surface gap between segments.
 * Pointer and arrow keys move one readout across the days; the same numbers
 * are in the table view, so the tooltip never gates anything.
 */
export function VolumeChart({ points }: { points: VolumePoint[] }) {
  const id = useId();
  const plotRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const ticks = niceTicks(Math.max(...points.map((p) => p.assistant + p.team)));
  const top = ticks[ticks.length - 1] || 1;
  const n = points.length;
  const short = n <= 7;
  const labelAt = new Set(short ? points.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1]);

  function fromPointer(clientX: number) {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || n === 0) return;
    const i = Math.floor(((clientX - rect.left) / rect.width) * n);
    setActive(Math.min(n - 1, Math.max(0, i)));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    if (e.key in moves) {
      e.preventDefault();
      setActive((i) => Math.min(n - 1, Math.max(0, (i ?? (moves[e.key] > 0 ? -1 : n)) + moves[e.key])));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : n - 1);
    } else if (e.key === "Escape") {
      setActive(null);
    }
  }

  const point = active === null ? null : points[active];
  const readout = point
    ? `${dayLabel(point.day, { weekday: "short", month: "short", day: "numeric" })}: ${point.assistant} assistant only, ${point.team} team stepped in, ${point.assistant + point.team} total`
    : "";

  return (
    <figure aria-labelledby={`${id}-title`} className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <figcaption id={`${id}-title`} className="text-base font-semibold">
          Conversations started per day
        </figcaption>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span aria-hidden className={cn("size-2.5 rounded-[2px]", s.swatch)} />
              {s.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
        {/* Y axis */}
        <div aria-hidden className="relative h-56 text-right text-xs text-muted-foreground tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div
          ref={plotRef}
          role="group"
          tabIndex={0}
          aria-label="Daily conversations. Use the left and right arrow keys to read each day."
          aria-describedby={`${id}-readout`}
          onPointerMove={(e) => fromPointer(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onFocus={() => setActive((i) => i ?? n - 1)}
          onKeyDown={onKeyDown}
          className="relative h-56 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {ticks.map((t) => (
            <span
              key={t}
              aria-hidden
              className={cn("absolute inset-x-0 h-px", t === 0 ? "bg-foreground/25" : "bg-border")}
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}

          <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {points.map((p, i) => {
              const total = p.assistant + p.team;
              return (
                <div key={p.day} className={cn("flex h-full items-end justify-center", active === i && "bg-muted/70")}>
                  {total > 0 && (
                    <div
                      className="flex w-[min(24px,70%)] flex-col gap-[2px]"
                      style={{ height: `${(total / top) * 100}%` }}
                    >
                      {p.team > 0 && (
                        <span className="min-h-[2px] rounded-t-[4px] bg-series-team" style={{ flex: `${p.team} 1 0` }} />
                      )}
                      {p.assistant > 0 && (
                        <span
                          className={cn("min-h-[2px] bg-series-assistant", p.team === 0 && "rounded-t-[4px]")}
                          style={{ flex: `${p.assistant} 1 0` }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {point && active !== null && (
            <div
              aria-hidden
              // Sits inside the plot beside the active day, on whichever side has room.
              className="pointer-events-none absolute top-1 z-10 w-max min-w-40 rounded-md border bg-popover px-3 py-2 text-sm shadow-[0_6px_20px_rgb(21_33_43/0.12)]"
              style={
                active < n / 2
                  ? { left: `calc(${((active + 1) / n) * 100}% + 0.5rem)` }
                  : { right: `calc(${((n - active) / n) * 100}% + 0.5rem)` }
              }
            >
              <p className="text-xs text-muted-foreground">
                {dayLabel(point.day, { weekday: "short", month: "short", day: "numeric" })}
              </p>
              <dl className="mt-1.5 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
                {SERIES.map((s) => (
                  <div key={s.key} className="contents">
                    <dd className="font-semibold tabular-nums">{point[s.key]}</dd>
                    <dt className="flex items-center gap-2 text-muted-foreground">
                      <span className={cn("h-0.5 w-3 rounded-full", s.swatch)} />
                      {s.label}
                    </dt>
                  </div>
                ))}
                <dd className="border-t pt-1 font-semibold tabular-nums">{point.assistant + point.team}</dd>
                <dt className="border-t pt-1 text-muted-foreground">Total</dt>
              </dl>
            </div>
          )}
        </div>

        {/* X axis */}
        <div />
        <div aria-hidden className="relative mt-2 h-5 text-xs text-muted-foreground">
          {points.map((p, i) =>
            labelAt.has(i) ? (
              <span
                key={p.day}
                className={cn(
                  "absolute whitespace-nowrap",
                  short ? "-translate-x-1/2" : i === 0 ? "" : i === n - 1 ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: short || (i !== 0 && i !== n - 1) ? `${((i + 0.5) / n) * 100}%` : i === 0 ? "0%" : "100%" }}
              >
                {dayLabel(p.day, short ? { weekday: "short" } : { month: "short", day: "numeric" })}
              </span>
            ) : null,
          )}
        </div>
      </div>

      <p id={`${id}-readout`} aria-live="polite" className="sr-only">
        {readout}
      </p>

      <details className="mt-4 text-sm">
        <summary className="inline-flex h-11 cursor-pointer items-center rounded-md font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          View as table
        </summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-lg border">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Day</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Assistant only</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Team stepped in</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {[...points].reverse().map((p) => (
                <tr key={p.day}>
                  <th scope="row" className="px-3 py-1.5 font-normal">
                    {dayLabel(p.day, { weekday: "short", month: "short", day: "numeric" })}
                  </th>
                  <td className="px-3 py-1.5 text-right">{p.assistant}</td>
                  <td className="px-3 py-1.5 text-right">{p.team}</td>
                  <td className="px-3 py-1.5 text-right font-medium">{p.assistant + p.team}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
