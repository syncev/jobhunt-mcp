/**
 * jobhunt-mcp - Apps Script API.
 * Container-bound to the job-search spreadsheet. Single endpoint (POST, JSON body).
 * See docs/data-contract.md and docs/security.md.
 *
 * @OnlyCurrentDoc
 */

var CFG = {
  SHEET_OFFERS: 'Seguimiento',
  SHEET_VIEWS: 'Vistas',
  MAX_BODY: 200000,
  MAX_FAILS: 5,
  LOCK_SECONDS: 900,
  MAX_BATCH: 40,
  LIST_DEFAULT: 20,
  LIST_MAX: 50,
  TEXT_MAX: 2000,
  STATUSES: ['Nueva', 'Postular', 'Descartada', 'Lista para enviar', 'Enviada', 'Entrevista',
    'Prueba técnica', 'Oferta', 'Rechazo', 'Sin respuesta'],
  SETTABLE: ['Descartada', 'Postular', 'Enviada'],
  TRANSITIONS: {
    'Nueva': ['Descartada', 'Postular', 'Enviada'],
    'Postular': ['Descartada', 'Enviada'],
    'Descartada': ['Postular'],
    'Lista para enviar': ['Descartada', 'Enviada']
  },
  SOURCES: ['We Work Remotely', 'Himalayas', 'RemoteOK', 'Remotive', 'Jobicy', 'Get on Board',
    'LinkedIn (alerta por mail)'],
  DOMAINS: ['himalayas.app', 'weworkremotely.com', 'remoteok.com', 'remotive.com', 'jobicy.com',
    'getonbrd.com', 'linkedin.com']
};

var OFFER_HEADERS = {
  status: 'Estado', detectedAt: 'Fecha detectada', publishedAt: 'Fecha publicada',
  appliedAt: 'Fecha postulada', title: 'Puesto', company: 'Empresa', industry: 'Rubro',
  source: 'Fuente', link: 'Link', location: 'Ubicación', modality: 'Modalidad', profile: 'Perfil',
  fit: 'Encaje (1-5)', summary: 'Resumen', gaps: 'En qué estoy corto', cvToUse: 'CV a usar',
  coverLetterSent: 'Carta enviada', notes: 'Notas'
};

var VIEW_HEADERS = {
  link: 'Link', title: 'Puesto', company: 'Empresa', source: 'Fuente',
  reason: "Motivo de descarte (o 'Cargada')", evaluatedAt: 'Fecha evaluada'
};

var PUBLIC_FIELDS = ['status', 'publishedAt', 'title', 'company', 'source', 'link', 'location',
  'modality', 'fit', 'summary', 'gaps', 'cvToUse'];

var DATE_FMT = 'dd/MM/yyyy';

/* ------------------------------------------------------------------ entry points */

function doGet() {
  return json_({ ok: false });
}

function doPost(e) {
  var cache = CacheService.getScriptCache();
  try {
    if (Number(cache.get('fails') || 0) >= CFG.MAX_FAILS) return json_({ ok: false });
    var raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > CFG.MAX_BODY) return denied_(cache);
    var req;
    try { req = JSON.parse(raw); } catch (err) { return denied_(cache); }
    var expected = PropertiesService.getScriptProperties().getProperty('API_KEY');
    if (!req || !expected || typeof req.key !== 'string' || !safeEqual_(req.key, expected)) {
      return denied_(cache);
    }
    cache.remove('fails');
    if (typeof req.action !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIONS, req.action)) {
      return json_({ ok: false, error: 'unknown_action' });
    }
    return json_(ACTIONS[req.action](req));
  } catch (err) {
    console.error(String(err && err.stack || err));
    return json_({ ok: false, error: 'server_error' });
  }
}

