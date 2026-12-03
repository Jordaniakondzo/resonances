import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicationArticle } from "../../../components/editorial/PublicationArticle";
import { publicationMetadata } from "../../../components/editorial/publication-metadata";
import { readPublication } from "./read-publication";

// Public Publication page (T4-P3/S3). A thin Server Component over the T2 service.
//
// Always dynamic (S3-D08), like the Gallery: rendered on every request, so a withdrawn
// Publication stops being served on the next request. No generateStaticParams.
export const dynamic = "force-dynamic";

// Next.js 16: route parameters are a Promise.
interface PublicationPageProps {
  params: Promise<{ slug: string }>;
}

// Metadata obeys the same access rule as the page: it comes from the same (memoised)
// read, and a missing Publication yields a generic title only (publicationMetadata).
export async function generateMetadata({
  params,
}: PublicationPageProps): Promise<Metadata> {
  const { slug } = await params;
  return publicationMetadata(await readPublication(slug));
}

export default async function PublicationPage({
  params,
}: PublicationPageProps) {
  const { slug } = await params;
  // null covers every case a visitor must not tell apart: unknown or malformed slug,
  // draft, scheduled, archived (withdrawn), locale not served. A read error is not
  // null: it throws PublicReadError and reaches the error boundary (not a 404).
  const publication = await readPublication(slug);
  if (publication === null) notFound();
  return <PublicationArticle publication={publication} />;
}
