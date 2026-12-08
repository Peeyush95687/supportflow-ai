"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { FileUp, LoaderCircle, Upload } from "lucide-react";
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
import { apiFetch } from "@/lib/api/client";
import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_BYTES, formatBytes } from "@/lib/knowledge/file-types";
import { cn } from "@/lib/utils";

export function UploadDialog() {
  const router = useRouter();
  const ids = { file: useId(), title: useId(), error: useId() };
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function choose(next: File | null | undefined) {
    setError(null);
    if (!next) return;
    if (next.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setError(`That file is ${formatBytes(next.size)}. Files can be up to ${formatBytes(MAX_UPLOAD_BYTES)}.`);
      return;
    }
    setFile(next);
  }

  function reset(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setFile(null);
      setTitle("");
      setError(null);
      setPending(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) {
      setError("Choose a file to upload.");
      return;
    }
    setPending(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    if (title.trim()) form.set("title", title.trim());
    const result = await apiFetch("/api/knowledge/documents", { method: "POST", body: form });
    if (!result.ok) {
      setPending(false);
      setError(result.message);
      return;
    }
    reset(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button size="lg" className="h-10">
          <Upload aria-hidden />
          Upload
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload a document</DialogTitle>
          <DialogDescription>
            Help articles, policies, product docs. PDF, Markdown or plain text, up to {formatBytes(MAX_UPLOAD_BYTES)}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="grid gap-4" noValidate>
          <label
            htmlFor={ids.file}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files[0]);
            }}
            className={cn(
              "grid cursor-pointer place-items-center gap-2 rounded-xl border border-dashed bg-muted/40 px-6 py-8 text-center transition-colors has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
              dragging && "border-primary bg-accent",
            )}
          >
            <FileUp className="size-6 text-muted-foreground" aria-hidden />
            {file ? (
              <span>
                <span className="block font-medium break-all">{file.name}</span>
                <span className="text-sm text-muted-foreground">{formatBytes(file.size)}. Click to choose another.</span>
              </span>
            ) : (
              <span>
                <span className="block font-medium">Drop a file here or click to choose</span>
                <span className="text-sm text-muted-foreground">.pdf, .md or .txt</span>
              </span>
            )}
            <input
              ref={inputRef}
              id={ids.file}
              type="file"
              accept={ACCEPT_ATTRIBUTE}
              className="sr-only"
              aria-describedby={error ? ids.error : undefined}
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.title}>
              Title <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id={ids.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Defaults to the file name"
              maxLength={160}
              className="h-10 bg-card"
            />
          </div>

          {error && (
            <p id={ids.error} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="submit" size="lg" className="h-10" disabled={pending}>
              {pending && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />}
              {pending ? "Reading the file…" : "Upload"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
