import { describe, expect, it } from "vitest";
import type { ApiResult } from "../src/api";
import { createApiClient } from "../src/api";
import type { Api } from "../src/tools";
import { runTool } from "../src/tools";
import { parse } from "./helpers";

const LINK = "https://getonbrd.com/jobs/support-engineer-1";

function fakeApi(answer: ApiResult | ((action: string, params: Record<string, unknown>) => ApiResult)) {
  const calls: { action: string; params: Record<string, unknown> }[] = [];
  const api: Api = {
    async call(action, params = {}) {
      calls.push({ action, params });
      return typeof answer === "function" ? answer(action, params) : answer;
    },
  };
  return { api, calls };
}

const offer = (over: Record<string, unknown> = {}) => ({
  link: LINK,
  title: "Support Engineer",
  company: "Acme",
  source: "Get on Board",
  fit: 4,
  ...over,
});

const unreachable: Api = createApiClient({
  url: "https://script.google.com/x",
  key: "k",
  fetch: (async () => {
    throw new TypeError("down");
  }) as unknown as typeof fetch,
});

async function call(name: string, args: unknown, api: Api) {
  const res = await runTool(name, args, api);
  return { res, body: parse(res) };
}

describe("health", () => {
  it("returns the API data", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { now: "t", counts: { offers: 1 } } });
    const { res, body } = await call("health", {}, api);
    expect(res.isError).toBeUndefined();
    expect(body).toEqual({ ok: true, now: "t", counts: { offers: 1 } });
    expect(calls).toEqual([{ action: "health", params: {} }]);
  });
  it("reports API refusal and network failure as errors", async () => {
    const refused = await call("health", {}, fakeApi({ ok: false, error: "API refused the request" }).api);
    expect(refused.res.isError).toBe(true);
    expect(refused.body).toEqual({ ok: false, error: "API refused the request" });
    const down = await call("health", {}, unreachable);
    expect(down.body).toEqual({ ok: false, error: "api_unreachable" });
  });
});

describe("list_new_offers", () => {
  it("defaults to status Nueva and limit 20, mapped to list_offers", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { total: 0, offers: [] } });
    const { body } = await call("list_new_offers", {}, api);
    expect(body).toEqual({ ok: true, total: 0, offers: [] });
    expect(calls).toEqual([{ action: "list_offers", params: { status: "Nueva", limit: 20 } }]);
  });
  it("accepts another status and limit", async () => {
    const { api, calls } = fakeApi({ ok: true, data: {} });
    await call("list_new_offers", { status: "Postular", limit: 50 }, api);
    expect(calls[0]!.params).toEqual({ status: "Postular", limit: 50 });
  });
  it.each([
    [{ status: "Whatever" }, "status"],
    [{ limit: 0 }, "limit"],
    [{ limit: 51 }, "limit"],
    [{ limit: 2.5 }, "limit"],
    [{ limit: "10" }, "limit"],
  ])("rejects %j", async (args, field) => {
    const { api, calls } = fakeApi({ ok: true, data: {} });
    const { res, body } = await call("list_new_offers", args, api);
    expect(res.isError).toBe(true);
    expect(body).toEqual({ ok: false, error: "invalid_input", field });
    expect(calls).toHaveLength(0);
  });
  it("network failure", async () => {
    expect((await call("list_new_offers", {}, unreachable)).body.error).toBe("api_unreachable");
  });
});

describe("get_offer", () => {
  it("passes the link", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { offer: { title: "x" } } });
    const { body } = await call("get_offer", { link: LINK }, api);
    expect(body).toEqual({ ok: true, offer: { title: "x" } });
    expect(calls[0]).toEqual({ action: "get_offer", params: { link: LINK } });
  });
  it.each([
    "http://getonbrd.com/jobs/1",
    "https://evil.example/jobs/1",
    "https://getonbrd.com.evil.example/x",
    "https://user:pass@getonbrd.com/x",
    "https://getonbrd.com:8443/x",
    "javascript:alert(1)",
    "not a url",
    "https://getonbrd.com/" + "a".repeat(500),
  ])("rejects link %s", async (link) => {
    const { api, calls } = fakeApi({ ok: true, data: {} });
    const { body } = await call("get_offer", { link }, api);
    expect(body).toEqual({ ok: false, error: "invalid_input", field: "link" });
    expect(calls).toHaveLength(0);
  });
  it("accepts subdomains of allowed domains", async () => {
    const { api } = fakeApi({ ok: true, data: {} });
    expect((await call("get_offer", { link: "https://ar.linkedin.com/jobs/view/1" }, api)).body.ok).toBe(true);
  });
  it("API not_found and network failure", async () => {
    expect((await call("get_offer", { link: LINK }, fakeApi({ ok: false, error: "not_found" }).api)).body).toEqual({
      ok: false,
      error: "not_found",
    });
    expect((await call("get_offer", { link: LINK }, unreachable)).body.error).toBe("api_unreachable");
  });
});

