import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PublicationArticle,
  PublicationPresentationError,
  type PublicationArticleData,
} from "../../src/components/editorial/PublicationArticle";
import { publicationMetadata } from "../../src/components/editorial/publication-metadata";

// Real HTML of the real detail components, with the real S2 renderer, fed with
// synthetic props. Expected values are written by hand per case.

const SECTION_TEXT = {
  observation: "On voit deux tasses.",
  evocation: "Cela *évoque* une **présence**.",
  reflection: "Une réflexion.",
  openQuestion: "Que garde-t-on d'un geste ordinaire ?",
};

function publication(
  overrides: Partial<PublicationArticleData> = {},
): PublicationArticleData {
  return {
    slug: "deux-tasses",
    title: "Deux tasses",
    hook: "Le café du matin",
    publishedAt: new Date("2026-03-14T10:00:00Z"),
    themes: [{ slug: "presence", name: "Présence" }],
    image: {
      url: "/media/s3/deux-tasses.webp",
      alt: "Deux tasses sur une table",
      width: 1600,
      height: 1067,
      caption: "Table de cuisine, au petit matin.",
      credit: {
        author: "Camille Durand",
        source: "Archive de test",
        license: "CC BY 4.0",
      },
    },
    ...SECTION_TEXT,
    ...overrides,
  };
}

function render(data: PublicationArticleData): {
  html: string;
  logs: Array<Record<string, unknown>>;
} {
  const warn = mock.method(console, "warn", () => {});
  try {
    const html = renderToStaticMarkup(
      <PublicationArticle publication={data} />,
    );
    return {
      html,
      logs: warn.mock.calls.map((c) =>
        JSON.parse(String(c.arguments[1] ?? "{}")),
      ),
    };
  } finally {
    warn.mock.restore();
  }
}

const esc = (text: string) => text.replaceAll("'", "&#x27;");

function h2s(html: string): string[] {
  return [...html.matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]!);
}

test("detail: one H1 and four H2 in the editorial order", () => {
  const { html } = render(publication());
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(html, /<h1[^>]*>Deux tasses<\/h1>/);
  assert.deepEqual(h2s(html), [
    "Observation",
    "Évocation",
    "Réflexion",
    "Question ouverte",
  ]);
  // The four sections are <section> elements named by their heading.
  assert.equal(
    (html.match(/<section\b[^>]*aria-labelledby=/g) ?? []).length,
    4,
  );
});

test("detail: blocks appear in the contractual order", () => {
  const { html } = render(publication());
  const order = [
    'href="/galerie"', // back link
    'aria-label="Thèmes"',
    "<h1",
    'class="hook"',
    "Publié le",
    "<figure",
    "<figcaption",
    ">Observation</h2>",
    ">Évocation</h2>",
    ">Réflexion</h2>",
    ">Question ouverte</h2>",
  ];
  let from = -1;
  for (const marker of order) {
    const at = html.indexOf(marker);
    assert.ok(at > from, `${marker} out of order (at ${at}, after ${from})`);
    from = at;
  }
});

test("detail: the four sections are rendered by the S2 renderer, each from its own field", () => {
  const { html } = render(publication());
  assert.ok(html.includes("<p>On voit deux tasses.</p>"));
  assert.ok(
    html.includes("<p>Cela <em>évoque</em> une <strong>présence</strong>.</p>"),
  );
  assert.ok(html.includes("<p>Une réflexion.</p>"));
  assert.ok(html.includes(esc("<p>Que garde-t-on d'un geste ordinaire ?</p>")));
  // Each text sits under its own heading, not in a neighbouring section.
  const sectionOf = (heading: string) => {
    const start = html.indexOf(`>${heading}</h2>`);
    const end = html.indexOf("</section>", start);
    return html.slice(start, end);
  };
  assert.ok(sectionOf("Observation").includes("On voit deux tasses."));
  assert.ok(!sectionOf("Observation").includes("évoque"));
  assert.ok(sectionOf("Évocation").includes("évoque"));
  assert.ok(sectionOf("Réflexion").includes("Une réflexion."));
  assert.ok(sectionOf("Question ouverte").includes("geste ordinaire"));
});

test("detail: Markdown lists, quotes and code blocks are rendered inside the section", () => {
  const { html } = render(
    publication({
      reflection:
        "- un\n- deux\n\n> citation\n\n```\nconst a = 1;\n```\n\nVoir [une page](https://exemple.test/une-adresse-tres-longue).",
    }),
  );
  assert.match(html, /<ul><li>un<\/li><li>deux<\/li><\/ul>/);
  assert.match(html, /<blockquote><p>citation<\/p><\/blockquote>/);
  assert.ok(html.includes("<pre><code>const a = 1;</code></pre>"));
  assert.match(
    html,
    /<a href="https:\/\/exemple\.test\/une-adresse-tres-longue">/,
  );
});

