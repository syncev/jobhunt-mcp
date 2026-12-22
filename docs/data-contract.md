# Data contract

Draft v0.3 (matches apps-script/Code.gs). Column names are in Spanish because the sheet is in Spanish; code uses the English field names below.

## Tabs

### Seguimiento (offers)

| Col | Header | Field | Notes |
|---|---|---|---|
| A | Estado | status | See status values |
| B | Fecha detectada | detectedAt | dd/mm/yyyy |
| C | Fecha publicada | publishedAt | dd/mm/yyyy, may be empty |
| D | Fecha postulada | appliedAt | set when marked as applied |
| E | Puesto | title | |
| F | Empresa | company | |
| G | Rubro | industry | |
| H | Fuente | source | |
| I | Link | link | Unique id of an offer. Never use the row index |
| J | Ubicación | location | |
| K | Modalidad | modality | |
| L | Perfil | profile | Soporte or Dev |
| M | Encaje (1-5) | fit | 1 to 5 or empty |
| N | Resumen | summary | |
| O | En qué estoy corto | gaps | |
| P | CV a usar | cvToUse | |
| Q | Material preparado | preparedMaterial | |
| R | Carta enviada | coverLetterSent | Sí or No |
| S | Salario pretendido | desiredSalary | |
| T | Última novedad | lastUpdate | Written by the company-replies task |
| U | Contacto | contact | |
| V | Notas | notes | |

### Vistas (evaluation log)

| Col | Header | Field |
|---|---|---|
| A | Link | link |
| B | Puesto | title |
| C | Empresa | company |
| D | Fuente | source |
| E | Motivo de descarte (o 'Cargada') | reason |
| F | Fecha evaluada | evaluatedAt (dd/mm/yyyy) |

Retention: rows with `evaluatedAt` older than 30 days are deleted. Rows with empty F get today's date and start aging.

### Parámetros

Search profiles (read by the nightly task). Not exposed through the API.

## Status values

Nueva, Postular, Descartada, Lista para enviar, Enviada, Entrevista, Prueba técnica, Oferta, Rechazo, Sin respuesta.

App decisions map to:

| Action | Status | Other fields |
|---|---|---|
| Swipe left (discard) | Descartada | none |
| Swipe right (save) | Postular | none |
| Applied | Enviada | appliedAt = today, coverLetterSent = Sí if a cover letter was sent |

The API only accepts Descartada, Postular and Enviada as targets. Allowed transitions (anything else returns `transition_not_allowed`):

| From | To |
|---|---|
| Nueva | Descartada, Postular, Enviada |
| Postular | Descartada, Enviada |
| Descartada | Postular (undo) |
| Lista para enviar | Descartada, Enviada |

Enviada and every later status can't be changed by the API. Setting the same status again returns `changed: false`.

## Apps Script API (draft)

One endpoint, POST with a JSON body (sent without custom headers so it stays a simple request), always answered with JSON.

```
{ "key": "<secret>", "action": "<name>", ...params }
```

| Action | Params | Result |
|---|---|---|
| health | none | `{ ok, now, counts: {offers, newOffers, views}, lastWrite }` |
| list_offers | status (default Nueva), limit (default 20, max 50) | `{ total, offers[] }` sorted by fit descending. Fields: status, publishedAt, title, company, source, link, location, modality, fit, summary, gaps, cvToUse |
| get_offer | link | `{ offer }` (same fields) |
| set_status | link, status, appliedAt? (dd/mm/yyyy), coverLetterSent? (Sí or No) | `{ ok, changed }` |
| add_offers | offers[] (max 40) | `{ added, skipped: [{link, reason}] }`. Validates link (https, allowed domains), title, company, source, profile, fit, publishedAt. Dedupes against Seguimiento and Vistas; writes a Seguimiento row (Nueva) and a Vistas row ('Cargada') |
| add_views | views[] (max 200): link, title, company, source, reason | `{ added, skipped: [{link, reason}] }` (reason: invalid_link or duplicate). Logs discarded offers in Vistas |
| purge_views | olderThanDays (default 30, min 7) | `{ deleted, filledDates }`, always both fields |

Cells are written as plain text, so nothing sent through the API can become a formula.

Rows without a link (manual entries from before the system) are invisible to the API: they are not counted by `health`, not listed, not found by `get_offer` or `set_status`, and not used for dedupe. The API never changes them. To bring one under the API, add its link by hand.

Never returned by the API: desiredSalary, contact, notes, lastUpdate. A wrong or missing key returns `{ "ok": false }` identically for every action.

## MCP tools

`health`, `list_new_offers` (maps to `list_offers`), `get_offer`, `set_status`, `add_offers`, `add_views`, `purge_views`. Same parameters as the API actions. Code: `worker/src/tools.ts`.

- The Worker validates every input before calling the API (types, lengths, batch sizes, https links on allowed domains, status values, `dd/mm/yyyy` dates). The API validates again.
- An invalid call is rejected by the MCP SDK with an error result naming the field (for example `Input validation error: ... link: invalid_link`) and does not reach the API.
- In `add_offers` and `add_views`, invalid items are reported in `skipped` (reasons such as `invalid_link`, `invalid_source`, `missing_title_or_company`, `too_long_<field>`) and the valid ones are still sent. The Worker's skipped items come first, then the API's.
- The Worker does not neutralize formula-like text; the API does.
- API errors: a short error code from the API is passed through; `{ ok: false }` with no code becomes "API refused the request"; `api_unreachable` (network error or timeout, after one retry); `api_bad_response` (not JSON, HTTP error, or a redirect to an unexpected host).
