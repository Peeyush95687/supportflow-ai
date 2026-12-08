import { z } from "zod";
import { AppError } from "@/lib/errors";

/** The shape every server action returns to its form. */
export type FormState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
};

/** Turns a thrown error into a form message. Unknown errors are logged, not shown. */
export function toFormState(error: unknown, values?: Record<string, string>): FormState {
  if (error instanceof z.ZodError) {
    return { message: "Check the highlighted fields.", fieldErrors: z.flattenError(error).fieldErrors, values };
  }
  if (error instanceof AppError) return { message: error.message, values };
  console.error("[action] unhandled error", error);
  return { message: "Something went wrong. Try again.", values };
}
