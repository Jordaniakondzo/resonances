import type { Metadata } from "next";

// Page metadata of a Publication (T4-P3/S3, S3-D05 / S3-D08): title and description
// only. Both are plain text taken verbatim from the title and the hook: Markdown
// characters stay literal (S3-D06) and Next.js escapes them when it writes the tags.
// No Open Graph, no canonical, no sitemap: not required by T4.
//
// A missing Publication (unknown, malformed, draft, scheduled, withdrawn) gets one
// generic title that depends on nothing about the requested slug, so metadata never
// reveals whether a Publication exists.

export function publicationMetadata(
  publication: { title: string | null; hook: string | null } | null,
): Metadata {
  if (publication === null) return { title: "Page introuvable" };
  const title = publication.title?.trim();
  const hook = publication.hook?.trim();
  return {
    ...(title ? { title } : {}),
    ...(hook ? { description: hook } : {}),
  };
}
