import assert from "node:assert/strict";
import { test } from "node:test";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { Definition, Link, Paragraph } from "mdast";
import { isAllowedLinkDestination } from "../src/markdown/link-destination.js";
import { parseContent } from "../src/editorial/parse.js";
import { ContentValidationError } from "../src/editorial/types.js";

// C1 (T4-P3/S2): the link-destination rule was moved out of src/editorial/parse.ts
// without any behaviour change. `frozenD03Predicate` is a verbatim copy of the
// condition D03 applied inline at baseline 4b172e3 (it returned true when the URL
// had to be REJECTED). It is frozen on purpose: it is the oracle, not a second
// implementation to maintain. If the shared rule ever changes, it is a new D03
// decision and this oracle must be changed consciously with it.
function frozenD03Predicate(url: string): boolean {
  return (
    /[\u0000-\u0020\u007f\\]/.test(url) ||
    !(
      /^https?:\/\//i.test(url) ||
      /^mailto:/i.test(url) ||
      /^\/(?!\/)/.test(url) ||
      /^#/.test(url)
    )
  );
}

const ALLOWED = [
  "http://exemple.fr",
  "https://exemple.fr/galerie?page=2#haut",
  "HTTPS://EXEMPLE.FR",
  "HtTp://x",
  "https://",
  "mailto:redaction@exemple.fr",
  "MAILTO:x",
  "mailto:",
  "/",
  "/galerie/une-valise",
  "/chemin%20encode",
  "/a//b",
  "#",
  "#ancre",
  "#javascript:inerte",
  "https://exemple.fr/%5C",
  "https://exemple.fr/caf\u00e9",
  "/r\u00e9flexions",
  // Not in the rejected class of the D03 rule: kept exactly as before.
  "https://exemple.fr/a\u00a0b",
  "https://exemple.fr/a\u2028b",
  "https://exemple.fr/a\u0085b",
  "/\u2215\u2215h\u00f4te",
  "https://exemple.fr/&amp;",
];

const REJECTED = [
  "",
  " ",
  "javascript:void(0)",
  "JaVaScRiPt:void(0)",
  "vbscript:x",
  "data:text/plain,x",
  "file:///etc/hosts",
  "ftp://exemple.fr",
  "//exemple.fr",
  "///exemple.fr",
  "galerie",
  "./galerie",
  "../galerie",
  "?q=1",
  "http:/x",
  "http:x",
  "https:",
  "mailto",
  " https://exemple.fr",
  "https://exemple.fr ",
  "https://exemple.fr/a b",
  "https://exemple.fr/a\tb",
  "https://exemple.fr/a\nb",
  "\u0000",
  "/a\u0000",
  "/a\u001f",
  "/a\u007f",
  "java\tscript:x",
  "/\\exemple.fr",
  "/a\\b",
  "https:\\\\exemple.fr",
  "\\\\exemple.fr",
  "#a\\b",
  "#a b",
  // Unicode look-alikes are not the ASCII scheme and stay rejected.
  "javascript\uff1ax",
  "\u200bhttps://exemple.fr",
  "\u00a0https://exemple.fr",
  "\ufeffhttps://exemple.fr",
  "http\u017f://x",
  "\uff0fgalerie",
];

test("C1: allowed destinations stay allowed", () => {
  for (const url of ALLOWED) {
    assert.equal(isAllowedLinkDestination(url), true, JSON.stringify(url));
    assert.equal(frozenD03Predicate(url), false, JSON.stringify(url));
  }
});

test("C1: rejected destinations stay rejected", () => {
  for (const url of REJECTED) {
    assert.equal(isAllowedLinkDestination(url), false, JSON.stringify(url));
    assert.equal(frozenD03Predicate(url), true, JSON.stringify(url));
  }
});

test("C1: the shared rule matches the frozen D03 oracle on every UTF-16 code unit in several positions", () => {
  // Deterministic sweep: all 65,536 code units (lone surrogates included), each
  // placed alone, before and after valid destinations of every allowed form.
  const templates: Array<(c: string) => string> = [
    (c) => c,
    (c) => c + "https://a",
    (c) => "https://a/" + c,
    (c) => "http" + c + "://a",
    (c) => "mailto:" + c,
    (c) => c + "mailto:a",
    (c) => "/" + c,
    (c) => "/" + c + "/a",
    (c) => "#" + c,
    (c) => c + "#a",
  ];
  let checked = 0;
  for (let code = 0; code <= 0xffff; code++) {
    const c = String.fromCharCode(code);
    for (const template of templates) {
      const url = template(c);
      if (isAllowedLinkDestination(url) === frozenD03Predicate(url))
        assert.fail(`divergence for ${JSON.stringify(url)}`);
      checked++;
    }
  }
  assert.equal(checked, 65_536 * templates.length);
});

