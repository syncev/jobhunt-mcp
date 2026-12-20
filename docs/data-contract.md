# Data contract

Draft v0.1. Column names are in Spanish because the sheet is in Spanish; code uses the English field names below.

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

Statuses are never moved backwards by the app or the MCP server, except Descartada to Postular (undo).

## Apps Script API (draft)

One endpoint, POST with a JSON body (sent without custom headers so it stays a simple request), always answered with JSON.

```
{ "key": "<secret>", "action": "<name>", ...params }
```

| Action | Params | Result |
|---|---|---|
| health | none | `{ ok, now, counts }` |
| list_offers | status (default Nueva), limit | Offers with: link, title, company, source, location, modality, fit, summary, gaps, cvToUse |
| get_offer | link | One offer (same fields) |
| set_status | link, status, appliedAt? | `{ ok }` |
| add_offers | offers[] | `{ added, skipped }`, skipping links already stored |
| purge_views | olderThanDays (default 30) | `{ deleted }` |

Never returned by the API: desiredSalary, contact, notes, lastUpdate. A wrong or missing key returns `{ "ok": false }` identically for every action.

## MCP tools (draft)

`add_offers`, `list_new_offers`, `get_offer`, `set_status`, `purge_views`, `health`. Same parameters as the API actions; the server validates and sanitizes before calling the API.
