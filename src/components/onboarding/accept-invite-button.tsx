"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { acceptInviteAction } from "@/actions/workspace";
import { FormMessage } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";

export function AcceptInviteButton({ token, organizationName }: { token: string; organizationName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  return (
    <div className="grid gap-4">
      <FormMessage message={error} />
      <Button
        size="lg"
        className="h-10"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await acceptInviteAction(token);
            if (result?.message) setError(result.message);
          })
        }
      >
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        Join {organizationName}
      </Button>
    </div>
  );
}
