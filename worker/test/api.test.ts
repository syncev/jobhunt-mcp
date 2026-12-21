import { describe, expect, it, vi } from "vitest";
import { API_REFUSED, createApiClient } from "../src/api";
import { fakeAppsScript, REDIRECT, TEST_KEY, TEST_URL } from "./helpers";

describe("Apps Script client", () => {
  it("POSTs text/plain JSON, then follows the 302 with a GET", async () => {
    const fake = fakeAppsScript(() => ({ ok: true, now: "x" }));
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: fake.fetch });
    const res = await api.call("health");
    expect(res).toEqual({ ok: true, data: { now: "x" } });
    expect(fake.calls.map((c) => [c.method, c.url])).toEqual([
      ["POST", TEST_URL],
      ["GET", REDIRECT],
    ]);
    expect(fake.calls[0]!.body).toEqual({ key: TEST_KEY, action: "health" });
    const init = (fake.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit;
    expect(init.headers).toEqual({ "Content-Type": "text/plain" });
    expect(init.redirect).toBe("manual");
  });

  it("params cannot override key or action", async () => {
    const fake = fakeAppsScript(() => ({ ok: true }));
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: fake.fetch });
    await api.call("health", { key: "evil", action: "purge_views" });
    expect(fake.calls[0]!.body).toMatchObject({ key: TEST_KEY, action: "health" });
  });

  it("refuses to follow a redirect to an unexpected host", async () => {
    const f = vi.fn(async () => new Response(null, { status: 302, headers: { Location: "https://evil.example/x" } }));
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: f as unknown as typeof fetch });
    expect(await api.call("health")).toEqual({ ok: false, error: "api_bad_response" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("maps ok:false without a code to a generic refusal", async () => {
    const fake = fakeAppsScript(() => ({ ok: false }));
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: fake.fetch });
    expect(await api.call("health")).toEqual({ ok: false, error: API_REFUSED });
  });

  it("passes short error codes through, hides anything else", async () => {
    let answer: unknown = { ok: false, error: "not_found" };
    const fake = fakeAppsScript(() => answer);
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: fake.fetch });
    expect(await api.call("get_offer")).toEqual({ ok: false, error: "not_found" });
    answer = { ok: false, error: "Error: at line 42 of Code.gs <stack>" };
    expect(await api.call("get_offer")).toEqual({ ok: false, error: API_REFUSED });
  });

  it("never retries an ok:false answer", async () => {
    const fake = fakeAppsScript(() => ({ ok: false, error: "busy" }));
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: fake.fetch });
    await api.call("add_offers", { offers: [] });
    expect(fake.calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("retries once on a network error, then gives up", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("network down");
    });
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: f as unknown as typeof fetch });
    expect(await api.call("health")).toEqual({ ok: false, error: "api_unreachable" });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("succeeds when the retry works", async () => {
    const fake = fakeAppsScript(() => ({ ok: true }));
    let first = true;
    const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (first) {
        first = false;
        throw new TypeError("reset");
      }
      return fake.fetch(input, init);
    });
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: f as unknown as typeof fetch });
    expect(await api.call("health")).toEqual({ ok: true, data: {} });
  });

  it("times out and reports unreachable", async () => {
    const f = vi.fn(
      (_i: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason))),
    );
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: f as unknown as typeof fetch, timeoutMs: 20 });
    expect(await api.call("health")).toEqual({ ok: false, error: "api_unreachable" });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("reports non-JSON and HTTP errors as bad responses without retrying", async () => {
    const f = vi.fn(async () => new Response("<html>oops</html>", { status: 200 }));
    const api = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: f as unknown as typeof fetch });
    expect(await api.call("health")).toEqual({ ok: false, error: "api_bad_response" });
    const g = vi.fn(async () => new Response("err", { status: 500 }));
    const api2 = createApiClient({ url: TEST_URL, key: TEST_KEY, fetch: g as unknown as typeof fetch });
    expect(await api2.call("health")).toEqual({ ok: false, error: "api_bad_response" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(g).toHaveBeenCalledTimes(1);
  });
});
