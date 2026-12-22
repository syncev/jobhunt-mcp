import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { fakeAppsScript, REDIRECT, TEST_KEY, TEST_URL } from "./helpers";

const TOKEN = "mcp-token-for-tests-0123456789abcdef";
const env = { MCP_TOKEN: TOKEN, API_URL: TEST_URL, API_KEY: TEST_KEY };
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const SECRETS = [TEST_KEY, TEST_URL, TOKEN, "TEST_DEPLOYMENT", REDIRECT];

let logs: string[] = [];

beforeEach(() => {
  logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function rpc(method: string, params: unknown, token: string | null = TOKEN, id = 1): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-06-18",
  };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  return new Request("https://worker.test/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
}

async function rpcResult(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  const line = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(line ? line.slice(6) : text) as Record<string, unknown>;
}

describe("auth", () => {
  it.each([
    ["no header", null],
    ["wrong token", "wrong"],
    ["token prefix", TOKEN.slice(0, -1)],
    ["empty", ""],
  ])("rejects %s with 401", async (_name, token) => {
    const fake = fakeAppsScript(() => ({ ok: true }));
    vi.stubGlobal("fetch", fake.fetch);
    const res = await worker.fetch(rpc("tools/list", {}, token), env, ctx);
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toMatch(/^Bearer/);
    expect(fake.calls).toHaveLength(0);
  });
  it("rejects everything when MCP_TOKEN is not set", async () => {
    const res = await worker.fetch(rpc("tools/list", {}, ""), { ...env, MCP_TOKEN: "" }, ctx);
    expect(res.status).toBe(401);
  });
  it("404 outside /mcp", async () => {
    const res = await worker.fetch(new Request("https://worker.test/"), env, ctx);
    expect(res.status).toBe(404);
  });
});

describe("MCP over HTTP", () => {
  it("lists the seven tools", async () => {
    const res = await worker.fetch(rpc("tools/list", {}), env, ctx);
    expect(res.status).toBe(200);
    const body = await rpcResult(res);
    const names = ((body.result as { tools: { name: string }[] }).tools ?? []).map((t) => t.name).sort();
    expect(names).toEqual(["add_offers", "add_views", "get_offer", "health", "list_new_offers", "purge_views", "set_status"]);
  });

  it("calls health through the Apps Script redirect", async () => {
    const fake = fakeAppsScript((b) => ({ ok: true, now: "2026-12-21T00:00:00Z", action: b.action }));
    vi.stubGlobal("fetch", fake.fetch);
    const res = await worker.fetch(rpc("tools/call", { name: "health", arguments: {} }), env, ctx);
    const body = await rpcResult(res);
    const result = body.result as { content: { text: string }[]; isError?: boolean };
    expect(JSON.parse(result.content[0]!.text)).toEqual({ ok: true, now: "2026-12-21T00:00:00Z", action: "health" });
    expect(fake.calls.map((c) => c.method)).toEqual(["POST", "GET"]);
  });

  it("never leaks secrets in tool output or logs, whatever the API answers", async () => {
    const answers: unknown[] = [
      { ok: true, counts: {} },
      { ok: false },
      { ok: false, error: `boom ${TEST_KEY} ${TEST_URL}` },
      "not json at all",
    ];
    const calls: [string, unknown][] = [
      ["health", {}],
      ["list_new_offers", {}],
      ["get_offer", { link: "https://getonbrd.com/jobs/1" }],
      ["set_status", { link: "https://getonbrd.com/jobs/1", status: "Postular" }],
      ["add_offers", { offers: [{ link: "https://getonbrd.com/jobs/1", title: "t", company: "c", source: "Get on Board" }] }],
      ["add_views", { views: [{ link: "https://getonbrd.com/jobs/1" }] }],
      ["purge_views", {}],
      ["get_offer", { link: "nope" }],
    ];
    const outputs: string[] = [];
    for (const answer of [...answers, "network"]) {
      const fake = fakeAppsScript(() => answer);
      const f =
        answer === "network"
          ? async () => {
              throw new TypeError(`connect failed to ${TEST_URL}`);
            }
          : answer === "not json at all"
            ? async (i: RequestInfo | URL, init?: RequestInit) =>
                init?.method === "POST"
                  ? new Response(null, { status: 302, headers: { Location: REDIRECT } })
                  : new Response(`<html>${TEST_KEY}</html>`)
            : fake.fetch;
      vi.stubGlobal("fetch", f);
      for (const [name, args] of calls) {
        const res = await worker.fetch(rpc("tools/call", { name, arguments: args }), env, ctx);
        outputs.push(await res.text());
      }
    }
    const all = [...outputs, ...logs].join("\n");
    for (const secret of SECRETS) expect(all).not.toContain(secret);
    expect(outputs.length).toBe(calls.length * 5);
  });
});
