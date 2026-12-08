import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { TranscriptPanel } from "@/components/auth/transcript-panel";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <main className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <Link href="/" className="w-fit rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <Logo />
          <span className="sr-only">SupportFlow home</span>
        </Link>
        <div className="flex flex-1 items-center py-12">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
      <aside className="hidden lg:block" aria-label="What SupportFlow does">
        <TranscriptPanel />
      </aside>
    </div>
  );
}
