import { FileText, UserRound } from "lucide-react";

/**
 * The sign-in screen's signature: a real conversation, built in HTML, that
 * shows what the product does: answer from the company's own docs, cite
 * them, and hand off to a person when the docs don't cover the question.
 * Plays once on load; reduced-motion users see it complete (see globals.css).
 */
type Line =
  | { kind: "customer"; text: string }
  | { kind: "ai"; text: string; source?: string }
  | { kind: "handoff"; text: string }
  | { kind: "agent"; name: string; text: string };

const LINES: Line[] = [
  { kind: "customer", text: "How do I export all my projects as CSV?" },
  {
    kind: "ai",
    text: "Open Settings, then Data, then Export, and choose CSV. Large exports arrive by email as a download link.",
    source: "Data export guide.pdf",
  },
  { kind: "customer", text: "We get 429 errors at 40 requests a minute. Your docs say the limit is 100." },
  { kind: "handoff", text: "Not covered in the knowledge base. Passed to the support team." },
  { kind: "agent", name: "Karan from Acme", text: "Can you send the X-Request-Id header from one failing call? I'll trace it." },
];

export function TranscriptPanel() {
  return (
    <div className="relative flex h-full flex-col justify-center overflow-hidden bg-ink-panel px-10 py-16 text-[#C9D6DA] xl:px-20">
      {/* Soft light from the upper right; no gradients behind text. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 -right-40 size-[36rem] rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(closest-side, #0B6B6B, transparent)" }}
      />

      <div className="relative mx-auto w-full max-w-lg">
        <p className="font-heading text-[clamp(1.75rem,2.4vw,2.4rem)] leading-[1.08] font-medium tracking-[-0.03em] text-balance text-white">
          Answers from your own docs. A person when the docs run out.
        </p>

        <ol className="mt-10 grid gap-3" aria-label="Example support conversation">
          {LINES.map((line, i) => (
            <li key={i} className="sf-arrive" style={{ "--delay": `${300 + i * 420}ms` } as React.CSSProperties}>
              <TranscriptLine line={line} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function TranscriptLine({ line }: { line: Line }) {
  switch (line.kind) {
    case "customer":
      return (
        <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-white/8 px-4 py-2.5 text-[0.95rem] text-white">
          {line.text}
        </div>
      );
    case "ai":
      return (
        <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-white/10 px-4 py-3">
          <p className="text-[0.95rem] leading-relaxed text-[#E6EEF0]">{line.text}</p>
          {line.source && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#7FD1C7]/12 px-2 py-1 text-xs text-[#7FD1C7]">
              <FileText className="size-3.5" aria-hidden />
              <span>Source: {line.source}</span>
            </p>
          )}
        </div>
      );
    case "handoff":
      return (
        <div className="flex items-center gap-3 py-1 text-sm text-[#E8B96A]">
          <span className="h-px flex-1 bg-[#E8B96A]/35" aria-hidden />
          <span>{line.text}</span>
          <span className="h-px flex-1 bg-[#E8B96A]/35" aria-hidden />
        </div>
      );
    case "agent":
      return (
        <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-[#0B6B6B]/35 px-4 py-3">
          <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#7FD1C7]">
            <UserRound className="size-3.5" aria-hidden />
            {line.name}
          </p>
          <p className="text-[0.95rem] leading-relaxed text-white">{line.text}</p>
        </div>
      );
  }
}
