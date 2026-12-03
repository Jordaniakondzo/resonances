import Image from "next/image";

import { reportAnomaly } from "../anomalies";
import { checkImageDimensions, checkMediaDestination } from "./media-policy";
import styles from "./PublicationImage.module.css";

// The only place that renders a Publication image (T4-P3/S3, S3-D02 / S3-D03). It
// is a Server Component: no state, no client hook, no network or file access.
//
// Every route to <Image> goes through the checks below, in this order, and each
// failure renders the neutral "Image indisponible" frame instead of any image:
//   1. a media is present;
//   2. its destination passes the positive media policy (nothing is loaded for a
//      refused destination, and the refused value is never printed);
//   3. its alternative text is not null or blank;
//   4. its dimensions are either both valid (proportions kept) or both absent
//      (reserved ratio). Inconsistent dimensions are not passed on.
// The frame keeps a stable ratio in every state, so layout does not jump.
//
// A load failure AFTER validation (for example a missing file) is left to the
// browser's native behaviour: the <img> keeps its alt text. That is qualified in
// the browser (C6), not handled with a Client Component.

export interface PublicationImageData {
  url: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
}

export type PublicationImageVariant = "card" | "detail";

export type MediaState =
  "ok" | "absent" | "refused" | "invalid-alt" | "invalid-dimensions";

interface PublicationImageProps {
  image: PublicationImageData | null;
  variant: PublicationImageVariant;
  // Validated public slug, used only to label anomaly log lines.
  slug: string;
  // Responsive `sizes` attribute, which depends on the layout of the caller.
  sizes: string;
  // True only for an image that is visible without scrolling: it is then loaded
  // eagerly with high fetch priority instead of lazily.
  aboveTheFold?: boolean;
}

const UNAVAILABLE = "Image indisponible";

export function PublicationImage({
  image,
  variant,
  slug,
  sizes,
  aboveTheFold = false,
}: PublicationImageProps) {
  if (image === null || image.url === null) {
    reportAnomaly("media-absent", { slug });
    return <Placeholder state="absent" variant={variant} dimensions={null} />;
  }

  const dimensions = checkImageDimensions(image.width, image.height);
  const knownDimensions = dimensions.kind === "known" ? dimensions : null;

  const destination = checkMediaDestination(image.url);
  if (!destination.ok) {
    reportAnomaly("media-destination-refused", {
      slug,
      reason: destination.reason,
    });
    return (
      <Placeholder
        state="refused"
        variant={variant}
        dimensions={knownDimensions}
      />
    );
  }

  if (typeof image.alt !== "string" || image.alt.trim() === "") {
    reportAnomaly("media-alt-invalid", { slug });
    return (
      <Placeholder
        state="invalid-alt"
        variant={variant}
        dimensions={knownDimensions}
      />
    );
  }

  if (dimensions.kind === "invalid")
    reportAnomaly("media-dimensions-invalid", { slug });

  const loading = aboveTheFold
    ? ({ loading: "eager", fetchPriority: "high" } as const)
    : ({ loading: "lazy" } as const);
  const state: MediaState =
    dimensions.kind === "invalid" ? "invalid-dimensions" : "ok";

  // Intrinsic size known: the browser reserves the original proportions.
  if (variant === "detail" && knownDimensions !== null) {
    return (
      <div className={styles.natural} data-media-state={state}>
        <Image
          src={destination.src}
          alt={image.alt}
          width={knownDimensions.width}
          height={knownDimensions.height}
          sizes={sizes}
          className={styles.naturalImage}
          {...loading}
        />
      </div>
    );
  }

  // Cards always use the approved 3:2 frame; a detail image without trustworthy
  // dimensions falls back to the same reserved frame, uncropped.
  return (
    <div
      className={variant === "card" ? styles.cardFrame : styles.reservedFrame}
      data-media-state={state}
    >
      <Image
        src={destination.src}
        alt={image.alt}
        fill
        sizes={sizes}
        className={variant === "card" ? styles.cover : styles.contain}
        {...loading}
      />
    </div>
  );
}

function Placeholder({
  state,
  variant,
  dimensions,
}: {
  state: Exclude<MediaState, "ok" | "invalid-dimensions">;
  variant: PublicationImageVariant;
  dimensions: { width: number; height: number } | null;
}) {
  // Original proportions at the detail page when they are trustworthy numbers.
  const style =
    variant === "detail" && dimensions !== null
      ? { aspectRatio: `${dimensions.width} / ${dimensions.height}` }
      : undefined;
  return (
    <div
      className={variant === "card" ? styles.cardFrame : styles.reservedFrame}
      style={style}
      data-media-state={state}
    >
      <p className={styles.unavailable}>{UNAVAILABLE}</p>
    </div>
  );
}