describe("set_status", () => {
  it("sends status, date and cover letter flag", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { changed: true } });
    const args = { link: LINK, status: "Enviada", appliedAt: "19/12/2026", coverLetterSent: "Sí" };
    const { body } = await call("set_status", args, api);
    expect(body).toEqual({ ok: true, changed: true });
    expect(calls[0]).toEqual({ action: "set_status", params: args });
  });
  it.each([
    [{ link: LINK, status: "Nueva" }, "status"],
    [{ link: LINK, status: "Entrevista" }, "status"],
    [{ link: LINK }, "status"],
    [{ status: "Postular" }, "link"],
    [{ link: LINK, status: "Enviada", appliedAt: "2026-12-19" }, "appliedAt"],
    [{ link: LINK, status: "Enviada", appliedAt: "31/02/2026" }, "appliedAt"],
    [{ link: LINK, status: "Enviada", coverLetterSent: "yes" }, "coverLetterSent"],
  ])("rejects %j", async (args, field) => {
    const { api, calls } = fakeApi({ ok: true, data: {} });
    const { body } = await call("set_status", args, api);
    expect(body).toEqual({ ok: false, error: "invalid_input", field });
    expect(calls).toHaveLength(0);
  });
  it("API transition_not_allowed and network failure", async () => {
    const r = await call("set_status", { link: LINK, status: "Descartada" }, fakeApi({ ok: false, error: "transition_not_allowed" }).api);
    expect(r.body).toEqual({ ok: false, error: "transition_not_allowed" });
    expect((await call("set_status", { link: LINK, status: "Postular" }, unreachable)).body.error).toBe("api_unreachable");
  });
});

describe("add_offers", () => {
  it("sends valid offers and merges skipped lists", async () => {
    const { api, calls } = fakeApi({
      ok: true,
      data: { added: 1, skipped: [{ link: "https://remoteok.com/remote-jobs/2", reason: "duplicate" }] },
    });
    const { body } = await call(
      "add_offers",
      {
        offers: [
          offer(),
          offer({ link: "https://remoteok.com/remote-jobs/2", source: "RemoteOK" }),
          offer({ link: "https://evil.example/x" }),
          offer({ link: "https://himalayas.app/jobs/3", title: "" }),
          offer({ link: "https://himalayas.app/jobs/4", source: "Indeed" }),
          offer({ link: "https://himalayas.app/jobs/5", fit: 9 }),
          offer({ link: "https://himalayas.app/jobs/6", summary: "x".repeat(2001) }),
          offer({ link: "https://himalayas.app/jobs/7", publishedAt: "2026/12/01" }),
          "not an object",
        ],
      },
      api,
    );
    expect(calls).toHaveLength(1);
    expect((calls[0]!.params.offers as unknown[]).length).toBe(2);
    expect(body).toEqual({
      ok: true,
      added: 1,
      skipped: [
        { link: "https://evil.example/x", reason: "invalid_link" },
        { link: "https://himalayas.app/jobs/3", reason: "missing_title_or_company" },
        { link: "https://himalayas.app/jobs/4", reason: "invalid_source" },
        { link: "https://himalayas.app/jobs/5", reason: "invalid_fit" },
        { link: "https://himalayas.app/jobs/6", reason: "too_long_summary" },
        { link: "https://himalayas.app/jobs/7", reason: "invalid_publishedAt" },
        { link: "", reason: "invalid_item" },
        { link: "https://remoteok.com/remote-jobs/2", reason: "duplicate" },
      ],
    });
  });
  it("passes formula-like text through unchanged (the API neutralizes it)", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { added: 1, skipped: [] } });
    await call("add_offers", { offers: [offer({ title: "=1+1", company: "@acme", summary: "+cmd|' /C calc'!A0" })] }, api);
    const sent = (calls[0]!.params.offers as Record<string, unknown>[])[0]!;
    expect(sent.title).toBe("=1+1");
    expect(sent.company).toBe("@acme");
    expect(sent.summary).toBe("+cmd|' /C calc'!A0");
  });
  it("does not call the API when every item is invalid", async () => {
    const { api, calls } = fakeApi({ ok: true, data: {} });
    const { body } = await call("add_offers", { offers: [offer({ link: "http://x" })] }, api);
    expect(calls).toHaveLength(0);
    expect(body).toEqual({ ok: true, added: 0, skipped: [{ link: "http://x", reason: "invalid_link" }] });
  });
  it.each([[{ offers: [] }], [{ offers: Array(41).fill(offer()) }], [{}], [{ offers: "x" }]])(
    "rejects batch %#",
    async (args) => {
      const { api, calls } = fakeApi({ ok: true, data: {} });
      expect((await call("add_offers", args, api)).body).toEqual({ ok: false, error: "invalid_input", field: "offers" });
      expect(calls).toHaveLength(0);
    },
  );
  it("API refusal and network failure", async () => {
    expect((await call("add_offers", { offers: [offer()] }, fakeApi({ ok: false, error: "busy" }).api)).body).toEqual({
      ok: false,
      error: "busy",
    });
    expect((await call("add_offers", { offers: [offer()] }, unreachable)).body.error).toBe("api_unreachable");
  });
});

