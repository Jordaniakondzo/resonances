// Media destination policy (T4-P3/S3, decisions S3-D02 and S3-D03).
//
// A pure, positive allowlist: a destination is accepted only if the WHOLE string
// matches the grammar below. Nothing is decoded, trimmed, lower-cased or
// normalised, so a refused value can never be turned into an accepted one. No
// network access, no file access: acceptance says nothing about the file existing,
// about its bytes really being an image, or about editorial rights over it.
//
// Grammar (local-first, no remote provider):
//
//   destination = "/media/" { directory "/" } file
//   directory   = name
//   file        = name "." extension
//   name        = lowercase-letter-or-digit { ("-" | "_") lowercase-letter-or-digit | lowercase-letter-or-digit }
//   extension   = "jpg" | "jpeg" | "png" | "webp"          (lower case only)
//
// - Names use [a-z0-9] with single "-" or "_" separators: no dot inside a name,
//   so ".", ".." and hidden files cannot be written; no empty segment ("//").
// - Everything else is refused, notably: remote URLs, "//host" and "scheme:" forms,
//   backslashes, control characters, "%" (so no encoded sequence), "?" and "#"
//   (no query string, no fragment), upper-case letters and extensions, SVG, and
//   any extension outside the list.
// - Length is bounded, and so is the depth, to keep the value reviewable.
//
// next.config.ts restricts the image optimiser to the same prefix (localPatterns
// "/media/**", no query string); the two protections are separate: this function
// guards what the components render, the optimiser configuration guards the
// /_next/image endpoint, which can also be requested directly.

export const MEDIA_PREFIX = "/media/";

// Formats the optimiser can serve as raster images. SVG is deliberately absent.
export const ALLOWED_MEDIA_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;

export const MAX_MEDIA_DESTINATION_LENGTH = 200;
export const MAX_MEDIA_DIRECTORY_DEPTH = 4;

const NAME = "[a-z0-9]+(?:[-_][a-z0-9]+)*";
const MEDIA_DESTINATION = new RegExp(
  `^/media/(?:${NAME}/)*${NAME}\\.(?:${ALLOWED_MEDIA_EXTENSIONS.join("|")})$`,
);

// Why a destination was refused. Diagnostic only: it never repeats the value, so it
// is safe to log, and it does not take part in the decision.
export type MediaRefusalReason =
  | "not-a-string"
  | "outside-media-prefix"
  | "unsupported-format"
  | "invalid-path";

export type MediaDestinationResult =
  { ok: true; src: string } | { ok: false; reason: MediaRefusalReason };

export function checkMediaDestination(
  destination: unknown,
): MediaDestinationResult {
  if (typeof destination !== "string")
    return { ok: false, reason: "not-a-string" };
  if (isAllowed(destination)) return { ok: true, src: destination };
  return { ok: false, reason: refusalReason(destination) };
}

function isAllowed(destination: string): boolean {
  if (destination.length > MAX_MEDIA_DESTINATION_LENGTH) return false;
  if (!MEDIA_DESTINATION.test(destination)) return false;
  // "/media/" + directories + file: the directory count is the slash count minus 2.
  return destination.split("/").length - 3 <= MAX_MEDIA_DIRECTORY_DEPTH;
}

function refusalReason(destination: string): MediaRefusalReason {
  if (!destination.startsWith(MEDIA_PREFIX)) return "outside-media-prefix";
  const lastDot = destination.lastIndexOf(".");
  const extension = lastDot === -1 ? "" : destination.slice(lastDot + 1);
  const known: readonly string[] = ALLOWED_MEDIA_EXTENSIONS;
  if (!known.includes(extension)) return "unsupported-format";
  return "invalid-path";
}

// --- Dimensions -----------------------------------------------------------------

// Largest side accepted, a sanity bound against absurd metadata.
export const MAX_IMAGE_SIDE = 20000;

export type ImageDimensions =
  // Both sides are positive integers: the original proportions are known.
  | { kind: "known"; width: number; height: number }
  // Both sides are null: normal, the schema allows it (D03 does not require them).
  | { kind: "unknown" }
  // One side missing, or a value that is not a plausible pixel size: a metadata
  // anomaly. These values are never passed on to the image component.
  | { kind: "invalid" };

function isPixelSize(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_IMAGE_SIDE
  );
}

export function checkImageDimensions(
  width: unknown,
  height: unknown,
): ImageDimensions {
  if (width === null && height === null) return { kind: "unknown" };
  if (isPixelSize(width) && isPixelSize(height))
    return { kind: "known", width, height };
  return { kind: "invalid" };
}
