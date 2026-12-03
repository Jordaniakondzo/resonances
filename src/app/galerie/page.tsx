import type { Metadata } from "next";

import {
  GALLERY_INTRO,
  GALLERY_PAGE_SIZE,
  GalleryView,
} from "../../components/gallery/GalleryView";
import {
  DEFAULT_LOCALE,
  listPublications,
} from "../../services/public-publications";
import { sanitizePublicRead } from "./sanitize-public-read";

// Public Gallery (T4-P3/S3). A thin Server Component: it reads through the T2 public
// service, the only read path, and hands the result to the presentation component.
//
// Always dynamic (S3-D08): the page is rendered on every request, so an editorial
// withdrawal is never hidden behind a page built earlier. No static generation, no
// persistent data cache, no revalidation. It is also what lets `next build` succeed
// without a PostgreSQL connection: nothing is read at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Galerie",
  description: GALLERY_INTRO,
};

export default async function GalleryPage() {
  // The locale is passed explicitly and is the same constant as the detail page, so
  // both pages serve the same locale by construction. The service applies its own
  // ordering and the limit; nothing is re-sorted, filtered or topped up here.
  // A PublicReadError is replaced, at this call only, by a generic error without cause
  // (sanitizePublicRead, S3-F07) and then reaches the error boundary (src/app/error.tsx).
  const publications = await sanitizePublicRead(() =>
    listPublications({ locale: DEFAULT_LOCALE, limit: GALLERY_PAGE_SIZE }),
  );
  return <GalleryView publications={publications} />;
}
