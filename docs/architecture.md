# Architecture

## Components and who runs them

| Component | Runs on | Executed by | Role |
|---|---|---|---|
| Nightly search task | Anthropic cloud (scheduled task) | Claude (owner's plan) | Reads job sources, filters, calls MCP tools to store offers |
| Permission check task | Anthropic cloud (scheduled task) | Claude | Runs ~21:56 local time, notifies only when something will fail overnight |
| MCP server | Cloudflare Workers (Free) | Own code | Exposes sheet operations as tools; the only door for Claude |
| Apps Script API | Google Apps Script (web app) | Own code | Bounded reads and writes on the sheet; shared by the MCP server and the swipe app |
| Swipe app | GitHub Pages (static PWA) | Owner's browser | Triage offers: discard, save, mark as applied |
| Google Sheet | Google | n/a | Database. Never edited by hand |

## Data flow

1. Nightly task reads sources and filters offers (rules live in the task prompt and in MCP tool validation).
2. Task calls `add_offers`; the MCP server deduplicates against stored links and writes through the Apps Script API.
3. The swipe app lists new offers through the Apps Script API and writes decisions back (status changes only).
4. Retention: evaluated-offer log rows older than 30 days are purged by `purge_views`.

## Search window

First run: 14 days, up to 40 rows. Later runs: at most 2 days, up to 15 rows.

## Why an MCP server

Dedupe, sanitization, retention and validation live in tested code instead of prompt text. Claude (any client) gets a small, safe tool surface over the data.

## Open points

- MCP authentication: static bearer token chosen over OAuth (see docs/security.md, item 8). Not yet observed from a scheduled task.
- Worker to Apps Script redirect handling is covered by tests; still to be checked once against the TEST deployment.