test("C1: astral characters behave like the frozen oracle", () => {
  for (const url of [
    "https://a/\u{1f497}",
    "/\u{1f497}",
    "\u{1f497}https://a",
    "#\u{10ffff}",
    "mailto:\u{1d400}",
  ]) {
    assert.equal(
      isAllowedLinkDestination(url),
      !frozenD03Predicate(url),
      JSON.stringify(url),
    );
  }
});

// The rule receives the destination after CommonMark decoding by the parser.
function parsedLinkUrl(markdown: string): string {
  const paragraph = fromMarkdown(markdown).children[0] as Paragraph;
  return (paragraph.children[0] as Link).url;
}

test("C1: entities and escapes are decoded by the parser before the rule applies", () => {
  const cases: Array<[string, string, boolean]> = [
    ["[x](javascript&#58;void(0))", "javascript:void(0)", false],
    ["[x](&#x6a;avascript:void(0))", "javascript:void(0)", false],
    ["[x](&#104;ttps://a)", "https://a", true],
    ["[x](/a&#92;b)", "/a\\b", false],
    ["[x](/a\\\\b)", "/a\\b", false],
    ["[x](<https://a b>)", "https://a b", false],
    ["[x](%2Fgalerie)", "%2Fgalerie", false],
    ["[x](/%2F%2Fhote)", "/%2F%2Fhote", true],
    ["[x](&#47;&#47;hote)", "//hote", false],
    ["[x](&#x09;https://a)", "\thttps://a", false],
  ];
  for (const [markdown, url, allowed] of cases) {
    assert.equal(parsedLinkUrl(markdown), url, markdown);
    assert.equal(isAllowedLinkDestination(url), allowed, markdown);
    assert.equal(frozenD03Predicate(url), !allowed, markdown);
  }
  const definition = fromMarkdown("[r]: java&#115;cript:void(0)")
    .children[0] as Definition;
  assert.equal(definition.url, "javascript:void(0)");
  assert.equal(isAllowedLinkDestination(definition.url), false);
});

// D03 end to end: the validator still accepts and rejects exactly the same bodies,
// with the same structured diagnostic. tests/editorial.test.ts is left unchanged.
const id = "8e8e0be8-49a4-4dbc-9a39-35d475f06a82";
function draftPublication(body: string): string {
  return `---\ntype: publication\nid: ${id}\nlocale: fr\nstatus: draft\n---\n${body}`;
}
function d03Outcome(markdown: string): string {
  try {
    parseContent(
      draftPublication(`## Observation\n\n${markdown}`),
      "content/publications/example.md",
    );
    return "accepted";
  } catch (error) {
    if (!(error instanceof ContentValidationError)) throw error;
    return `${error.field}: ${error.message}`;
  }
}

test("C1: the D03 validator keeps its acceptance, rejection and diagnostic", () => {
  const rejected =
    "Markdown: content/publications/example.md: Markdown: URL non autorisée.";
  const cases: Array<[string, string]> = [
    ["[x](https://exemple.fr)", "accepted"],
    ["[x](/galerie)", "accepted"],
    ["[x](#ancre)", "accepted"],
    ["[x](mailto:a@b.fr)", "accepted"],
    ["[x][r]\n\n[r]: https://exemple.fr", "accepted"],
    ["[x](javascript:void(0))", rejected],
    ["[x](javascript&#58;void(0))", rejected],
    ["[x](//exemple.fr)", rejected],
    ["[x](/a&#92;b)", rejected],
    ["[x](galerie)", rejected],
    // Unused definitions are still validated by D03.
    ["Texte.\n\n[r]: data:text/plain,x", rejected],
    // Definitions nested in a block quote are validated too.
    ["> [r]: vbscript:x", rejected],
  ];
  for (const [markdown, expected] of cases)
    assert.equal(d03Outcome(markdown), expected, markdown);
});
