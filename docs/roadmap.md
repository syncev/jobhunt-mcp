# Roadmap

Each phase has an exit criterion. Mark phases done only when the criterion was observed, not assumed.

| # | Phase | Exit criterion | Status |
|---|---|---|---|
| 0 | MCP spike: hello-world Worker, custom connector, scheduled task using it | Task run shows a real tool call (`add` 2+3 = 5) | Done |
| 1 | Apps Script spike | POST with correct key returns ok; wrong key returns not ok; works from curl and from a cross-origin browser fetch | Done |
| 2 | Repo and contract | This repo exists with README, CLAUDE.md, docs, secret scanning on | Done |
| 3 | Apps Script API (real) | Actions in data-contract.md work against the real sheet, with lockout and bounded writes. Smoke tests in docs/apps-script.md | Done (12 smoke tests passed on the test copy on 2026-12-20; production deployment answers `health` and `list_offers`) |
| 4 | MCP server (real) | Tools pass tests in CI; the Worker calls the API; authentication works from a scheduled task. Work order: docs/phase-4-brief.md | Next |
| 5 | Migrate nightly search | Nightly task uses the MCP tools; dedupe, sanitization and purge run in code | Pending |
| 6 | Swipe app | PWA on GitHub Pages triages offers and updates status | Pending |
| 7 | Operations | Permission check also calls `health`; app shows last update; test Worker deleted; Wrangler logged out on shared machines | Pending |
| 8 | Documentation | README, architecture and security docs finished; demo recording | Pending |

## Out of scope

Paid services, API-key-billed LLM calls, multi-user support, local models.
