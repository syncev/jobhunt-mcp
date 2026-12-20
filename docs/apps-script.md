# Apps Script API: setup and smoke tests

Always set it up and test it first on a COPY of the spreadsheet. Copying a spreadsheet also copies its bound script. Only after every test passes, repeat the setup on the real spreadsheet.

## Setup (per spreadsheet)

1. Open the spreadsheet, Extensions > Apps Script.
2. Replace `Code.gs` with `apps-script/Code.gs` from this repo.
3. Optional: Project settings > show `appsscript.json` and replace it with the file in this repo (time zone and web app settings).
4. Project settings > Script properties > add `API_KEY` with a new random value (`openssl rand -hex 24`). Use a different key for the test copy and for the real sheet.
5. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Authorize the permissions and copy the `/exec` URL.
6. Every code change needs a new version: Deploy > Manage deployments > edit > New version.

## Smoke tests (macOS, zsh)

Never paste the key or the URL into chats or commits.

```bash
URL="<exec url>"
KEY="<key>"
call() { curl -sL -H "Content-Type: text/plain" -d "$1" "$URL"; echo; }
```

| # | Command | Expected |
|---|---|---|
| 1 | `call "{\"key\":\"$KEY\",\"action\":\"health\"}"` | ok true, counts, now |
| 2 | `call "{\"key\":\"$KEY\",\"action\":\"list_offers\",\"limit\":2}"` | up to 2 offers with only the public fields |
| 3 | `call "{\"key\":\"$KEY\",\"action\":\"add_offers\",\"offers\":[{\"link\":\"https://getonbrd.com/jobs/smoke-1\",\"title\":\"=1+1 smoke test\",\"company\":\"Smoke Co\",\"source\":\"Get on Board\",\"fit\":3}]}"` | added 1. In the sheet, the title cell shows the literal text `=1+1 smoke test`, not 2 |
| 4 | Same command as 3 again | added 0, skipped duplicate |
| 5 | Same as 3 with link `http://evil.example/x` | added 0, skipped invalid_link |
| 6 | `call "{\"key\":\"$KEY\",\"action\":\"set_status\",\"link\":\"https://getonbrd.com/jobs/smoke-1\",\"status\":\"Postular\"}"` | changed true |
| 7 | Same with status `Enviada` and `"appliedAt":"19/12/2026"` | changed true; Fecha postulada filled |
| 8 | Same with status `Descartada` | transition_not_allowed |
| 9 | `call "{\"key\":\"$KEY\",\"action\":\"add_views\",\"views\":[{\"link\":\"https://remoteok.com/remote-jobs/smoke-2\",\"title\":\"Smoke\",\"company\":\"Smoke Co\",\"source\":\"RemoteOK\",\"reason\":\"Test\"}]}"` | added 1 |
| 10 | `call "{\"key\":\"$KEY\",\"action\":\"purge_views\",\"olderThanDays\":7}"` | deleted 0 (all rows are recent) |
| 11 | Send 5 requests with a wrong key in a row, then one with the right key. A request with the right key resets the counter | all `{"ok":false}`; the right key is also refused until the lock expires (15 minutes, only on the test copy) |
| 12 | Wrong key with a valid action vs. wrong key with no action | identical `{"ok":false}` response. With the right key, a missing action returns `unknown_action` (expected: the caller is already authenticated) |

After testing, delete the smoke rows by hand in the TEST copy only.

## Known limits

- Lockout is global, not per client (Apps Script does not expose the caller IP). A wrong-key flood locks everyone, including the owner, for 15 minutes. Rotate the key or disable the deployment if under attack.
- Apps Script quotas apply (90 minutes per day of trigger runtime and 6 minutes per execution for consumer accounts; checked in the official quotas page).
- `purge_views` rewrites rows in place under a lock. Run the smoke tests before first use on the real sheet.
