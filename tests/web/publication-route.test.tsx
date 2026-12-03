import assert from "node:assert/strict";
import { test } from "node:test";
import PublicationPage, {
  dynamic,
  generateMetadata,
} from "../../src/app/galerie/[slug]/page";
import { dynamic as galleryDynamic } from "../../src/app/galerie/page";

// Route-level checks that need no PostgreSQL. The T2 service answers null for a
// malformed slug BEFORE touching the database (src/services/public-publications.ts),
// so the "absence" path of the real route can be exercised here. Anything that needs
// a real read (visibility, order, withdrawal) is S4, with the dedicated cluster.

const MALFORMED = ["INVALID", "a_b", "-x", "x-", "a--b", "../etc", "a b", ""];

test("route: both public pages are dynamic", () => {
  assert.equal(dynamic, "force-dynamic");
  assert.equal(galleryDynamic, "force-dynamic");
});

test("route: a malformed slug is a Next.js not-found, not an error", async () => {
  for (const slug of MALFORMED) {
    await assert.rejects(
      PublicationPage({ params: Promise.resolve({ slug }) }),
      (error: unknown) => {
        const digest = (error as { digest?: unknown }).digest;
        // Next.js's not-found signal (HTTP 404 fallback), not a PublicReadError.
        return typeof digest === "string" && /404/.test(digest);
      },
      JSON.stringify(slug),
    );
  }
});

test("route: metadata for an absent Publication is generic and never echoes the slug", async () => {
  for (const slug of MALFORMED) {
    const metadata = await generateMetadata({
      params: Promise.resolve({ slug }),
    });
    assert.deepEqual(metadata, { title: "Page introuvable" });
  }
});
