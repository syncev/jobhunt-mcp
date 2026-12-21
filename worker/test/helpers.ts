import { vi } from "vitest";

export const TEST_URL = "https://script.google.com/macros/s/TEST_DEPLOYMENT/exec";
export const TEST_KEY = "test-api-key-should-never-leak";
export const REDIRECT = "https://script.googleusercontent.com/macros/echo?user_content_key=abc";

export type Handler = (body: Record<string, unknown>) => unknown;

/** Fake Apps Script: POST -> 302 -> GET returns the JSON produced by `handler`. */
export function fakeAppsScript(handler: Handler) {
  const calls: { url: string; method: string; body?: Record<string, unknown> }[] = [];
  let pending: unknown;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (method === "POST") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push({ url, method, body });
      pending = handler(body);
      return new Response(null, { status: 302, headers: { Location: REDIRECT } });
    }
    calls.push({ url, method });
    return new Response(JSON.stringify(pending), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { fetch: fetchMock as unknown as typeof fetch, calls };
}

export function parse(result: { content: { text: string }[] }): Record<string, unknown> {
  return JSON.parse(result.content[0]!.text) as Record<string, unknown>;
}
