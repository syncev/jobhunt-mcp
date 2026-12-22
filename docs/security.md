# Security

The repository is public and the data is personal, so every layer assumes the code is readable by anyone.

1. Repository: code only. Secret scanning and push protection enabled. `.gitignore` covers env files, keys and data exports.
2. API key: a long random value (32+ characters) stored in Apps Script Script Properties and as a Wrangler secret. The app stores it in the device's localStorage after the owner types it once. It is sent in the POST body, never in a URL.
3. Least privilege: the Apps Script project is bound to the sheet and limited to it (`@OnlyCurrentDoc`). Responses include only the fields listed in docs/data-contract.md.
4. Bounded writes: only status changes, appliedAt, coverLetterSent, offer insertion and log purge. Rows are found by link. No free-form writes, no deletes outside the purge.
5. Brute force: after 5 wrong keys the API locks out for a period (CacheService). A wrong key gets an identical response. Panic button: rotate the key or disable the deployment.
6. Untrusted content: offer text is rendered as text, never as HTML. Only https links from known source domains are accepted. Links open with `rel="noopener noreferrer"`. Cells starting with `=`, `+`, `-` or `@` are neutralized.
7. Hardened browser app: strict CSP, no CDNs, `noindex`, no-referrer.
8. MCP server: every request to `/mcp` needs `Authorization: Bearer <token>` (claude.ai custom connector, sign-in method "API key"). The token is a long random value stored as the Wrangler secret `MCP_TOKEN` and in the connector; the Worker compares SHA-256 digests in constant time and answers `401` otherwise, before any call to the Apps Script API. To rotate: `npx wrangler secret put MCP_TOKEN` with a new value, then update the connector. The Worker follows the Apps Script redirect only to `script.googleusercontent.com`, never logs request bodies, and never returns the API key, the API URL or raw API errors.
9. Accounts: 2FA on GitHub, Google, Cloudflare. Protected `main` branch. Offer text is data, never instructions, for any agent that reads it.

## Machine hygiene

Development happens on a work-issued laptop with personal accounts. Do not keep project credentials in work-managed profiles. Log out of Wrangler when finished (`npx wrangler logout`).

## Open points

- Static-token auth was verified from a claude.ai chat on 2026-12-21 (spike Worker). A run from a scheduled task has not been observed yet.
- The token does not expire. If it leaks, rotate it (item 8).
- Lockout and rate-limit behavior under real traffic.
