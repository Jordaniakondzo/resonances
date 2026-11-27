import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { renderMarkdownSection } from "../src/markdown/render-section.js";
import { toSafeSectionTree } from "../src/markdown/section-tree.js";

// C3 (T4-P3/S2): the HTML actually produced by React for the public facade
// (S2-INV-09). renderToStaticMarkup proves the React output of the renderer; it is
// not a proof of the full RSC pipeline nor of the final HTTP response (S3/S4).

function html(markdown: string | null): string {
  return renderToStaticMarkup(renderMarkdownSection(markdown).content);
}

// Allowed elements and, for each, the only attributes it may carry.
const ALLOWED_TAGS: Record<string, readonly string[]> = {
  p: [],
  em: [],
  strong: [],
  blockquote: [],
  ul: [],
  ol: ["start"],
  li: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  pre: [],
  code: [],
  br: [],
  hr: [],
  a: ["href"],
};

// Independent href rule for the HTML checker. It deliberately does not import the
// renderer's isAllowedLinkDestination: a mutation of the rule under test must not
// weaken the checker that inspects its output.
function independentHrefAllowed(href: string): boolean {
  if (/[\x00-\x20\x7f\\]/.test(href)) return false;
  return /^(?:https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href);
}

// Checks every tag of a rendered fragment against the allowlist. The markup is
// produced by React, so tags and attributes have a regular shape; any "<" that does
// not open an allowed tag is reported (text "<" is always escaped as "&lt;").
function allowlistViolations(markup: string): string[] {
  const problems: string[] = [];
  const tagPattern =
    /<(\/?)([a-zA-Z0-9-]+)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>/g;
  let consumed = 0;
  for (const match of markup.matchAll(tagPattern)) {
    const between = markup.slice(consumed, match.index);
    if (between.includes("<") || between.includes(">"))
      problems.push(`raw angle bracket in ${JSON.stringify(between)}`);
    consumed = match.index + match[0].length;
    const [, , name, attributes] = match;
    const allowed = ALLOWED_TAGS[name!];
    if (allowed === undefined) {
      problems.push(`element <${name}>`);
      continue;
    }
    for (const attribute of attributes!.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) {
      const [, attributeName, rawValue] = attribute;
      if (!allowed.includes(attributeName!))
        problems.push(`attribute ${attributeName} on <${name}>`);
      if (attributeName === "href") {
        const value = (rawValue ?? "")
          .replaceAll("&quot;", '"')
          .replaceAll("&#x27;", "'")
          .replaceAll("&lt;", "<")
          .replaceAll("&gt;", ">")
          .replaceAll("&amp;", "&");
        if (!independentHrefAllowed(value))
          problems.push(`href ${JSON.stringify(value)}`);
      }
      if (attributeName === "start" && !/^-?\d+$/.test(rawValue ?? ""))
        problems.push(`start ${JSON.stringify(rawValue)}`);
    }
  }
  const tail = markup.slice(consumed);
  if (tail.includes("<") || tail.includes(">"))
    problems.push(`raw angle bracket in ${JSON.stringify(tail)}`);
  return problems;
}

// --- Nominal HTML ------------------------------------------------------------

test("HTML: nominal section renders the expected markup exactly", () => {
  const markdown = [
    "Élan *d’une **présence*** — 愛.",
    "",
    "> Une citation.",
    "",
    "### Trois",
    "",
    "#### Quatre",
    "",
    "##### Cinq",
    "",
    "###### Six",
    "",
    "Avant  \naprès `a < b && c`.",
    "",
    "```js",
    'const x = "<b>";',
    "```",
    "",
    "---",
    "",
    "[externe](https://exemple.fr/?a=1&b=2) [interne](/galerie) [ancre](#haut) [mail](mailto:a@b.fr)",
  ].join("\n");
  assert.equal(
    html(markdown),
    "<p>Élan <em>d’une <strong>présence</strong></em> — 愛.</p>" +
      "<blockquote><p>Une citation.</p></blockquote>" +
      "<h3>Trois</h3><h4>Quatre</h4><h5>Cinq</h5><h6>Six</h6>" +
      "<p>Avant<br/>après <code>a &lt; b &amp;&amp; c</code>.</p>" +
      "<pre><code>const x = &quot;&lt;b&gt;&quot;;</code></pre>" +
      "<hr/>" +
      '<p><a href="https://exemple.fr/?a=1&amp;b=2">externe</a> ' +
      '<a href="/galerie">interne</a> <a href="#haut">ancre</a> ' +
      '<a href="mailto:a@b.fr">mail</a></p>',
  );
  assert.deepEqual(renderMarkdownSection(markdown).issues, []);
});

