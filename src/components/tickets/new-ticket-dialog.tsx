"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { createTicketAction } from "@/actions/tickets";
import { Field } from "@/components/forms/field";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

export function NewTicketDialog({ customers }: { customers: { id: string; name: string; email: string }[] }) {
  const [state, action] = useActionState<FormState, FormData>(createTicketAction, {});
  const [customerId, setCustomerId] = useState(state.values?.customerId ?? "");
  const [priority, setPriority] = useState(state.values?.priority || "MEDIUM");

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="lg" className="h-10">
          <Plus aria-hidden />
          New ticket
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New ticket</DialogTitle>
          <DialogDescription>
            Log a request for a customer, for example one that came in by phone. Your message is sent to them.
          </DialogDescription>
        </DialogHeader>

        {customers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            There are no customers in this workspace yet.{" "}
            <Link href="/team" className="font-medium text-primary underline-offset-4 hover:underline">
              Invite one from the Team page
            </Link>
            .
          </p>
        ) : (
          <form action={action} className="grid gap-4" noValidate>
            <FormMessage message={state.message} />
            <div className="grid gap-1.5">
              <Label htmlFor="new-ticket-customer">Customer</Label>
              <input type="hidden" name="customerId" value={customerId} />
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger id="new-ticket-customer" className="h-10! w-full bg-card" aria-invalid={state.fieldErrors?.customerId ? true : undefined}>
                  <SelectValue placeholder="Choose a customer" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Field
              label="Subject"
              name="subject"
              required
              defaultValue={state.values?.subject}
              errors={state.fieldErrors?.subject}
            />
            <div className="grid gap-1.5">
              <Label htmlFor="new-ticket-body">Message to the customer</Label>
              <Textarea
                id="new-ticket-body"
                name="body"
                rows={5}
                required
                defaultValue={state.values?.body}
                aria-invalid={state.fieldErrors?.body ? true : undefined}
                className="bg-card"
              />
              {state.fieldErrors?.body && <p className="text-sm text-destructive">{state.fieldErrors.body[0]}</p>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-ticket-priority">Priority</Label>
              <input type="hidden" name="priority" value={priority} />
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger id="new-ticket-priority" className="h-10! w-40 bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="URGENT">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <SubmitButton size="lg" className="h-10 justify-self-start" pendingLabel="Creating…">
              Create ticket
            </SubmitButton>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
