/**
 * Accepts only same-site relative paths ("/team"), never "//evil.com" or
 * "https://evil.com", so callbackUrl can't be used as an open redirect.
 */
export function safeRedirectPath(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
