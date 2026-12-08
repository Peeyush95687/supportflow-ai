"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { LoaderCircle, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";

type Errors = { title?: string[]; body?: string[] };

export function ArticleDialog() {
  const router = useRouter();
  const ids = { title: useId(), body: useId(), titleError: useId(), bodyHint: useId() };
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);
    setErrors({});
    const result = await apiFetch("/api/knowledge/articles", {
      method: "POST",
      json: { title: data.get("title"), body: data.get("body") },
    });
    setPending(false);
    if (!result.ok) {
      setErrors((result.fieldErrors as Errors) ?? {});
      if (!result.fieldErrors) setMessage(result.message);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setErrors({});
          setMessage(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="lg" variant="outline" className="h-10 bg-card">
          <PenLine aria-hidden />
          Write article
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Write an article</DialogTitle>
          <DialogDescription>
            Quick answers that don&apos;t live in a document yet: a policy, a workaround, an FAQ.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor={ids.title}>Title</Label>
            <Input
              id={ids.title}
              name="title"
              required
              maxLength={160}
              placeholder="For example: Refund policy"
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? ids.titleError : undefined}
              className="h-10 bg-card"
            />
            {errors.title && (
              <p id={ids.titleError} className="text-sm text-destructive">
                {errors.title[0]}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={ids.body}>Article</Label>
            <Textarea
              id={ids.body}
              name="body"
              required
              rows={12}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby={ids.bodyHint}
              className="max-h-[50vh] bg-card"
            />
            <p id={ids.bodyHint} className={errors.body ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
              {errors.body?.[0] ?? "Markdown works. Use ## headings to split topics; each becomes a citable section."}
            </p>
          </div>
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" size="lg" className="h-10" disabled={pending}>
              {pending && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />}
              Add to knowledge base
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
