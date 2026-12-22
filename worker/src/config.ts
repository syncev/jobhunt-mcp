/** Values shared with apps-script/Code.gs. Keep both in sync (see docs/data-contract.md). */

export const STATUSES = [
  "Nueva",
  "Postular",
  "Descartada",
  "Lista para enviar",
  "Enviada",
  "Entrevista",
  "Prueba técnica",
  "Oferta",
  "Rechazo",
  "Sin respuesta",
] as const;

export const SETTABLE_STATUSES = ["Descartada", "Postular", "Enviada"] as const;

export const SOURCES = [
  "We Work Remotely",
  "Himalayas",
  "RemoteOK",
  "Remotive",
  "Jobicy",
  "Get on Board",
  "LinkedIn (alerta por mail)",
] as const;

export const DOMAINS = [
  "himalayas.app",
  "weworkremotely.com",
  "remoteok.com",
  "remotive.com",
  "jobicy.com",
  "getonbrd.com",
  "linkedin.com",
] as const;

export const LIMITS = {
  link: 500,
  title: 300,
  company: 300,
  industry: 200,
  source: 100,
  location: 300,
  modality: 100,
  cvToUse: 100,
  longText: 2000,
  reason: 300,
  maxOffers: 40,
  maxViews: 200,
  listDefault: 20,
  listMax: 50,
  purgeDefaultDays: 30,
  purgeMinDays: 7,
  purgeMaxDays: 3650,
} as const;

/** Apps Script web apps answer a POST with a 302 to this host. */
export const REDIRECT_HOSTS = ["script.googleusercontent.com"] as const;
