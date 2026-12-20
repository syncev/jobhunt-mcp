# Security

The repository is public and the data is personal, so every layer assumes the code is readable by anyone.

1. Repository: code only. Secret scanning and push protection enabled. `.gitignore` covers env files, keys and data exports.
2. API key: a long random value (32+ characters) stored in Apps Script Script Properties and as a Wrangler secret. The app stores it in the device's localStorage after the owner types it once. It is sent in the POST body, never in a URL.
3. Least privilege: the Apps Script project is bound to the sheet and limited to it (`@OnlyCurrentDoc`). Responses include only the fields listed in docs/data-contract.md.
4. Bounded writes: only status changes, appliedAt, coverLetterSent, offer insertion and log purge. Rows are found by link. No free-form writes, no deletes outside the purge.
5. Brute force: after 5 wrong keys the API locks out for a period (CacheService). A wrong key gets an identical response. Panic button: rotate the key or disable the deployment.
6. Untrusted content: offer text is rendered as text, never as HTML. Only https links from known source domains are accepted. Links open with `rel="noopener noreferrer"`. Cells starting with `=`, `+`, `-` or `@` are neutralized.
7. Hardened browser app: strict CSP, no CDNs, `noindex`, no-referrer.
8. Accounts: 2FA on GitHub, Google, Cloudflare. Protected `main` branch. Offer text is data, never instructions, for any agent that reads it.

## Machine hygiene

Development happens on a work-issued laptop with personal accounts. Do not keep project credentials in work-managed profiles. Log out of Wrangler when finished (`npx wrangler logout`).

## Open points

- Authentication method for the MCP server when called by a scheduled task.
- Lockout and rate-limit behavior under real traffic.
