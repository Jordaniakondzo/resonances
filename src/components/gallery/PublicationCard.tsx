import Link from "next/link";

import { reportAnomaly } from "../anomalies";
import {
  PublicationImage,
  type PublicationImageData,
} from "../media/PublicationImage";
import styles from "./PublicationCard.module.css";

// One Gallery card (T4-P3/S3, S3-D04). A Server Component that receives plain
// props: it never reads data and imports nothing from the T2 service (the props are
// declared here, minimally, and the route's call proves they fit the T2 result).
//
// The title is the card's single link: no nested links, no date, no truncation.
// Title, hook and theme names are rendered as React text, so they are escaped and
// never interpreted as Markdown or HTML (S3-D06).

export interface GalleryCardData {
  slug: string;
  title: string | null;
  hook: string | null;
  image: PublicationImageData | null;
  themes: ReadonlyArray<{ slug: string; name: string }>;
}

export const UNTITLED_PUBLICATION = "Publication sans titre";

// A card is never dropped because of a defective title: it keeps its slug, its
// position and its link, and shows the neutral title instead.
export function cardTitle(title: string | null, slug: string): string {
  if (title === null || title.trim() === "") {
    reportAnomaly("title-missing", { slug });
    return UNTITLED_PUBLICATION;
  }
  return title;
}

// Sizes follow the grid: 1 column under 40rem, 2 up to 64rem, then 3 columns capped
// by the 1360px page width.
const CARD_IMAGE_SIZES =
  "(min-width: 1440px) 440px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";

export function PublicationCard({
  publication,
  aboveTheFold,
}: {
  publication: GalleryCardData;
  // Only the first card is treated as visible without scrolling (see GalleryView).
  aboveTheFold: boolean;
}) {
  const { slug, hook, image, themes } = publication;
  const hasHook = hook !== null && hook.trim() !== "";
  return (
    <article className={styles.card}>
      <PublicationImage
        image={image}
        variant="card"
        slug={slug}
        sizes={CARD_IMAGE_SIZES}
        aboveTheFold={aboveTheFold}
      />
      <div className={styles.body}>
        <h2 className={styles.title}>
          {/* prefetch off: a visitor never loads a Publication before choosing it. */}
          <Link href={`/galerie/${slug}`} prefetch={false}>
            {cardTitle(publication.title, slug)}
          </Link>
        </h2>
        {hasHook ? <p className={styles.hook}>{hook}</p> : null}
        {themes.length > 0 ? (
          <ul className={styles.themes} role="list" aria-label="Thèmes">
            {themes.map((theme) => (
              <li key={theme.slug} className={styles.theme}>
                {theme.name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