test("detail: HTML and JavaScript-like Markdown content is inert", () => {
  const { html } = render(
    publication({
      observation:
        '<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n[clic](javascript:alert(3)) [data](data:text/html;base64,AAAA) <a href="https://x.test" onclick="x()">a</a>',
      evocation: "![pixel](https://tracker.test/p.gif)",
      reflection:
        '<iframe src="https://x.test"></iframe> <div onmouseover="x()">z</div>',
    }),
  );
  assert.ok(!/<script\b/i.test(html));
  assert.ok(!/<iframe\b/i.test(html));
  assert.ok(!/\sonerror=|\sonclick=|\sonmouseover=/i.test(html));
  assert.ok(!/javascript:/i.test(html));
  assert.ok(!/data:text\/html/i.test(html));
  assert.ok(!html.includes("tracker.test"));
  // Only the media image is an <img>.
  assert.equal((html.match(/<img\b/g) ?? []).length, 1);
});

test("detail: title and hook are escaped text, Markdown syntax stays literal", () => {
  const hostile =
    '<script>alert("x")</script> **gras** _it_ [lien](https://x.test)';
  const { html } = render(publication({ title: hostile, hook: hostile }));
  assert.ok(!html.includes("<script"));
  assert.ok(html.includes("**gras** _it_ [lien](https://x.test)"));
  assert.ok(!/<strong\b/.test(html.split("<figure")[0]!));
  assert.ok(!html.split("<figure")[0]!.includes('<a href="https://x.test"'));
});

test("detail: themes are non-interactive text", () => {
  const { html } = render(
    publication({
      themes: [
        { slug: "presence", name: "Présence" },
        { slug: "dependance", name: "Dépendance" },
      ],
    }),
  );
  assert.match(
    html,
    /<ul class="themes"[^>]*aria-label="Thèmes"><li class="theme">Présence<\/li><li class="theme">Dépendance<\/li><\/ul>/,
  );
  // The only links of the page: the back link.
  assert.deepEqual(
    [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]),
    ["/galerie"],
  );
});

test("detail: the publication date is French, UTC and independent of the machine time zone", () => {
  const cases: Array<[string, string, string]> = [
    ["2026-03-14T10:00:00Z", "2026-03-14T10:00:00.000Z", "14 mars 2026"],
    // 23:30 UTC is already the next day in Paris and the day before in New York:
    // the displayed day is the UTC day.
    ["2026-12-31T23:30:00Z", "2026-12-31T23:30:00.000Z", "31 décembre 2026"],
    ["2026-01-01T00:30:00Z", "2026-01-01T00:30:00.000Z", "1 janvier 2026"],
  ];
  for (const [input, iso, text] of cases) {
    const { html } = render(publication({ publishedAt: new Date(input) }));
    assert.ok(
      html.includes(`<time dateTime="${iso}">${text}</time>`),
      `${input}: ${html.match(/<time[^]*?<\/time>/)?.[0]}`,
    );
  }
});

test("detail: an invalid date shows no date instead of crashing", () => {
  const { html } = render(publication({ publishedAt: new Date("invalid") }));
  assert.ok(!html.includes("<time"));
  assert.ok(!html.includes("Publié le"));
});

test("detail: media, caption and credits are shown as escaped text, never as links", () => {
  const { html } = render(
    publication({
      image: {
        url: "/media/s3/a.webp",
        alt: "Alt",
        width: 100,
        height: 50,
        caption: "<b>Légende</b> https://x.test",
        credit: {
          author: "Auteur <i>x</i>",
          source: "https://source.test/page",
          license: "CC BY-SA " + "très longue ".repeat(20).trim(),
        },
      },
    }),
  );
  assert.match(html, /<figure\b/);
  assert.match(html, /<figcaption\b/);
  assert.ok(html.includes("&lt;b&gt;Légende&lt;/b&gt; https://x.test"));
  assert.ok(
    html.includes("<dt>Auteur</dt><dd>Auteur &lt;i&gt;x&lt;/i&gt;</dd>"),
  );
  assert.ok(html.includes("<dt>Source</dt><dd>https://source.test/page</dd>"));
  assert.ok(html.includes("<dt>Licence</dt>"));
  assert.ok(!html.includes('href="https://source.test'));
  assert.ok(!html.includes('href="https://x.test'));
});

test("detail: missing credit fields are omitted, not invented", () => {
  const { html } = render(
    publication({
      image: {
        url: "/media/s3/a.webp",
        alt: "Alt",
        width: 100,
        height: 50,
        caption: null,
        credit: { author: null, source: "  ", license: "CC0" },
      },
    }),
  );
  assert.ok(html.includes("<dt>Licence</dt><dd>CC0</dd>"));
  assert.ok(!html.includes("<dt>Auteur"));
  assert.ok(!html.includes("<dt>Source"));
  assert.ok(!html.includes('<p class="caption">'));
});

