import type { ReactNode } from "react";

import { renderMarkdownSection } from "../../markdown/render-section";
import { reportAnomaly, type SectionName } from "../anomalies";
import styles from "./PublicationSections.module.css";

// THE integration point between the Publication page and the Markdown renderer
// (T4-P3/S2 facade). Everything that turns the four editorial fields into HTML goes
// through buildSections() below, so T4-S2-H01 (robustness of the renderer against
// extreme nesting, S2-R01) has exactly one place to examine on the page side.
//
// Rules (S3 contract section 6):
// - only the public facade renderMarkdownSection is used, one call per section, never
//   on a concatenation of sections; no second parser, no raw-HTML injection;
// - the page, not the renderer, produces the four H2 headings;
// - a renderer exception is NOT caught here: an internal failure is not a normal
//   neutralisation diagnostic, it must reach the error boundary (nor is S2-R01 hidden);
// - neutralisation diagnostics are logged in a minimal form (code and line only,
//   never the editorial text) and do not change the safe output.

export interface SectionFields {
  slug: string;
  observation: string | null;
  evocation: string | null;
  reflection: string | null;
  openQuestion: string | null;
}

export const SECTION_UNAVAILABLE = "Cette section n'est pas disponible.";

interface BuiltSection {
  name: SectionName;
  heading: string;
  // null when nothing can be shown: the neutral message is displayed instead.
  content: ReactNode;
}

function buildSection(
  slug: string,
  name: SectionName,
  heading: string,
  markdown: string | null,
): BuiltSection {
  const rendered = renderMarkdownSection(markdown);
  for (const issue of rendered.issues) {
    reportAnomaly("section-neutralised", {
      slug,
      section: name,
      code: issue.code,
      line: issue.line,
    });
  }
  if (rendered.content === null) {
    // Absent or blank source, or a source with nothing left after neutralisation.
    reportAnomaly("section-missing", {
      slug,
      section: name,
      reason: markdown === null || markdown.trim() === "" ? "blank" : "emptied",
    });
  }
  return { name, heading, content: rendered.content };
}

// Four separate calls, in the contractual order of the editorial structure.
export function buildSections(fields: SectionFields): BuiltSection[] {
  return [
    buildSection(fields.slug, "observation", "Observation", fields.observation),
    buildSection(fields.slug, "evocation", "Évocation", fields.evocation),
    buildSection(fields.slug, "reflection", "Réflexion", fields.reflection),
    buildSection(
      fields.slug,
      "open-question",
      "Question ouverte",
      fields.openQuestion,
    ),
  ];
}

export function PublicationSections(fields: SectionFields) {
  return (
    <>
      {buildSections(fields).map((section) => {
        const headingId = `section-${section.name}`;
        return (
          <section
            key={section.name}
            aria-labelledby={headingId}
            className={styles.section}
          >
            <h2 id={headingId} className={styles.heading}>
              {section.heading}
            </h2>
            {section.content === null ? (
              <p className={styles.unavailable}>{SECTION_UNAVAILABLE}</p>
            ) : (
              <div className={styles.prose}>{section.content}</div>
            )}
          </section>
        );
      })}
    </>
  );
}
