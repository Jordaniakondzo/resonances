"use client";

import { useEffect, useRef } from "react";

import styles from "./error.module.css";

// Root error boundary (T4-P2-D02). This is the only Client Component allowed under
// src/app/: Next.js requires error boundaries to run in the browser.
//
// It deliberately imports no service, no repository and no data code, and it never
// renders `error.message` or `error.digest`: a technical failure (database down,
// misconfiguration) must stay invisible to visitors. A missing page is a different
// case, handled by not-found.tsx (HTTP 404).
export default function ErrorBoundary({ retry }: { retry: () => void }) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Move focus to the heading so keyboard and screen-reader users land on the message
  // instead of on a page whose content has just been replaced.
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="titre-erreur" className={styles.block}>
      <h1
        id="titre-erreur"
        ref={titleRef}
        tabIndex={-1}
        className={styles.title}
      >
        Un problème est survenu
      </h1>
      <p>
        Le contenu n’a pas pu être chargé pour le moment. Vous pouvez réessayer
        dans un instant.
      </p>
      <p>
        <button type="button" className={styles.retry} onClick={() => retry()}>
          Réessayer
        </button>
      </p>
    </section>
  );
}
