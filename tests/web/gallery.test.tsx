import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { GalleryView } from "../../src/components/gallery/GalleryView";
import type { GalleryCardData } from "../../src/components/gallery/PublicationCard";

// Real HTML of the real Gallery components, fed with synthetic props. A synthetic
// ordered series proves that the order RECEIVED is preserved; it says nothing about
// the SQL order (that belongs to S4, with PostgreSQL).

const IMAGE = {
  url: "/media/s3/a.webp",
  alt: "Deux tasses sur une table",
  width: 1600,
  height: 1067,
};

function card(
  slug: string,
  overrides: Partial<GalleryCardData> = {},
): GalleryCardData {
  return {
    slug,
    title: `Titre ${slug}`,
    hook: `Accroche ${slug}`,
    image: IMAGE,
    themes: [{ slug: "presence", name: "Présence" }],
    ...overrides,
  };
}

function render(publications: GalleryCardData[]): {
  html: string;
  logs: string[];
} {
  const warn = mock.method(console, "warn", () => {});
  try {
    const html = renderToStaticMarkup(
      <GalleryView publications={publications} />,
    );
    return { html, logs: warn.mock.calls.map((c) => c.arguments.join(" ")) };
  } finally {
    warn.mock.restore();
  }
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]!);
}

// React escapes the apostrophe in text content: expected HTML uses the entity.
const esc = (text: string) => text.replaceAll("'", "&#x27;");

const LIMIT_NOTE = "Affichage des 24 publications les plus récentes.";
const EMPTY_TEXT = "Aucune publication n'est disponible pour le moment.";
const INTRO =
  "Des images, des textes et des questions ouvertes pour explorer les multiples expressions de l'amour, de la présence et des liens humains.";

test("gallery: one H1 « Galerie », the approved introduction, no other H1", () => {
  const { html } = render([card("a")]);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(html, /<h1[^>]*>Galerie<\/h1>/);
  assert.ok(html.includes(`<p class="intro">${esc(INTRO)}</p>`));
});

test("gallery: an empty list shows the explicit empty state and no list", () => {
  const { html } = render([]);
  assert.ok(html.includes(esc(EMPTY_TEXT)));
  assert.ok(!/<ul\b/.test(html));
  assert.ok(!html.includes(LIMIT_NOTE));
});

test("gallery: a nominal card shows image, title link, hook and non-interactive themes", () => {
  const { html, logs } = render([
    card("deux-tasses", {
      title: "Deux tasses",
      hook: "Le café du matin",
      themes: [
        { slug: "presence", name: "Présence" },
        { slug: "quotidien", name: "Quotidien" },
      ],
    }),
  ]);
  assert.match(html, /<article\b/);
  assert.match(html, /<img\b[^>]*alt="Deux tasses sur une table"/);
  assert.match(
    html,
    /<h2[^>]*><a\b[^>]*href="\/galerie\/deux-tasses"[^>]*>Deux tasses<\/a><\/h2>/,
  );
  assert.match(html, /<p class="hook">Le café du matin<\/p>/);
  assert.match(
    html,
    /<ul class="themes"[^>]*aria-label="Thèmes"><li class="theme">Présence<\/li><li class="theme">Quotidien<\/li><\/ul>/,
  );
  // The title link is the only link of the card: themes are plain text.
  assert.deepEqual(hrefs(html), ["/galerie/deux-tasses"]);
  assert.deepEqual(logs, []);
});

