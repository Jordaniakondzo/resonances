import { PublicationCard, type GalleryCardData } from "./PublicationCard";
import styles from "./GalleryView.module.css";

// The Gallery page body (T4-P3/S3, S3-D04): title, approved introduction, an ordered
// list of cards, an explicit empty state and the conditional limit note.
//
// It renders the publications exactly as received: same order, no filtering, no
// re-sorting, no request for more items to guess a total.

// Page size requested from the T2 service (T4/P2). The limit note appears when this
// many items are received.
export const GALLERY_PAGE_SIZE = 24;

export const GALLERY_INTRO =
  "Des images, des textes et des questions ouvertes pour explorer les multiples expressions de l'amour, de la présence et des liens humains.";
export const GALLERY_EMPTY =
  "Aucune publication n'est disponible pour le moment.";
export const GALLERY_LIMIT_NOTE = `Affichage des ${GALLERY_PAGE_SIZE} publications les plus récentes.`;

export function GalleryView({
  publications,
}: {
  publications: ReadonlyArray<GalleryCardData>;
}) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Galerie</h1>
        <p className={styles.intro}>{GALLERY_INTRO}</p>
      </header>

      {publications.length === 0 ? (
        <p className={styles.empty}>{GALLERY_EMPTY}</p>
      ) : (
        // role="list": Safari drops list semantics from a ul styled with list-style: none.
        <ul className={styles.grid} role="list" aria-label="Publications">
          {publications.map((publication, index) => (
            <li key={publication.slug} className={styles.item}>
              {/* Only the first card is considered visible without scrolling: it
                  follows the title and introduction in every layout. Every other
                  image stays lazy. */}
              <PublicationCard
                publication={publication}
                aboveTheFold={index === 0}
              />
            </li>
          ))}
        </ul>
      )}

      {publications.length === GALLERY_PAGE_SIZE ? (
        <p className={styles.limitNote}>{GALLERY_LIMIT_NOTE}</p>
      ) : null}
    </div>
  );
}