test("HTML: tight, loose and nested lists, and ordered list starts", () => {
  assert.equal(html("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
  assert.equal(
    html("- a\n\n- b"),
    "<ul><li><p>a</p></li><li><p>b</p></li></ul>",
  );
  assert.equal(
    html("- a\n  - b\n\n  c"),
    "<ul><li><p>a</p><ul><li>b</li></ul><p>c</p></li></ul>",
  );
  assert.equal(html("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
  assert.equal(html("3. a\n4. b"), '<ol start="3"><li>a</li><li>b</li></ol>');
  assert.equal(html("0. a"), '<ol start="0"><li>a</li></ol>');
});

test("HTML: local references render as links; the first definition wins", () => {
  assert.equal(
    html(
      "[a][Mon Lien] [b][]\n\n[mon lien]: /un\n[b]: /deux\n[MON LIEN]: /trois",
    ),
    '<p><a href="/un">a</a> <a href="/deux">b</a></p>',
  );
});

test("HTML: null, empty and blank sections render nothing without issue", () => {
  for (const markdown of [null, "", "   ", "\n\t\n"]) {
    const rendered = renderMarkdownSection(markdown);
    assert.equal(rendered.content, null);
    assert.deepEqual(rendered.issues, []);
    assert.equal(renderToStaticMarkup(rendered.content), "");
  }
});

// --- Adverse HTML ------------------------------------------------------------

test("HTML: raw HTML is never interpreted, escaped HTML stays text", () => {
  assert.equal(
    html(
      '<script>alert("marqueur")</script>\n\nAvant <img src="/x.png" onerror="marqueur()"> <b onclick="m()">gras</b>\n\n\\<i>échappé\\</i> &lt;u&gt; &amp;lt;',
    ),
    "<p>Avant  gras</p><p>&lt;i&gt;échappé&lt;/i&gt; &lt;u&gt; &amp;lt;</p>",
  );
});

test("HTML: code containing HTML stays readable text", () => {
  assert.equal(
    html('```html\n<a href="javascript:x" onclick="y">z</a>\n```'),
    "<pre><code>&lt;a href=&quot;javascript:x&quot; onclick=&quot;y&quot;&gt;z&lt;/a&gt;</code></pre>",
  );
  assert.equal(
    html("`<img src=x onerror=y>`"),
    "<p><code>&lt;img src=x onerror=y&gt;</code></p>",
  );
});

test("HTML: rejected destinations produce no anchor, only the label", () => {
  for (const destination of [
    "javascript:void(0)",
    "javascript&#58;void(0)",
    "data:text/html,marqueur",
    "//exemple.fr",
    "/a&#92;b",
    "galerie",
  ]) {
    assert.equal(
      html(`[libellé](${destination})`),
      "<p>libellé</p>",
      destination,
    );
  }
  assert.equal(html("<javascript:void(0)>"), "<p>javascript:void(0)</p>");
  assert.equal(
    html("[a][r]\n\n[r]: javascript:void(0)\n[r]: /autorise"),
    "<p>a</p>",
  );
});

test("HTML: link attributes are limited to an escaped href", () => {
  assert.equal(
    html('[a](/p "titre") [b](</x"onmouseover=y>)'),
    '<p><a href="/p">a</a> <a href="/x&quot;onmouseover=y">b</a></p>',
  );
});

test("HTML: no image or media loading comes from the Markdown", () => {
  const markup = html(
    '![a](/a.png) ![b][r] ![c][absent] [![d](/d.png)](/page)\n\n<picture><source srcset="/s.png"></picture>\n\n<video src="/v.mp4"></video>\n\n[r]: /b.png',
  );
  assert.equal(markup, '<p>  ![c][absent] <a href="/page"></a></p>');
  assert.doesNotMatch(markup, /<img|<picture|<source|<video|srcset|src=/i);
});

test("HTML: H1 and H2 are rendered as paragraphs", () => {
  assert.equal(
    html("# Un\n\n## Deux\n\n> # Cité"),
    "<p>Un</p><p>Deux</p><blockquote><p>Cité</p></blockquote>",
  );
});

test("HTML: mixed valid and neutralized content", () => {
  const rendered = renderMarkdownSection(
    "### Titre\n\nUn [lien](/ok) et un [piège](javascript:void(0)) <span>doux</span>.\n\n![image](/x.png)\n\n- **un**\n- <em>deux</em>",
  );
  assert.equal(
    renderToStaticMarkup(rendered.content),
    '<h3>Titre</h3><p>Un <a href="/ok">lien</a> et un piège doux.</p>' +
      "<ul><li><strong>un</strong></li><li>deux</li></ul>",
  );
  assert.deepEqual(
    rendered.issues.map((issue) => issue.code),
    [
      "UNSAFE_LINK",
      "HTML_REMOVED",
      "HTML_REMOVED",
      "IMAGE_REMOVED",
      "HTML_REMOVED",
      "HTML_REMOVED",
    ],
  );
});

// A broad adversarial corpus: every output must pass the tag/attribute allowlist.
const ADVERSARIAL_CORPUS = [
  '<script>alert("x")</script>',
  "<SCRIPT SRC=//x></SCRIPT>",
  '<img src=x onerror="alert(1)">',
  '<svg onload="x"><circle/></svg>',
  '<a href="javascript:x">a</a>',
  '<iframe srcdoc="<script>x</script>"></iframe>',
  '<style>body{background:url("javascript:x")}</style>',
  "<!-- <script> -->",
  "<![CDATA[x]]>",
  "<?php x ?>",
  "<!DOCTYPE html>",
  '<div style="x" class="y" id="z">*t*</div>',
  "<p\nonclick=x>t</p>",
  '<math><mi xlink:href="javascript:x">t</mi></math>',
  "<Composant {...props} />",
  "{props.x} {`${y}`}",
  "export default () => null",
  "[a](javascript:alert(1))",
  "[a](JaVaScRiPt:alert(1))",
  "[a](java&#x73;cript:alert(1))",
  "[a](&#106;avascript:alert(1))",
  "[a](javascript&colon;alert(1))",
  "[a](data:text/html;base64,PHNjcmlwdD4=)",
  "[a](vbscript:x)",
  "[a](file:///etc/passwd)",
  "[a](//evil.exemple)",
  "[a](\\\\evil.exemple)",
  "[a](/\\evil.exemple)",
  "[a](<java\nscript:x>)",
  "[a](https://ok.exemple 'title\" onclick=\"x')",
  '[a](/ok "x\\" onclick=\\"y")',
  "<javascript:alert(1)>",
  '<https://ok.exemple/"onmouseover=x>',
  "[a][r]\n\n[r]: javascript:x",
  "[a][r]\n\n[r]: javascript:x\n[r]: /ok",
  "> [r]: data:x\n\n[a][r]",
  "![a](https://exemple.fr/i.png)",
  "![a][r]\n\n[r]: /i.png",
  "[![a](/i.png)](javascript:x)",
  "# h1\n## h2\n> # h1",
  "&lt;script&gt; \\<script\\> &#60;script&#62;",
  "```\n<script>x</script>\n```",
  "`<script>`",
  "    <script>indented</script>",
  "a\u0000b\u0001c\u007fd\u2028e",
  "- <b>x</b>\n  1. <i onclick=y>z</i>",
  "*<b>x</b>* **[y](javascript:z)**",
];

test("HTML: every adversarial input passes the element and attribute allowlist", () => {
  for (const markdown of ADVERSARIAL_CORPUS) {
    const markup = html(markdown);
    assert.deepEqual(
      allowlistViolations(markup),
      [],
      `${JSON.stringify(markdown)} -> ${markup}`,
    );
    assert.doesNotMatch(
      markup,
      /<(script|img|picture|source|video|audio|iframe|object|embed|svg|math|style|link|meta|base|form|input)\b/i,
      markdown,
    );
    assert.doesNotMatch(
      markup,
      /\son[a-z]+=|\sstyle=|\ssrc=|srcset/i,
      markdown,
    );
  }
});

test("HTML: the allowlist checker itself rejects forbidden markup", () => {
  assert.deepEqual(allowlistViolations('<p><a href="/ok">x</a></p>'), []);
  assert.ok(allowlistViolations("<img src=x>").length > 0);
  assert.ok(allowlistViolations('<a href="javascript:x">x</a>').length > 0);
  assert.ok(allowlistViolations('<a href="/ok" title="t">x</a>').length > 0);
  assert.ok(allowlistViolations('<p onclick="x">x</p>').length > 0);
  assert.ok(allowlistViolations('<ol start="x"></ol>').length > 0);
  assert.ok(allowlistViolations("<p>a < b</p>").length > 0);
});

// --- Facade ----------------------------------------------------------------

test("facade: returns the diagnostics of the pure transformation", () => {
  const markdown =
    "<b>x</b> ![i](/i.png) [a](javascript:y)\n\n# T\n\n[r]: data:z";
  assert.deepEqual(
    renderMarkdownSection(markdown).issues,
    toSafeSectionTree(markdown).issues,
  );
  assert.deepEqual(
    renderMarkdownSection(markdown).issues.map((issue) => issue.code),
    [
      "UNSAFE_LINK",
      "HTML_REMOVED",
      "HTML_REMOVED",
      "IMAGE_REMOVED",
      "UNSAFE_LINK",
      "INVALID_HEADING",
    ],
  );
});

test("facade: a section whose content is entirely neutralized renders nothing but reports it", () => {
  const rendered = renderMarkdownSection("<div>x</div>\n\n![i](/i.png)");
  assert.equal(rendered.content, null);
  assert.deepEqual(
    rendered.issues.map((issue) => issue.code),
    ["HTML_REMOVED", "IMAGE_REMOVED"],
  );
});

test("facade: the renderer modules contain no execution or raw-HTML mechanism", () => {
  for (const file of [
    "src/markdown/render-section.ts",
    "src/markdown/section-tree.ts",
    "src/markdown/link-destination.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /dangerouslySetInnerHTML/, file);
    assert.doesNotMatch(
      source,
      /\beval\s*\(|new\s+Function\b|\bFunction\s*\(/,
      file,
    );
    assert.doesNotMatch(source, /["']use client["']/, file);
    assert.doesNotMatch(source, /process\.env|import\.meta/, file);
  }
});