function denied_(cache) {
  var n = Number(cache.get('fails') || 0) + 1;
  cache.put('fails', String(n), CFG.LOCK_SECONDS);
  return json_({ ok: false });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function bad_(code) {
  return { ok: false, error: code };
}

/* ------------------------------------------------------------------ actions */

var ACTIONS = {
  health: function () {
    var offers = readTable_(CFG.SHEET_OFFERS, OFFER_HEADERS);
    var views = readTable_(CFG.SHEET_VIEWS, VIEW_HEADERS);
    var total = 0, fresh = 0;
    offers.rows.forEach(function (r) {
      if (String(r[offers.col.link] || '') === '') return;
      total++;
      if (String(r[offers.col.status]) === 'Nueva') fresh++;
    });
    var viewCount = 0;
    views.rows.forEach(function (r) { if (String(r[views.col.link] || '') !== '') viewCount++; });
    return {
      ok: true,
      now: new Date().toISOString(),
      counts: { offers: total, newOffers: fresh, views: viewCount },
      lastWrite: PropertiesService.getScriptProperties().getProperty('LAST_WRITE') || null
    };
  },

  list_offers: function (req) {
    var status = req.status === undefined ? 'Nueva' : String(req.status);
    if (CFG.STATUSES.indexOf(status) < 0) return bad_('invalid_status');
    var limit = req.limit === undefined ? CFG.LIST_DEFAULT : Math.floor(Number(req.limit));
    if (!isFinite(limit) || limit < 1) return bad_('invalid_limit');
    limit = Math.min(limit, CFG.LIST_MAX);
    var t = readTable_(CFG.SHEET_OFFERS, OFFER_HEADERS);
    var list = [];
    t.rows.forEach(function (r, i) {
      if (String(r[t.col.link] || '') === '' || String(r[t.col.status]) !== status) return;
      list.push({ i: i, offer: toPublic_(t, r) });
    });
    list.sort(function (a, b) {
      var fa = a.offer.fit === null ? 0 : a.offer.fit;
      var fb = b.offer.fit === null ? 0 : b.offer.fit;
      return fb - fa || a.i - b.i;
    });
    return {
      ok: true,
      total: list.length,
      offers: list.slice(0, limit).map(function (x) { return x.offer; })
    };
  },

  get_offer: function (req) {
    var key = normLink_(req.link);
    if (!key) return bad_('invalid_link');
    var t = readTable_(CFG.SHEET_OFFERS, OFFER_HEADERS);
    var i = findRow_(t, key);
    if (i < 0) return bad_('not_found');
    return { ok: true, offer: toPublic_(t, t.rows[i]) };
  },

  set_status: function (req) {
    var status = String(req.status || '');
    if (CFG.SETTABLE.indexOf(status) < 0) return bad_('invalid_status');
    var key = normLink_(req.link);
    if (!key) return bad_('invalid_link');
    var applied = null;
    if (status === 'Enviada') {
      applied = req.appliedAt ? parseDate_(req.appliedAt) : parseDate_(today_());
      if (!applied) return bad_('invalid_date');
    }
    return withLock_(function () {
      var t = readTable_(CFG.SHEET_OFFERS, OFFER_HEADERS);
      var i = findRow_(t, key);
      if (i < 0) return bad_('not_found');
      var current = String(t.rows[i][t.col.status]);
      if (current === status) return { ok: true, changed: false };
      var allowed = CFG.TRANSITIONS[current];
      if (!allowed || allowed.indexOf(status) < 0) return bad_('transition_not_allowed');
      var row = i + 2;
      t.sheet.getRange(row, t.col.status + 1).setValue(status);
      if (status === 'Enviada') {
        var cell = t.sheet.getRange(row, t.col.appliedAt + 1);
        cell.setNumberFormat(DATE_FMT);
        cell.setValue(applied);
        if (req.coverLetterSent === 'Sí' || req.coverLetterSent === 'No') {
          t.sheet.getRange(row, t.col.coverLetterSent + 1).setValue(req.coverLetterSent);
        }
      }
      touch_();
      return { ok: true, changed: true };
    });
  },

  add_offers: function (req) {
    if (!Array.isArray(req.offers) || req.offers.length < 1 || req.offers.length > CFG.MAX_BATCH) {
      return bad_('invalid_batch');
    }
    return withLock_(function () {
      var t = readTable_(CFG.SHEET_OFFERS, OFFER_HEADERS);
      var v = readTable_(CFG.SHEET_VIEWS, VIEW_HEADERS);
      var seen = {};
      t.rows.forEach(function (r) { var k = normLink_(r[t.col.link]); if (k) seen[k] = true; });
      v.rows.forEach(function (r) { var k = normLink_(r[v.col.link]); if (k) seen[k] = true; });
      var today = parseDate_(today_());
      var offerRows = [], viewRows = [], skipped = [];
      req.offers.forEach(function (o) {
        var c = cleanOffer_(o);
        if (c.error) { skipped.push({ link: String(o && o.link || '').slice(0, 200), reason: c.error }); return; }
        var k = normLink_(c.link);
        if (seen[k]) { skipped.push({ link: c.link, reason: 'duplicate' }); return; }
        seen[k] = true;
        var r = blankRow_(t.lastCol);
        r[t.col.status] = 'Nueva';
        r[t.col.detectedAt] = today;
        r[t.col.publishedAt] = c.publishedAt ? parseDate_(c.publishedAt) : '';
        r[t.col.title] = c.title; r[t.col.company] = c.company; r[t.col.industry] = c.industry;
        r[t.col.source] = c.source; r[t.col.link] = c.link; r[t.col.location] = c.location;
        r[t.col.modality] = c.modality; r[t.col.profile] = c.profile;
        r[t.col.fit] = c.fit === null ? '' : c.fit;
        r[t.col.summary] = c.summary; r[t.col.gaps] = c.gaps; r[t.col.cvToUse] = c.cvToUse;
        r[t.col.notes] = c.notes;
        offerRows.push(r);
        var vr = blankRow_(v.lastCol);
        vr[v.col.link] = c.link; vr[v.col.title] = c.title; vr[v.col.company] = c.company;
        vr[v.col.source] = c.source; vr[v.col.reason] = 'Cargada'; vr[v.col.evaluatedAt] = today;
        viewRows.push(vr);
      });
      if (offerRows.length) {
        appendRows_(t, offerRows, [t.col.detectedAt, t.col.publishedAt, t.col.appliedAt], [t.col.fit]);
        appendRows_(v, viewRows, [v.col.evaluatedAt], []);
        touch_();
      }
      return { ok: true, added: offerRows.length, skipped: skipped };
    });
  },

  add_views: function (req) {
    if (!Array.isArray(req.views) || req.views.length < 1 || req.views.length > 200) {
      return bad_('invalid_batch');
    }
    return withLock_(function () {
      var t = readTable_(CFG.SHEET_OFFERS, OFFER_HEADERS);
      var v = readTable_(CFG.SHEET_VIEWS, VIEW_HEADERS);
      var seen = {};
      t.rows.forEach(function (r) { var k = normLink_(r[t.col.link]); if (k) seen[k] = true; });
      v.rows.forEach(function (r) { var k = normLink_(r[v.col.link]); if (k) seen[k] = true; });
      var today = parseDate_(today_());
      var rows = [], skipped = [];
      req.views.forEach(function (o) {
        o = o || {};
        var link = clean_(o.link, 500);
        var k = normLink_(link);
        if (!allowedLink_(link) || !k) { skipped.push({ link: link.slice(0, 200), reason: 'invalid_link' }); return; }
        if (seen[k]) { skipped.push({ link: link, reason: 'duplicate' }); return; }
        seen[k] = true;
        var r = blankRow_(v.lastCol);
        r[v.col.link] = link; r[v.col.title] = clean_(o.title, 300); r[v.col.company] = clean_(o.company, 300);
        r[v.col.source] = clean_(o.source, 100); r[v.col.reason] = clean_(o.reason, 300) || 'Descartada';
        r[v.col.evaluatedAt] = today;
        rows.push(r);
      });
      if (rows.length) { appendRows_(v, rows, [v.col.evaluatedAt], []); touch_(); }
      return { ok: true, added: rows.length, skipped: skipped };
    });
  },

  purge_views: function (req) {
    var days = req.olderThanDays === undefined ? 30 : Number(req.olderThanDays);
    if (!isFinite(days) || days < 7 || days > 3650) return bad_('invalid_days');
    return withLock_(function () {
      var v = readTable_(CFG.SHEET_VIEWS, VIEW_HEADERS);
      var today = parseDate_(today_());
      var keep = [], deleted = 0, filled = 0;
      v.rows.forEach(function (r) {
        if (r.every(function (c) { return c === ''; })) return;
        var d = cellDate_(r[v.col.evaluatedAt]);
        if (!d) { r[v.col.evaluatedAt] = today; filled++; keep.push(r); return; }
        if (ageDays_(d) > days) { deleted++; return; }
        keep.push(r);
      });
      if (deleted === 0 && filled === 0) return { ok: true, deleted: 0, filledDates: 0 };
      if (keep.length) {
        v.sheet.getRange(2, v.col.evaluatedAt + 1, keep.length, 1).setNumberFormat(DATE_FMT);
        keep = keep.map(function (r) { return r.map(safeText_); });
        v.sheet.getRange(2, 1, keep.length, v.lastCol).setValues(keep);
      }
      var tail = v.lastRow - (keep.length + 1);
      if (tail > 0) v.sheet.getRange(keep.length + 2, 1, tail, v.lastCol).clearContent();
      touch_();
      return { ok: true, deleted: deleted, filledDates: filled };
    });
  }
};

/* ------------------------------------------------------------------ helpers */

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return bad_('busy');
  try { return fn(); } finally { lock.releaseLock(); }
}

