import { z } from "zod";

// Normalise first, then validate: " Priya@Acme.test " is accepted as
// "priya@acme.test" rather than rejected for its whitespace.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address."));

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters.") // bcrypt ignores bytes past 72
  .regex(/[a-zA-Z]/, "Include at least one letter.")
  .regex(/[0-9]/, "Include at least one number.");

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  // Not the full password policy: old accounts must still be able to sign in.
  password: z.string().min(1, "Enter your password.").max(72),
});

export type SignupInput = z.infer<typeof signupSchema>;
