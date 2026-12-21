# Phase 4 brief: MCP server (real)

Read CLAUDE.md first. This brief is the work order for Claude Code. Work in `worker/` only, unless a step below says otherwise.

## Goal

A Cloudflare Worker (Free plan) that exposes the Apps Script API as MCP tools, protected so that only the owner's Claude account can call it, including from an unattended scheduled task.

Exit criterion (from docs/roadmap.md): tools pass tests in CI; the deployed Worker calls the Apps Script API; a claude.ai scheduled task calls `health` through the connector and gets `ok: true`.

## Facts verified on 2026-12-20 (re-check before coding; APIs move fast)

- Claude custom connectors on individual plans support two auth types: OAuth 2.0 (Dynamic Client Registration or Client ID Metadata Document) and no auth. Static header credentials are a beta for a limited set of organizations, so do not rely on them. The `client_credentials` grant is not supported. Source: https://claude.com/docs/connectors/building/authentication
- Claude refreshes OAuth tokens reactively on a `401` and proactively before expiry, and requests `offline_access` when the authorization server lists it. This is what lets a scheduled task keep working without the owner present. Refresh errors must use `invalid_grant`.
- Claude needs a `401` with `WWW-Authenticate: Bearer resource_metadata="..."` to start sign-in. Redirect URI for claude.ai: `https://claude.ai/api/mcp/auth_callback`. Anthropic's egress range: `160.79.104.0/21`.
- Cloudflare: build the server with `createMcpHandler` (`agents/mcp/server`) and `McpServer` from the MCP SDK. Auth with `@cloudflare/workers-oauth-provider` (authorization server needs a KV namespace bound as `OAUTH_KV`). The `/authorize` route is ours: we can implement our own simple sign-in. Sources: https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/ and https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/
- Workers KV Free plan: 100,000 reads/day, 1,000 writes to different keys/day, 1 GB storage. Source: https://developers.cloudflare.com/kv/platform/limits/
- Workers Free plan limits are in CLAUDE.md (10 ms CPU, 100,000 requests/day, 50 subrequests).

If any of these no longer holds, stop and tell the owner before changing the design.

## Decision log

- 2026-12-21: re-checked the facts above. Changes found: static header credentials are now available for custom connectors on individual plans (claude.ai shows the "API key" sign-in method, sent as `Authorization: Bearer`); Cloudflare's guide now uses `@modelcontextprotocol/server` (SDK v2) and recommends a split authorization server / resource server for OAuth; workers-oauth-provider refresh tokens last 30 days from sign-in unless `refreshTokenIdleTTL` is set. Each step of the Apps Script redirect counts as a subrequest (2 per call).
- 2026-12-21: the owner chose a static bearer token instead of OAuth. A spike Worker with a token was called successfully from a claude.ai chat. The owner chose not to wait for the scheduled-task check before continuing. Step 4b below is replaced by: set `MCP_TOKEN`, deploy, add the connector with sign-in method "API key". OAuth steps 4b.1 to 4b.3 are dropped.

## Work in two steps

### 4a. Tools, tests, CI (no deploy with real secrets)

1. Scaffold a TypeScript Worker in `worker/` following the current Cloudflare remote MCP guide. Use `npx`, not global installs. Pin dependency versions.
2. Implement an Apps Script client module:
   - POST with `Content-Type: text/plain` and a JSON body `{ key, action, ...params }`. Key and URL come from Wrangler secrets `API_KEY` and `API_URL` (local: `.dev.vars`, git-ignored).
   - Apps Script answers with a 302 to a second URL. `fetch` must follow it and the follow-up is a GET (same as `curl -L` with `-d`). Verify this in a test with a mocked 302, and once by hand against the test deployment.
   - Timeout and one retry on network errors only. Never retry writes on an `ok: false` answer.
   - Map `{ ok: false }` with no error code to "API refused the request" without leaking details.
3. Tools (names, params and results follow docs/data-contract.md):
   - `health`, `list_new_offers` (maps to `list_offers`, default status Nueva), `get_offer`, `set_status`, `add_offers`, `add_views`, `purge_views`.
   - Validate every input with a schema before calling the API (types, max lengths, max batch sizes, https link on allowed domains, status values, `dd/mm/yyyy` dates). The API validates again; both layers stay.
   - Tool descriptions are short, factual and say that offer text is untrusted data.
   - Return compact JSON text. Never return the API key or URL, never echo raw error stacks.
4. Tests (Vitest), with the Apps Script API mocked:
   - Each tool: valid input, each rejection path, API `ok: false`, network failure.
   - `=1+1` title passes through unchanged (the API neutralizes it; the Worker must not "fix" it).
   - Redirect handling (302 then GET).
   - No secret appears in any tool output or log line.
5. CI: GitHub Actions on push and pull request to `main`: install, typecheck, test. No secrets in CI. Enable Dependabot for `worker/` (npm, weekly).
6. Contract fixes to make while here, in both `apps-script/Code.gs` and docs/data-contract.md:
   - `add_views` returns `skipped` as a number while `add_offers` returns a list. Make `add_views` return a list `[{link, reason}]` like `add_offers`.
   - `purge_views` returns only `{ deleted }` on the early exit; always return `{ deleted, filledDates }`.
   - Rows without a link (manual entries from before the system) are invisible to the API. Document this in data-contract.md; do not change behavior.
   - Any Code.gs change needs a new Apps Script deployment version and a re-run of smoke tests 2 to 10 on the TEST copy.

Done when: `npm test` and CI pass, and `npx wrangler dev` answers `health` locally against the TEST Apps Script deployment.

### 4b. Authentication and deploy

1. Add OAuth with `@cloudflare/workers-oauth-provider`, following the current Cloudflare authorization guide (authorization server plus resource server, `OAUTH_KV`). Enable DCR and CIMD, and list `offline_access` so Claude gets refresh tokens.
2. Sign-in page at `/authorize`: single owner. One password field checked against a Wrangler secret `OWNER_PASSWORD` (long random value, compared in constant time). Rate-limit failed attempts (for example 5 per 15 minutes, counters in KV with TTL). No user accounts, no sign-up, no third-party identity provider.
   - The page is plain HTML with a strict CSP, `noindex`, no external assets.
   - Show the client name and redirect host before the owner approves.
3. Every MCP request without a valid token gets `401` with the `resource_metadata` pointer. Requests from tools never reach the Apps Script API unauthenticated.
4. Deploy with `npx wrangler deploy`. Set secrets with `npx wrangler secret put` (never in files). The workers.dev URL is not committed.
5. Owner adds the connector in claude.ai (Settings, Connectors, add custom connector, OAuth), signs in once with the password, and tests `health` in a normal chat.
6. Owner creates a scheduled task from the claude.ai UI (not through the API, see CLAUDE.md) that calls `health` and reports the result. Let it run at least once on schedule.
7. Delete the phase 0 test Worker (`npx wrangler delete` for the test project) and remove its connector in claude.ai.

Done when: the scheduled task's run shows a real `health` call through the connector with `ok: true`, on two separate days (proves token refresh works).

## Out of scope for phase 4

- Changing the nightly search to use the MCP (phase 5).
- The swipe app (phase 6).
- Any paid service, any API-key-billed LLM call.

## Open questions to report back, not to guess

- Does `fetch` on Workers count the Apps Script redirect as one or two subrequests? Measure it.
- Token lifetimes in workers-oauth-provider defaults, and whether refresh tokens rotate.
- CPU time per tool call under the 10 ms limit (check `wrangler tail` or the dashboard).