test("gallery: cards keep the received order, which is deliberately not sorted", () => {
  const slugs = ["zeta", "alpha", "mu", "beta", "omega", "gamma"];
  const { html } = render(slugs.map((s) => card(s)));
  assert.deepEqual(
    hrefs(html),
    slugs.map((s) => `/galerie/${s}`),
  );
  const titles = [...html.matchAll(/<h2[^>]*><a[^>]*>([^<]*)<\/a>/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(
    titles,
    slugs.map((s) => `Titre ${s}`),
  );
});

test("gallery: exactly 24 cards show the limit note, fewer do not", () => {
  const slugs = Array.from({ length: 24 }, (_, i) => `pub-${i + 1}`);
  const full = render(slugs.map((s) => card(s)));
  assert.equal((full.html.match(/<article\b/g) ?? []).length, 24);
  assert.equal(full.html.split(LIMIT_NOTE).length - 1, 1);
  assert.deepEqual(
    hrefs(full.html),
    slugs.map((s) => `/galerie/${s}`),
  );

  const partial = render(slugs.slice(0, 23).map((s) => card(s)));
  assert.equal((partial.html.match(/<article\b/g) ?? []).length, 23);
  assert.ok(!partial.html.includes(LIMIT_NOTE));
});

// S3-R1 / S3-F10. T2 never returns more than the requested limit, so 25 items are not a
// nominal case: this only pins the component's behaviour outside its nominal path. The
// note says "the 24 most recent", which is false for any other count, and the component
// neither truncates nor reorders what it receives.
test("gallery: the limit note appears for 24 only, not for 23 nor for 25", () => {
  const slugsOf = (count: number) =>
    Array.from({ length: count }, (_, i) => `pub-${i + 1}`);

  for (const count of [23, 24, 25]) {
    const slugs = slugsOf(count);
    const { html } = render(slugs.map((s) => card(s)));
    assert.equal(
      html.split(LIMIT_NOTE).length - 1,
      count === 24 ? 1 : 0,
      `note for ${count} items`,
    );
    assert.equal((html.match(/<article\b/g) ?? []).length, count);
    assert.deepEqual(
      hrefs(html),
      slugs.map((s) => `/galerie/${s}`),
    );
  }
});

test("gallery: a blank or null title keeps the card, its slug, position and link", () => {
  const { html, logs } = render([
    card("avant"),
    card("sans-titre", { title: null }),
    card("blanc", { title: "  \t " }),
    card("apres"),
  ]);
  assert.deepEqual(hrefs(html), [
    "/galerie/avant",
    "/galerie/sans-titre",
    "/galerie/blanc",
    "/galerie/apres",
  ]);
  assert.equal(html.split("Publication sans titre").length - 1, 2);
  assert.equal((html.match(/<article\b/g) ?? []).length, 4);
  assert.deepEqual(
    logs.map((l) => JSON.parse(l.replace("[resonances:anomaly] ", ""))),
    [
      { category: "title-missing", slug: "sans-titre" },
      { category: "title-missing", slug: "blanc" },
    ],
  );
});

test("gallery: a missing or blank hook produces no hook block", () => {
  for (const hook of [null, "", "   "]) {
    const { html } = render([card("a", { hook })]);
    assert.ok(!html.includes('class="hook"'), JSON.stringify(hook));
  }
});

test("gallery: a card without themes has no theme list", () => {
  const { html } = render([card("a", { themes: [] })]);
  assert.ok(!html.includes("Thèmes"));
});

test("gallery: long title and hook are kept whole, not truncated", () => {
  const title = "Un titre très long ".repeat(30).trim();
  const hook = "Une accroche très longue ".repeat(40).trim();
  const { html } = render([card("a", { title, hook })]);
  assert.ok(html.includes(`>${title}</a>`));
  assert.ok(html.includes(`<p class="hook">${hook}</p>`));
  assert.ok(!html.includes("…"));
});

test("gallery: title, hook and theme names are escaped text, never markup", () => {
  const hostile = '<script>alert("x")</script> **gras** [lien](https://x.test)';
  const { html } = render([
    card("a", {
      title: hostile,
      hook: hostile,
      themes: [{ slug: "t", name: hostile }],
    }),
  ]);
  assert.ok(!html.includes("<script"));
  assert.ok(!/<strong\b|<em\b/.test(html));
  // Markdown syntax stays literal.
  assert.ok(html.includes("**gras** [lien](https://x.test)"));
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  // The Markdown link produced no anchor: only the card link exists.
  assert.deepEqual(hrefs(html), ["/galerie/a"]);
});

test("gallery: allowed, absent and refused media each get their own state", () => {
  const { html } = render([
    card("ok"),
    card("absent", { image: null }),
    card("refuse", {
      image: { ...IMAGE, url: "https://media.example.test/t3/web/a.webp" },
    }),
  ]);
  assert.equal((html.match(/<img\b/g) ?? []).length, 1);
  assert.equal(html.split("Image indisponible").length - 1, 2);
  assert.match(html, /data-media-state="ok"/);
  assert.match(html, /data-media-state="absent"/);
  assert.match(html, /data-media-state="refused"/);
  assert.ok(!html.includes("media.example.test"));
});

test("gallery: only the first image is eager, the others are lazy", () => {
  const { html } = render([card("a"), card("b"), card("c")]);
  const tags = html.match(/<img\b[^>]*>/g) ?? [];
  assert.equal(tags.length, 3);
  assert.match(tags[0]!, /loading="eager"/);
  assert.match(tags[1]!, /loading="lazy"/);
  assert.match(tags[2]!, /loading="lazy"/);
  assert.equal((html.match(/fetchPriority="high"/g) ?? []).length, 2); // <img> + its preload link
});

test("gallery: the list is a semantic list of articles with one H2 per card", () => {
  const { html } = render([card("a"), card("b")]);
  assert.match(html, /<ul class="grid" role="list" aria-label="Publications">/);
  assert.equal((html.match(/<li class="item">/g) ?? []).length, 2);
  assert.equal((html.match(/<h2\b/g) ?? []).length, 2);
  // No Publication link is prefetched.
  assert.ok(!/prefetch/i.test(html));
});

test("gallery: no date is shown in the cards", () => {
  const { html } = render([card("a")]);
  assert.ok(!/<time\b/.test(html));
});
