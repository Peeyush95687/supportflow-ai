/**
 * Tiny HTTP client for integration tests: keeps cookies per "browser" and
 * signs in through Auth.js's real credentials endpoint (CSRF included).
 */
export const BASE_URL = process.env.TEST_BASE_URL ?? "";
export const DEMO_PASSWORD = "Demo@12345";

export class TestClient {
  private cookies = new Map<string, string>();

  setCookie(name: string, value: string) {
    this.cookies.set(name, value);
  }

  private cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private store(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (value === "" || /max-age=0/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async request(path: string, init: RequestInit & { json?: unknown } = {}) {
    const headers = new Headers(init.headers);
    headers.set("cookie", this.cookieHeader());
    let body = init.body;
    if (init.json !== undefined) {
      headers.set("content-type", "application/json");
      body = JSON.stringify(init.json);
    }
    const res = await fetch(`${BASE_URL}${path}`, { ...init, headers, body, redirect: "manual" });
    this.store(res);
    return res;
  }

  async json<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}) {
    const res = await this.request(path, init);
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
  }

  async signIn(email: string, password = DEMO_PASSWORD) {
    const { body } = await this.json<{ csrfToken: string }>("/api/auth/csrf");
    const res = await this.request("/api/auth/callback/credentials", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email, password, csrfToken: body.csrfToken, callbackUrl: "/" }),
    });
    const location = res.headers.get("location") ?? "";
    if (location.includes("error")) throw new Error(`Sign-in failed for ${email}: ${location}`);
    return this;
  }
}

export const signedIn = (email: string) => new TestClient().signIn(email);