function touch_() {
  PropertiesService.getScriptProperties().setProperty('LAST_WRITE', new Date().toISOString());
}

function safeEqual_(a, b) {
  var diff = a.length ^ b.length;
  var n = Math.max(a.length, b.length);
  for (var i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function readTable_(sheetName, headerMap) {
  var sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sheet) throw new Error('missing_sheet:' + sheetName);
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var col = {};
  Object.keys(headerMap).forEach(function (k) {
    var i = headers.indexOf(headerMap[k]);
    if (i < 0) throw new Error('missing_header:' + headerMap[k]);
    col[k] = i;
  });
  var lastRow = sheet.getLastRow();
  var all = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
  var last = -1;
  all.forEach(function (r, i) {
    if (r.some(function (c) { return c !== ''; })) last = i;
  });
  var rows = all.slice(0, last + 1);
  return { sheet: sheet, lastCol: lastCol, lastRow: rows.length + 1, col: col, rows: rows };
}

function findRow_(t, key) {
  for (var i = 0; i < t.rows.length; i++) {
    if (normLink_(t.rows[i][t.col.link]) === key) return i;
  }
  return -1;
}

function blankRow_(n) {
  var r = [];
  for (var i = 0; i < n; i++) r.push('');
  return r;
}

/** Appends full-width rows after the last data row. Text cells are forced to plain text so
 *  nothing from the outside can be evaluated as a formula. */
function appendRows_(t, rows, dateCols, numberCols) {
  var start = t.lastRow + 1;
  var end = start + rows.length - 1;
  var max = t.sheet.getMaxRows();
  if (end > max) t.sheet.insertRowsAfter(max, end - max + 100);
  t.sheet.getRange(start, 1, rows.length, t.lastCol).setNumberFormat('@');
  dateCols.forEach(function (c) { t.sheet.getRange(start, c + 1, rows.length, 1).setNumberFormat(DATE_FMT); });
  numberCols.forEach(function (c) { t.sheet.getRange(start, c + 1, rows.length, 1).setNumberFormat('0'); });
  t.sheet.getRange(start, 1, rows.length, t.lastCol).setValues(rows);
}

function toPublic_(t, r) {
  var out = {};
  PUBLIC_FIELDS.forEach(function (f) {
    var v = r[t.col[f]];
    if (f === 'publishedAt') out[f] = v instanceof Date ? fmtDate_(v) : String(v || '');
    else if (f === 'fit') out[f] = v === '' || v === null || isNaN(Number(v)) ? null : Number(v);
    else out[f] = String(v === undefined || v === null ? '' : v);
  });
  return out;
}

function cleanOffer_(o) {
  if (!o || typeof o !== 'object') return { error: 'invalid_offer' };
  var c = {
    link: clean_(o.link, 500), title: clean_(o.title, 300), company: clean_(o.company, 300),
    industry: clean_(o.industry, 200), source: clean_(o.source, 100), location: clean_(o.location, 300),
    modality: clean_(o.modality, 100), profile: clean_(o.profile, 20),
    summary: clean_(o.summary, CFG.TEXT_MAX), gaps: clean_(o.gaps, CFG.TEXT_MAX),
    cvToUse: clean_(o.cvToUse, 100), notes: clean_(o.notes, CFG.TEXT_MAX),
    publishedAt: clean_(o.publishedAt, 10), fit: null
  };
  if (!allowedLink_(c.link)) return { error: 'invalid_link' };
  if (!c.title || !c.company) return { error: 'missing_title_or_company' };
  if (CFG.SOURCES.indexOf(c.source) < 0) return { error: 'invalid_source' };
  if (c.profile !== '' && c.profile !== 'Soporte' && c.profile !== 'Dev') return { error: 'invalid_profile' };
  if (c.publishedAt && !parseDate_(c.publishedAt)) return { error: 'invalid_date' };
  if (o.fit !== undefined && o.fit !== null && o.fit !== '') {
    var f = Number(o.fit);
    if (f !== Math.floor(f) || f < 1 || f > 5) return { error: 'invalid_fit' };
    c.fit = f;
  }
  return c;
}

function clean_(v, max) {
  if (v === undefined || v === null) return '';
  var s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return safeText_(s.length > max ? s.slice(0, max) : s);
}

/** setValues() evaluates strings that start with = + - @ as formulas even in plain-text cells.
 *  A leading apostrophe forces literal text; Sheets hides it and getValues() returns the text without it. */
function safeText_(v) {
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function normLink_(s) {
  var m = String(s || '').trim().match(/^https?:\/\/([^\/?#]+)([^?#]*)/i);
  if (!m) return '';
  return m[1].toLowerCase() + m[2].replace(/\/+$/, '');
}

function allowedLink_(s) {
  var m = String(s || '').trim().match(/^https:\/\/([^\/?#:@]+)(?:[\/?#]|$)/i);
  if (!m) return false;
  var host = m[1].toLowerCase();
  return CFG.DOMAINS.some(function (d) {
    return host === d || host.slice(-(d.length + 1)) === '.' + d;
  });
}

function tz_() {
  return Session.getScriptTimeZone();
}

function fmtDate_(d) {
  return Utilities.formatDate(d, tz_(), DATE_FMT);
}

function today_() {
  return fmtDate_(new Date());
}

function parseDate_(s) {
  var m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  var y = Number(m[3]), mo = Number(m[2]) - 1, d = Number(m[1]);
  var date = new Date(y, mo, d, 12, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== mo || date.getDate() !== d) return null;
  return date;
}

function cellDate_(v) {
  if (v instanceof Date) return v;
  return parseDate_(v);
}

function ageDays_(d) {
  return Math.floor((new Date().getTime() - d.getTime()) / 86400000);
}
