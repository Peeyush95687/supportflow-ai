import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { Bone } from "@/components/layout/skeletons";
import { requireTenantPage } from "@/lib/tenant/context";
import { assistantAvailable } from "@/services/ai.service";
import { CustomerNewTicketForm } from "@/components/tickets/customer-new-ticket-form";

export const metadata: Metadata = { title: "New conversation" };

/** Static shell; the form's server action does all checks. */
export default function NewConversationPage() {
  return (
    <>
      <Link
        href="/support"
        className="inline-flex h-9 items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Your conversations
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">New conversation</h1>
      <Suspense fallback={<Bone className="mt-3 mb-8 h-5 w-64" />}>
        <WhatHappensNext />
      </Suspense>
      <CustomerNewTicketForm />
    </>
  );
}

/** Sets expectations honestly: instant answers only when the assistant is actually on. */
async function WhatHappensNext() {
  const ctx = await requireTenantPage({ permission: "ticket:read_own" });
  const ai = await assistantAvailable(ctx.organizationId);
  return (
    <p className="mt-2 mb-8 max-w-prose text-muted-foreground">
      {ai
        ? "Our assistant replies in a few seconds when our help articles cover your question. If they don't, a person from our team picks it up."
        : "Someone from our team will reply here, usually within a few hours."}
    </p>
  );
}
