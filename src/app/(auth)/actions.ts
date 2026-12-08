"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth";
import { toFormState, type FormState } from "@/lib/form-state";
import { getRequestMeta } from "@/lib/request-meta";
import { safeRedirectPath } from "@/lib/redirect";
import { loginSchema, signupSchema } from "@/lib/validation/auth";
import { registerUser } from "@/services/user.service";

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return toFormState(parsed.error, values);

  try {
    // On success signIn throws Next's redirect, which must propagate.
    await signIn("credentials", {
      ...parsed.data,
      redirectTo: safeRedirectPath(formData.get("callbackUrl")),
    });
    return {};
  } catch (error) {
    if (error instanceof AuthError) {
      const rateLimited = "code" in error && error.code === "rate_limited";
      return {
        message: rateLimited
          ? "Too many sign-in attempts. Wait 15 minutes and try again."
          : "That email and password don't match an account.",
        values,
      };
    }
    throw error;
  }
}

export async function signupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  const parsed = signupSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return toFormState(parsed.error, values);

  try {
    const { ipAddress } = await getRequestMeta();
    await registerUser(parsed.data, ipAddress);
  } catch (error) {
    return toFormState(error, values);
  }

  await signIn("credentials", {
    email: parsed.data.email,
    password: parsed.data.password,
    redirectTo: safeRedirectPath(formData.get("callbackUrl"), "/onboarding"),
  });
  return {};
}