describe("add_views", () => {
  const view = (over: Record<string, unknown> = {}) => ({
    link: LINK,
    title: "Dev",
    company: "Acme",
    source: "Get on Board",
    reason: "Requires on-site",
    ...over,
  });
  it("sends valid views and merges skipped lists", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { added: 1, skipped: [{ link: LINK, reason: "duplicate" }] } });
    const { body } = await call("add_views", { views: [view(), view({ link: "ftp://x" }), view({ reason: "r".repeat(301) })] }, api);
    expect((calls[0]!.params.views as unknown[]).length).toBe(1);
    expect(body).toEqual({
      ok: true,
      added: 1,
      skipped: [
        { link: "ftp://x", reason: "invalid_link" },
        { link: LINK, reason: "too_long_reason" },
        { link: LINK, reason: "duplicate" },
      ],
    });
  });
  it.each([[{ views: [] }], [{ views: Array(201).fill({}) }]])("rejects batch %#", async (args) => {
    const { api } = fakeApi({ ok: true, data: {} });
    expect((await call("add_views", args, api)).body).toEqual({ ok: false, error: "invalid_input", field: "views" });
  });
  it("API refusal and network failure", async () => {
    expect((await call("add_views", { views: [view()] }, fakeApi({ ok: false, error: "busy" }).api)).body.error).toBe("busy");
    expect((await call("add_views", { views: [view()] }, unreachable)).body.error).toBe("api_unreachable");
  });
});

describe("purge_views", () => {
  it("defaults to 30 days", async () => {
    const { api, calls } = fakeApi({ ok: true, data: { deleted: 2, filledDates: 1 } });
    const { body } = await call("purge_views", {}, api);
    expect(body).toEqual({ ok: true, deleted: 2, filledDates: 1 });
    expect(calls[0]).toEqual({ action: "purge_views", params: { olderThanDays: 30 } });
  });
  it.each([[{ olderThanDays: 6 }], [{ olderThanDays: 3651 }], [{ olderThanDays: 10.5 }], [{ olderThanDays: "30" }]])(
    "rejects %j",
    async (args) => {
      const { api, calls } = fakeApi({ ok: true, data: {} });
      expect((await call("purge_views", args, api)).body).toEqual({ ok: false, error: "invalid_input", field: "olderThanDays" });
      expect(calls).toHaveLength(0);
    },
  );
  it("API refusal and network failure", async () => {
    expect((await call("purge_views", {}, fakeApi({ ok: false, error: "busy" }).api)).body.error).toBe("busy");
    expect((await call("purge_views", {}, unreachable)).body.error).toBe("api_unreachable");
  });
});

it("unknown tool", async () => {
  const { body } = await call("drop_table", {}, fakeApi({ ok: true, data: {} }).api);
  expect(body).toEqual({ ok: false, error: "unknown_tool" });
});
