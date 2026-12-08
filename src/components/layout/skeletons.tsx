import { cn } from "@/lib/utils";

/**
 * Placeholders in the prerendered static shell (Cache Components). They match
 * the real layout's dimensions so nothing shifts when content streams in.
 */
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted motion-reduce:animate-none", className)} />;
}

export function SidebarSkeleton() {
  return (
    <div className="flex h-full flex-col gap-6 px-3 py-4" aria-busy="true" aria-label="Loading navigation">
      <Bone className="mx-2 h-6 w-32" />
      <Bone className="h-12" />
      <div className="grid gap-1.5">
        <Bone className="h-10" />
        <Bone className="h-10" />
        <Bone className="h-10" />
      </div>
    </div>
  );
}

export function MobileNavSkeleton() {
  return <div aria-hidden className="h-14 border-b lg:hidden" />;
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="mt-4 divide-y overflow-hidden rounded-xl border bg-card" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="grid flex-1 gap-2">
            <Bone className="h-4 w-1/2" />
            <Bone className="h-3 w-1/3" />
          </div>
          <Bone className="h-6 w-24" />
        </div>
      ))}
    </div>
  );
}

export function FormSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div className="grid max-w-xl gap-6" aria-busy="true" aria-label="Loading">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="grid gap-2">
          <Bone className="h-4 w-28" />
          <Bone className="h-10" />
        </div>
      ))}
      <Bone className="h-10 w-32" />
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-6xl" aria-busy="true" aria-label="Loading">
      <Bone className="h-4 w-28" />
      <Bone className="mt-3 h-10 w-64" />
      <Bone className="mt-8 h-28 rounded-xl" />
      <ListSkeleton rows={5} />
    </div>
  );
}
