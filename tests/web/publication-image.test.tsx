import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PublicationImage,
  type PublicationImageData,
} from "../../src/components/media/PublicationImage";

// Assertions here are on the HTML that is really produced (static server rendering
// of the real component with the real next/image). Expected outcomes are written
// by hand per case; the guard function is not called to decide them.
//
// Limit: next/image renders here with Next.js's default image configuration, not
// with next.config.ts. That configuration is checked separately (media-policy test)
// and against a real local server (C6).

const OK: PublicationImageData = {
  url: "/media/deux-tasses-1600.webp",
  alt: "Deux tasses posées sur une table de bois",
  width: 1600,
  height: 1067,
};

function render(
  image: PublicationImageData | null,
  variant: "card" | "detail" = "card",
  aboveTheFold = false,
): { html: string; logs: string[] } {
  const warn = mock.method(console, "warn", () => {});
  try {
    const html = renderToStaticMarkup(
      <PublicationImage
        image={image}
        variant={variant}
        slug="deux-tasses"
        sizes="(min-width: 1024px) 33vw, 100vw"
        aboveTheFold={aboveTheFold}
      />,
    );
    const logs = warn.mock.calls.map((call) => call.arguments.join(" "));
    return { html, logs };
  } finally {
    warn.mock.restore();
  }
}

function imgTags(html: string): string[] {
  return html.match(/<img\b[^>]*>/g) ?? [];
}

