# jobhunt-mcp

Personal job-search assistant. A scheduled Claude task finds remote job offers every night and stores them in a Google Sheet. An MCP server exposes the sheet as tools, and a small swipe app (PWA) lets me triage offers one by one.

> Personal project, single user. The repository contains code and documentation only. No personal data, keys or sheet identifiers are stored here.

## Architecture (summary)

```
Job sources ──> Claude scheduled task ──> MCP server (Cloudflare Worker) ──┐
                                                                            ├─> Apps Script API ──> Google Sheet (database)
Swipe app (GitHub Pages) ──────────────────────────────────────────────────┘
```

Details in [docs/architecture.md](docs/architecture.md). Security model in [docs/security.md](docs/security.md). Data contract in [docs/data-contract.md](docs/data-contract.md). Plan in [docs/roadmap.md](docs/roadmap.md).

## Constraints

- Only paid service: a Claude subscription. Everything else must run on a free tier.
- Free tiers used: Cloudflare Workers Free, Google Sheets and Apps Script, GitHub (public repo, Pages, Actions).

## Layout

| Folder | Content |
|---|---|
| `worker/` | MCP server (Cloudflare Worker, TypeScript) |
| `apps-script/` | Google Apps Script API bound to the sheet |
| `app/` | Static swipe app (GitHub Pages) |
| `docs/` | Architecture, security, data contract, roadmap |

## Status

See [docs/roadmap.md](docs/roadmap.md).
