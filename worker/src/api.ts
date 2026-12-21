import { REDIRECT_HOSTS } from "./config";

/** Result of one Apps Script API call, already reduced to something safe to show. */
export type ApiResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string };

export interface ApiOptions {
  url: string;
  key: string;
  fetch?: typeof fetch;
  /** Per attempt, covering the POST and the redirect GET. */
  timeoutMs?: number;
}

export const API_REFUSED = "API refused the request";

class NetworkError extends Error {}

/**
 * Client for the Apps Script web app.
 *
 * Apps Script answers a POST with a 302 to script.googleusercontent.com, and the result is
 * served by a GET to that location (what `curl -L -d` does). The redirect is followed by hand so
 * that only the expected host is contacted. Each call therefore uses 2 subrequests per attempt.
 *
 * Retries once on network errors and timeouts only. An answer with ok:false is never retried.
 */
export function createApiClient(opts: ApiOptions) {
  const doFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 25_000;

  async function attempt(body: string): Promise<unknown> {
    const signal = AbortSignal.timeout(timeoutMs);
    let res: Response;
    try {
      res = await doFetch(opts.url, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body,
        redirect: "manual",
        signal,
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("Location");
        if (!location || !isAllowedRedirect(location)) throw new BadResponse();
        res = await doFetch(location, { method: "GET", redirect: "manual", signal });
      }
    } catch (err) {
      if (err instanceof BadResponse) throw err;
      throw new NetworkError();
    }
    if (!res.ok) throw new BadResponse();
    try {
      return await res.json();
    } catch {
      throw new BadResponse();
    }
  }

  return {
    async call(action: string, params: Record<string, unknown> = {}): Promise<ApiResult> {
      const body = JSON.stringify({ ...params, key: opts.key, action });
      let raw: unknown;
      try {
        try {
          raw = await attempt(body);
        } catch (err) {
          if (!(err instanceof NetworkError)) throw err;
          raw = await attempt(body);
        }
      } catch (err) {
        return { ok: false, error: err instanceof NetworkError ? "api_unreachable" : "api_bad_response" };
      }
      return toResult(raw);
    },
  };
}

class BadResponse extends Error {}

function isAllowedRedirect(location: string): boolean {
  try {
    const url = new URL(location);
    return url.protocol === "https:" && (REDIRECT_HOSTS as readonly string[]).includes(url.hostname);
  } catch {
    return false;
  }
}

function toResult(raw: unknown): ApiResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "api_bad_response" };
  const obj = raw as Record<string, unknown>;
  if (obj.ok === true) {
    const { ok: _ok, ...data } = obj;
    return { ok: true, data };
  }
  const code = typeof obj.error === "string" && /^[a-z_]{1,40}$/.test(obj.error) ? obj.error : null;
  return { ok: false, error: code ?? API_REFUSED };
}