test("image: an allowed local destination renders an optimised <img> with its alt", () => {
  const { html, logs } = render(OK);
  const tags = imgTags(html);
  assert.equal(tags.length, 1);
  assert.match(tags[0]!, /alt="Deux tasses posées sur une table de bois"/);
  // Every candidate URL goes through the optimiser, for the same local file.
  const urls = [...html.matchAll(/\/_next\/image\?url=([^&"]+)/g)].map(
    (m) => m[1],
  );
  assert.ok(urls.length > 0);
  assert.ok(urls.every((u) => u === "%2Fmedia%2Fdeux-tasses-1600.webp"));
  assert.match(html, /data-media-state="ok"/);
  assert.deepEqual(logs, []);
});

test("image: nothing loads for a refused destination, and the value is never printed", () => {
  const refused = [
    "https://media.example.test/t3/web/deux-tasses-1600.webp",
    "//media.example.test/a.webp",
    "/media/../secret.webp",
    "/media/a.svg",
    "/media/a.webp?w=1",
    "/media/a.webp#x",
    "/media/%2e%2e/a.webp",
    "/media/a\\b.webp",
    "/media/a\u0000.webp",
    "data:image/webp;base64,AAAA",
    "blob:https://example.test/1",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "/images/a.webp",
    "/media/a.gif",
    "/media/A.WEBP",
    "",
    "   ",
  ];
  for (const url of refused) {
    for (const variant of ["card", "detail"] as const) {
      const { html, logs } = render({ ...OK, url }, variant);
      const label = `${variant} ${JSON.stringify(url)}`;
      assert.equal(imgTags(html).length, 0, label);
      assert.ok(
        !/srcset|_next\/image|<link|<source|<picture/i.test(html),
        label,
      );
      assert.match(html, /Image indisponible/, label);
      assert.match(html, /data-media-state="refused"/, label);
      // The destination appears in neither the markup nor the log line.
      if (url.trim() !== "") {
        assert.ok(!html.includes(url), `markup leaks ${label}`);
        assert.ok(
          !logs.some((line) => line.includes(url)),
          `log leaks ${label}`,
        );
      }
      assert.equal(logs.length, 1, label);
      assert.match(logs[0]!, /"category":"media-destination-refused"/);
    }
  }
});

test("image: absent media gives the neutral frame, distinct from a refusal", () => {
  for (const image of [null, { ...OK, url: null }]) {
    const { html, logs } = render(image);
    assert.equal(imgTags(html).length, 0);
    assert.match(html, /Image indisponible/);
    assert.match(html, /data-media-state="absent"/);
    assert.equal(logs.length, 1);
    assert.match(logs[0]!, /"category":"media-absent"/);
  }
});

test("image: a null, empty or blank alt text never renders an image", () => {
  for (const alt of [null, "", "   ", "\t\n"]) {
    const { html, logs } = render({ ...OK, alt });
    assert.equal(imgTags(html).length, 0, JSON.stringify(alt));
    assert.match(html, /Image indisponible/);
    assert.match(html, /data-media-state="invalid-alt"/);
    assert.match(logs[0]!, /"category":"media-alt-invalid"/);
  }
});

test("image: every rendered <img> carries a non-blank alt, in every layout", () => {
  const cases: Array<[PublicationImageData, "card" | "detail"]> = [
    [OK, "card"],
    [OK, "detail"],
    [{ ...OK, width: null, height: null }, "card"],
    [{ ...OK, width: null, height: null }, "detail"],
    [{ ...OK, width: 0, height: 10 }, "detail"],
  ];
  for (const [image, variant] of cases) {
    const { html } = render(image, variant);
    const tags = imgTags(html);
    assert.equal(tags.length, 1);
    const alt = /\balt="([^"]*)"/.exec(tags[0]!);
    assert.ok(alt && alt[1]!.trim() !== "");
  }
});

test("image: the card always uses the 3:2 reserved frame and fills it", () => {
  const { html } = render(OK, "card");
  assert.match(html, /class="cardFrame"/);
  assert.match(html, /data-nimg="fill"/);
  // No intrinsic size attribute and no inline ratio on a card image.
  assert.ok(!/\bwidth="\d+"/.test(html));
  assert.ok(!/aspect-ratio/.test(html));
});

test("image: the detail keeps the original proportions through width and height", () => {
  const { html } = render(OK, "detail");
  assert.match(html, /<img\b[^>]*\bwidth="1600"/);
  assert.match(html, /<img\b[^>]*\bheight="1067"/);
  assert.match(html, /class="natural"/);
});

test("image: without dimensions the detail uses the reserved frame, uncropped", () => {
  const { html, logs } = render({ ...OK, width: null, height: null }, "detail");
  assert.match(html, /class="reservedFrame"/);
  assert.match(html, /class="contain"/);
  assert.match(html, /data-nimg="fill"/);
  assert.match(html, /data-media-state="ok"/);
  // Absent dimensions are normal (nullable in the schema): not an anomaly.
  assert.deepEqual(logs, []);
});

test("image: inconsistent dimensions are never passed to the image, and are logged", () => {
  const invalid: Array<[number | null, number | null]> = [
    [1600, null],
    [null, 1067],
    [0, 1067],
    [-5, 10],
    [1.5, 2],
    [Number.NaN, 5],
  ];
  for (const [width, height] of invalid) {
    const { html, logs } = render({ ...OK, width, height }, "detail");
    assert.equal(imgTags(html).length, 1, `${width} x ${height}`);
    assert.ok(!/\bwidth="/.test(imgTags(html)[0]!), `${width} x ${height}`);
    assert.match(html, /data-media-state="invalid-dimensions"/);
    assert.match(logs[0]!, /"category":"media-dimensions-invalid"/);
  }
});

test("image: the detail placeholder keeps the original proportions when they are valid", () => {
  const { html } = render({ ...OK, url: "https://x.test/a.webp" }, "detail");
  assert.match(html, /style="aspect-ratio:1600 \/ 1067"/);
  // Invalid dimensions must not reach an inline style.
  const bad = render(
    { ...OK, url: "https://x.test/a.webp", width: -1, height: 10 },
    "detail",
  );
  assert.ok(!/aspect-ratio/.test(bad.html));
});

test("image: only an above-the-fold image is eager with high priority", () => {
  const lazy = render(OK, "card", false).html;
  assert.match(lazy, /loading="lazy"/);
  assert.ok(!/fetchPriority/i.test(lazy));
  const eager = render(OK, "card", true).html;
  assert.match(eager, /loading="eager"/);
  assert.match(eager, /fetchPriority="high"/);
});

test("image: log lines contain structural fields only", () => {
  const { logs } = render({ ...OK, url: "https://secret.example.test/x.webp" });
  assert.equal(logs.length, 1);
  const payload = JSON.parse(logs[0]!.replace("[resonances:anomaly] ", ""));
  assert.deepEqual(payload, {
    category: "media-destination-refused",
    slug: "deux-tasses",
    reason: "outside-media-prefix",
  });
});
