import Link from "next/link";

import { reportAnomaly } from "../anomalies";
import {
  PublicationImage,
  type PublicationImageData,
} from "../media/PublicationImage";
import styles from "./PublicationArticle.module.css";
import { PublicationSections } from "./PublicationSections";

// The Publication detail page body (T4-P3/S3, S3-D05). A Server Component receiving
// plain props, with the contractual order:
//   back link, themes, H1, hook, date, media, caption and credits, then the four
//   sections (Observation, Évocation, Réflexion, Question ouverte).
//
// Title and hook are React text: escaped, never parsed as Markdown (S3-D06). Credit
// values are text too and are never turned into links. Nothing is invented: a field
// that is absent is simply not shown.

export interface PublicationArticleData {
  slug: string;
  title: string | null;
  hook: string | null;
  publishedAt: Date;
  themes: ReadonlyArray<{ slug: string; name: string }>;
  image:
    | (PublicationImageData & {
        caption: string | null;
        credit: {
          author: string | null;
          source: string | null;
          license: string | null;
        };
      })
    | null;
  observation: string | null;
  evocation: string | null;
  reflection: string | null;
  openQuestion: string | null;
}

// A Publication without a usable title cannot be shown honestly: inventing a heading
// would present text the editors never wrote. It is a controlled presentation error,
// not a "not found" (the Publication exists): it reaches the error boundary, and the
// log line carries the slug and a category only.
export class PublicationPresentationError extends Error {
  constructor(category: "missing-title") {
    super(`Publication presentation error: ${category}`);
    this.name = "PublicationPresentationError";
  }
}

// Deterministic French date: fixed locale and explicit UTC time zone, so the output
// does not depend on the server's or the visitor's settings.
const DATE_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function isPresent(text: string | null | undefined): text is string {
  return typeof text === "string" && text.trim() !== "";
}

// Detail image sizes: the media column is at most the page width (1360px) minus the
// gutters.
const DETAIL_IMAGE_SIZES = "(min-width: 1440px) 1280px, 100vw";

export function PublicationArticle({
  publication,
}: {
  publication: PublicationArticleData;
}) {
  const { slug, title, hook, publishedAt, themes, image } = publication;
  if (!isPresent(title)) {
    reportAnomaly("title-missing", { slug });
    throw new PublicationPresentationError("missing-title");
  }

  const dateIsValid = !Number.isNaN(publishedAt.getTime());
  // Only the credit fields that exist are listed; none is invented or linked.
  const credits: Array<{ label: string; value: string }> = [];
  if (image) {
    const candidates = [
      { label: "Auteur", value: image.credit.author },
      { label: "Source", value: image.credit.source },
      { label: "Licence", value: image.credit.license },
    ];
    for (const { label, value } of candidates) {
      if (isPresent(value)) credits.push({ label, value });
    }
  }
  const caption = image && isPresent(image.caption) ? image.caption : null;

  return (
    <div className={styles.page}>
      <nav aria-label="Retour" className={styles.back}>
        <Link href="/galerie" prefetch={false}>
          <span aria-hidden="true">← </span>Retour à la Galerie
        </Link>
      </nav>

      <article className={styles.article}>
        <header className={styles.header}>
          {themes.length > 0 ? (
            <ul className={styles.themes} role="list" aria-label="Thèmes">
              {themes.map((theme) => (
                <li key={theme.slug} className={styles.theme}>
                  {theme.name}
                </li>
              ))}
            </ul>
          ) : null}
          <h1 className={styles.title}>{title}</h1>
          {isPresent(hook) ? <p className={styles.hook}>{hook}</p> : null}
          {dateIsValid ? (
            <p className={styles.date}>
              Publié le{" "}
              <time dateTime={publishedAt.toISOString()}>
                {DATE_FORMAT.format(publishedAt)}
              </time>
            </p>
          ) : null}
        </header>

        <figure className={styles.figure}>
          <PublicationImage
            image={image}
            variant="detail"
            slug={slug}
            sizes={DETAIL_IMAGE_SIZES}
            aboveTheFold
          />
          {caption !== null || credits.length > 0 ? (
            <figcaption className={styles.figcaption}>
              {caption !== null ? (
                <p className={styles.caption}>{caption}</p>
              ) : null}
              {credits.length > 0 ? (
                <dl className={styles.credits}>
                  {credits.map(({ label, value }) => (
                    <div key={label} className={styles.credit}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </figcaption>
          ) : null}
        </figure>

        <PublicationSections
          slug={slug}
          observation={publication.observation}
          evocation={publication.evocation}
          reflection={publication.reflection}
          openQuestion={publication.openQuestion}
        />
      </article>
    </div>
  );
}
