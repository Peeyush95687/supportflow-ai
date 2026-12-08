/**
 * Minimal Gemini REST client shared by embeddings and answers: one POST with
 * a timeout, retries with backoff on network errors, 429 and 5xx, and error
 * messages that are safe to show an admin (no key, no raw response).
 *
 * Plain fetch rather than an SDK: two endpoints don't justify a dependency,
 * and it keeps the request shape visible in one place.
 */

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

/** An AI failure whose message is safe to show (no keys, no raw responses). */
export class AiProviderError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
    this.name = "AiProviderError";
  }
}

export type GeminiResult = { ok: true; data: unknown } | { ok: false; status: number; detail: string };

export async function postGemini(
  path: string,
  apiKey: string,
  body: unknown,
  { timeoutMs = 30_000, retries = 3 } = {},
): Promise<GeminiResult> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${GEMINI_BASE_URL}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      if (attempt < retries) {
        await sleep(backoff(attempt));
        continue;
      }
      throw new AiProviderError("Couldn't reach the Gemini API. Check the server's network and retry.", true);
    }

    if (res.ok) return { ok: true, data: await res.json() };
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 30) * 1000 : backoff(attempt));
      continue;
    }
    return { ok: false, status: res.status, detail: await res.text().catch(() => "") };
  }
}

/** Maps a final HTTP failure to a readable error. `setting` names the env var to check for model problems. */
export function geminiError(status: number, setting: string): AiProviderError {
  if (status === 400) return new AiProviderError(`Gemini rejected the request (400). Check ${setting}.`);
  if (status === 401 || status === 403) return new AiProviderError("Gemini rejected the API key. Check GEMINI_API_KEY.");
  if (status === 404) return new AiProviderError(`That Gemini model wasn't found. Check ${setting} (run npm run ai:check).`);
  if (status === 429) return new AiProviderError("Gemini's rate limit was reached. Wait a minute and retry.", true);
  return new AiProviderError(`Gemini is unavailable right now (${status}). Retry in a few minutes.`, true);
}

const backoff = (attempt: number) => 1000 * 2 ** attempt + Math.floor(Math.random() * 250);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
