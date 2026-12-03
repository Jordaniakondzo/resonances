import { cache } from "react";

import {
  DEFAULT_LOCALE,
  getPublicationBySlug,
} from "../../../services/public-publications";
import { sanitizePublicRead } from "../sanitize-public-read";

// File extension note: this helper is .tsx on purpose. The root tsconfig (NodeNext)
// compiles every src/**/*.ts file and would demand ".js" import specifiers, which
// Turbopack cannot resolve without a new alias. Under src/app the Web program
// (tsconfig.web.json, Bundler resolution) is the one that owns the typing.
//
// Reads one Publication through the T2 public service, memoised for the duration of
// ONE request only.
//
// Why: generateMetadata and the page both need the same Publication. Without this
// they would query PostgreSQL twice per request, and the two reads could even
// disagree if the Publication were withdrawn between them (title from one state, body
// from another). React's cache() makes both calls share the same promise.
//
// What it is not: a data cache. React's cache() is scoped to a single server render
// and is thrown away with it; nothing is stored across requests, so an editorial
// withdrawal is visible on the very next request. It adds no Next.js cache
// (no unstable_cache, no "use cache", no revalidation).
//
// The locale is the same constant the Gallery passes, so both pages serve one locale.
// A rejected read (PublicReadError) is memoised too and stays an error: it is not
// turned into "not found". The error is sanitised BEFORE it is memoised (S3-F07): both
// generateMetadata and the page then see the same generic error, which has no cause.
export const readPublication = cache((slug: string) =>
  sanitizePublicRead(() =>
    getPublicationBySlug(slug, { locale: DEFAULT_LOCALE }),
  ),
);
