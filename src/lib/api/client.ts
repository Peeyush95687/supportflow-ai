/**
 * Browser-side helper for the JSON API: always resolves, never throws, and
 * turns the API's error shape into a message that's safe to show.
 */
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; fieldErrors?: Record<string, string[] | undefined> };

export async function apiFetch<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<ApiResult<T>> {
  const headers = new Headers(init.headers);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, body });
  } catch {
    return { ok: false, status: 0, message: "You appear to be offline. Check your connection and try again." };
  }
  const payload = (await res.json().catch(() => null)) as
    | { data?: T; error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } } }
    | null;
  if (res.ok) return { ok: true, data: payload?.data as T };
  return {
    ok: false,
    status: res.status,
    message: payload?.error?.message ?? "Something went wrong. Try again.",
    fieldErrors: payload?.error?.details?.fieldErrors,
  };
}
