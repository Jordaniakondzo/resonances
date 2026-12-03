// Minimal server-side anomaly log for the public pages (T4-P3/S3, S3-D09).
//
// Only structural facts are ever written: a category, a validated public slug, a
// contractual section name, a Markdown diagnostic code and a line number. Raw
// editorial text, refused media destinations, secrets, connection data and the raw
// `cause` of a PublicReadError never pass through here: the function has no
// parameter that could carry them, and every field is re-validated against a closed
// shape before being written. No external telemetry; the sink is console.warn.
//
// This covers the application's own log lines. Logs produced by the framework are
// a separate matter and are not covered by this guarantee.

export type AnomalyCategory =
  | "media-absent"
  | "media-destination-refused"
  | "media-alt-invalid"
  | "media-dimensions-invalid"
  | "title-missing"
  | "section-missing"
  | "section-neutralised";

// Contractual section names (editorial contract, four ordered sections).
export const SECTION_NAMES = [
  "observation",
  "evocation",
  "reflection",
  "open-question",
] as const;
export type SectionName = (typeof SECTION_NAMES)[number];

export interface AnomalyFields {
  slug?: string;
  section?: SectionName;
  code?: string;
  line?: number | null;
  reason?: string;
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CODE = /^[A-Z][A-Z_]{0,39}$/;
const REASON = /^[a-z][a-z-]{0,39}$/;

export function reportAnomaly(
  category: AnomalyCategory,
  fields: AnomalyFields = {},
): void {
  const entry: Record<string, string | number> = { category };
  if (typeof fields.slug === "string" && SLUG.test(fields.slug))
    entry.slug = fields.slug;
  if (fields.section && SECTION_NAMES.includes(fields.section))
    entry.section = fields.section;
  if (typeof fields.code === "string" && CODE.test(fields.code))
    entry.code = fields.code;
  if (typeof fields.line === "number" && Number.isSafeInteger(fields.line))
    entry.line = fields.line;
  if (typeof fields.reason === "string" && REASON.test(fields.reason))
    entry.reason = fields.reason;
  console.warn("[resonances:anomaly]", JSON.stringify(entry));
}