test("detail: credits stay readable when the image is refused or absent", () => {
  const refused = render(
    publication({
      image: {
        url: "https://media.example.test/a.webp",
        alt: "Alt",
        width: 100,
        height: 50,
        caption: "Légende",
        credit: { author: "A", source: "S", license: "L" },
      },
    }),
  ).html;
  assert.match(refused, /Image indisponible/);
  assert.ok(refused.includes("<dt>Auteur</dt><dd>A</dd>"));
  assert.ok(refused.includes("Légende"));
  assert.ok(!refused.includes("media.example.test"));
  assert.equal((refused.match(/<img\b/g) ?? []).length, 0);

  const absent = render(publication({ image: null })).html;
  assert.match(absent, /Image indisponible/);
  assert.ok(!absent.includes("<figcaption"));
});

test("detail: the media is eager, with the original proportions", () => {
  const { html } = render(publication());
  assert.match(html, /<img\b[^>]*loading="eager"/);
  assert.match(html, /<img\b[^>]*\bwidth="1600"/);
});

test("detail: an absent or blank section keeps its H2 and shows the neutral message", () => {
  for (const value of [null, "", "   \n "]) {
    const { html, logs } = render(publication({ reflection: value }));
    assert.deepEqual(h2s(html), [
      "Observation",
      "Évocation",
      "Réflexion",
      "Question ouverte",
    ]);
    const reflection = html.slice(
      html.indexOf(">Réflexion</h2>"),
      html.indexOf("</section>", html.indexOf(">Réflexion</h2>")),
    );
    assert.ok(reflection.includes("Cette section n&#x27;est pas disponible."));
    assert.equal((html.match(/n&#x27;est pas disponible/g) ?? []).length, 1);
    assert.deepEqual(logs, [
      {
        category: "section-missing",
        slug: "deux-tasses",
        section: "reflection",
        reason: "blank",
      },
    ]);
  }
});

test("detail: a section fully neutralised shows the neutral message and a minimal diagnostic", () => {
  const { html, logs } = render(
    publication({ evocation: '<script>alert("secret-text")</script>' }),
  );
  const evocation = html.slice(
    html.indexOf(">Évocation</h2>"),
    html.indexOf("</section>", html.indexOf(">Évocation</h2>")),
  );
  assert.ok(evocation.includes("n&#x27;est pas disponible"));
  assert.ok(!html.includes("<script"));
  // Diagnostic lines hold a code and a line number, never the content.
  assert.ok(logs.length >= 1);
  for (const entry of logs) {
    assert.deepEqual(
      Object.keys(entry)
        .sort()
        .filter(
          (k) =>
            !["category", "slug", "section", "code", "line", "reason"].includes(
              k,
            ),
        ),
      [],
    );
  }
  assert.ok(
    logs.some(
      (l) => l.category === "section-neutralised" && l.code === "HTML_REMOVED",
    ),
  );
  assert.ok(!JSON.stringify(logs).includes("secret-text"));
});

test("detail: a partially neutralised section keeps its safe content", () => {
  const { html, logs } = render(
    publication({
      observation: "Avant <b>gras</b> après.\n\nSecond paragraphe.",
    }),
  );
  assert.ok(html.includes("Second paragraphe."));
  assert.ok(!/<b\b/.test(html));
  assert.ok(
    logs.some(
      (l) =>
        l.category === "section-neutralised" && l.section === "observation",
    ),
  );
});

test("detail: a null or blank title is a controlled presentation error, never a made-up title", () => {
  const warn = mock.method(console, "warn", () => {});
  try {
    for (const title of [null, "", "  \n"]) {
      assert.throws(
        () =>
          renderToStaticMarkup(
            <PublicationArticle publication={publication({ title })} />,
          ),
        (error: unknown) =>
          error instanceof PublicationPresentationError &&
          error.message === "Publication presentation error: missing-title",
      );
    }
  } finally {
    warn.mock.restore();
  }
});

test("detail: a missing or blank hook produces no hook block", () => {
  for (const hook of [null, "", "  "]) {
    const { html } = render(publication({ hook }));
    assert.ok(!html.includes('class="hook"'), JSON.stringify(hook));
  }
});

test("detail: no theme list when there is no theme", () => {
  const { html } = render(publication({ themes: [] }));
  assert.ok(!html.includes("Thèmes"));
});

test("detail: a very long title, hook and credit wrap without being truncated", () => {
  const title = "Titre ".repeat(60).trim();
  const { html } = render(publication({ title, hook: title }));
  assert.ok(html.includes(`>${title}</h1>`));
  assert.ok(!html.includes("…"));
});

// --- Metadata (title and description only, plain text) -------------------------

test("metadata: title and hook are used verbatim, Markdown syntax stays literal", () => {
  assert.deepEqual(
    publicationMetadata({ title: "**Gras** [x](y)", hook: "_it_ <b>x</b>" }),
    { title: "**Gras** [x](y)", description: "_it_ <b>x</b>" },
  );
});

test("metadata: blank fields are left out", () => {
  assert.deepEqual(publicationMetadata({ title: " ", hook: null }), {});
  assert.deepEqual(publicationMetadata({ title: "T", hook: "  " }), {
    title: "T",
  });
});

test("metadata: a missing Publication gets one generic title and nothing else", () => {
  assert.deepEqual(publicationMetadata(null), { title: "Page introuvable" });
});
