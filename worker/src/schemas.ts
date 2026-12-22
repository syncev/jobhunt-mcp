import { z } from "zod";
import { DOMAINS, LIMITS, SETTABLE_STATUSES, SOURCES, STATUSES } from "./config";

export function isAllowedLink(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return DOMAINS.some((d) => host === d || host.endsWith("." + d));
}

/** dd/mm/yyyy and a real calendar date. */
export function isValidDate(value: string): boolean {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return false;
  const d = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const y = Number(m[3]);
  const date = new Date(Date.UTC(y, mo, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo && date.getUTCDate() === d;
}

const text = (max: number) => z.string().trim().max(max);
const link = z
  .string()
  .trim()
  .max(LIMITS.link)
  .refine(isAllowedLink, "invalid_link");
const date = z.string().trim().refine(isValidDate, "invalid_date");

export const listNewOffersInput = z.object({
  status: z.enum(STATUSES).optional().describe("Status to list. Default Nueva."),
  limit: z.number().int().min(1).max(LIMITS.listMax).optional().describe("Max offers, 1-50. Default 20."),
});

export const getOfferInput = z.object({
  link: link.describe("Offer link (its unique id)."),
});

export const setStatusInput = z.object({
  link: link.describe("Offer link (its unique id)."),
  status: z.enum(SETTABLE_STATUSES),
  appliedAt: date.optional().describe("dd/mm/yyyy. Only for Enviada. Default today."),
  coverLetterSent: z.enum(["Sí", "No"]).optional().describe("Only for Enviada."),
});

export const offerItem = z.object({
  link,
  title: text(LIMITS.title).min(1),
  company: text(LIMITS.company).min(1),
  source: z.enum(SOURCES),
  industry: text(LIMITS.industry).optional(),
  location: text(LIMITS.location).optional(),
  modality: text(LIMITS.modality).optional(),
  profile: z.enum(["Soporte", "Dev"]).optional(),
  fit: z.number().int().min(1).max(5).optional(),
  summary: text(LIMITS.longText).optional(),
  gaps: text(LIMITS.longText).optional(),
  cvToUse: text(LIMITS.cvToUse).optional(),
  notes: text(LIMITS.longText).optional(),
  publishedAt: date.optional(),
});

export const addOffersInput = z.object({
  offers: z.array(z.unknown()).min(1).max(LIMITS.maxOffers).describe("1-40 offers."),
});

export const viewItem = z.object({
  link,
  title: text(LIMITS.title).optional(),
  company: text(LIMITS.company).optional(),
  source: text(LIMITS.source).optional(),
  reason: text(LIMITS.reason).optional(),
});

export const addViewsInput = z.object({
  views: z.array(z.unknown()).min(1).max(LIMITS.maxViews).describe("1-200 discarded offers."),
});

export const purgeViewsInput = z.object({
  olderThanDays: z
    .number()
    .int()
    .min(LIMITS.purgeMinDays)
    .max(LIMITS.purgeMaxDays)
    .optional()
    .describe("Delete Vistas rows older than this. 7-3650, default 30."),
});

export const emptyInput = z.object({});

/** Short reason code for a rejected batch item, e.g. invalid_link or missing_title_or_company. */
export function itemRejectionReason(error: z.ZodError): string {
  const issue = error.issues[0];
  const field = issue && typeof issue.path[0] === "string" ? issue.path[0] : "item";
  const tooLong = issue?.code === "too_big" && issue.origin === "string";
  if ((field === "title" || field === "company") && !tooLong) return "missing_title_or_company";
  if (tooLong) return `too_long_${field}`;
  return `invalid_${field}`;
}
