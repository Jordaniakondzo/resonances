import assert from "node:assert/strict";
import { test } from "node:test";
import type { Root } from "mdast";
import {
  safeTreeFromMdast,
  toSafeSectionTree,
  type RenderIssue,
  type SafeBlock,
  type SafeInline,
} from "../src/markdown/section-tree.js";

// C2 (T4-P3/S2): the pure Markdown -> safe tree transformation. Fixtures are
// synthetic and use harmless markers only.

const text = (value: string): SafeInline => ({ kind: "text", value });
const p = (...children: SafeInline[]): SafeBlock => ({
  kind: "paragraph",
  children,
});
const issue = (code: RenderIssue["code"], line: number | null) => ({
  code,
  line,
});

// Every string anywhere in the tree, to prove that no forbidden fragment survives.
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object")
    return Object.values(value).flatMap(strings);
  return [];
}

// --- Nominal cases ---------------------------------------------------------

test("nominal: accented and Unicode text, nested emphasis and strong", () => {
  const tree = toSafeSectionTree(
    "Élan *d’une **présence** fragile* — 愛 \u{1f497}.",
  );
  assert.deepEqual(tree, {
    blocks: [
      p(
        text("Élan "),
        {
          kind: "emphasis",
          children: [
            text("d’une "),
            { kind: "strong", children: [text("présence")] },
            text(" fragile"),
          ],
        },
        text(" — 愛 \u{1f497}."),
      ),
    ],
    issues: [],
  });
});

test("nominal: paragraphs, block quotes, headings H3 to H6, code, break and rule", () => {
  const tree = toSafeSectionTree(
    [
      "Premier.",
      "",
      "> Une citation\n> sur deux lignes.",
      "",
      "### Trois",
      "#### Quatre",
      "##### Cinq",
      "###### Six",
      "",
      "Avant  \naprès et `x < y`.",
      "",
      "```html title=meta",
      '<p onclick="x">inerte</p>',
      "```",
      "",
      "    indenté",
      "",
      "---",
    ].join("\n"),
  );
  assert.deepEqual(tree.issues, []);
  assert.deepEqual(tree.blocks, [
    p(text("Premier.")),
    {
      kind: "blockquote",
      children: [p(text("Une citation\nsur deux lignes."))],
    },
    { kind: "heading", level: 3, children: [text("Trois")] },
    { kind: "heading", level: 4, children: [text("Quatre")] },
    { kind: "heading", level: 5, children: [text("Cinq")] },
    { kind: "heading", level: 6, children: [text("Six")] },
    p(
      text("Avant"),
      { kind: "break" },
      text("après et "),
      { kind: "inlineCode", value: "x < y" },
      text("."),
    ),
    // lang and meta are ignored; the value is kept verbatim.
    { kind: "code", value: '<p onclick="x">inerte</p>' },
    { kind: "code", value: "indenté" },
    { kind: "thematicBreak" },
  ]);
});

test("nominal: tight, loose and nested lists follow CommonMark", () => {
  assert.deepEqual(toSafeSectionTree("- a\n- b").blocks, [
    {
      kind: "list",
      ordered: false,
      start: null,
      tight: true,
      items: [{ children: [p(text("a"))] }, { children: [p(text("b"))] }],
    },
  ]);
  // A blank line between items makes the list loose.
  const loose = toSafeSectionTree("- a\n\n- b").blocks[0];
  assert.equal(loose?.kind === "list" && loose.tight, false);
  // A blank line between two blocks of one item makes the outer list loose,
  // while the nested list stays tight.
  const nested = toSafeSectionTree("- a\n  - b\n\n  c").blocks;
  assert.deepEqual(nested, [
    {
      kind: "list",
      ordered: false,
      start: null,
      tight: false,
      items: [
        {
          children: [
            p(text("a")),
            {
              kind: "list",
              ordered: false,
              start: null,
              tight: true,
              items: [{ children: [p(text("b"))] }],
            },
            p(text("c")),
          ],
        },
      ],
    },
  ]);
});

test("nominal: ordered lists keep their start, including 0 and values other than 1", () => {
  const startOf = (markdown: string) => {
    const block = toSafeSectionTree(markdown).blocks[0];
    assert.equal(block?.kind, "list");
    return block?.kind === "list" ? [block.ordered, block.start] : null;
  };
  assert.deepEqual(startOf("1. a\n2. b"), [true, 1]);
  assert.deepEqual(startOf("3. a\n4. b"), [true, 3]);
  assert.deepEqual(startOf("0) a"), [true, 0]);
  assert.deepEqual(startOf("* a"), [false, null]);
});

test("nominal: allowed links keep only their destination and label", () => {
  const tree = toSafeSectionTree(
    '[ext](https://exemple.fr "titre ignoré") [int](/galerie) [ancre](#haut) [mail](mailto:a@b.fr) <https://auto.exemple.fr>',
  );
  assert.deepEqual(tree.issues, []);
  assert.deepEqual(tree.blocks, [
    p(
      { kind: "link", href: "https://exemple.fr", children: [text("ext")] },
      text(" "),
      { kind: "link", href: "/galerie", children: [text("int")] },
      text(" "),
      { kind: "link", href: "#haut", children: [text("ancre")] },
      text(" "),
      { kind: "link", href: "mailto:a@b.fr", children: [text("mail")] },
      text(" "),
      {
        kind: "link",
        href: "https://auto.exemple.fr",
        children: [text("https://auto.exemple.fr")],
      },
    ),
  ]);
  // The title is not carried anywhere in the tree.
  assert.ok(!strings(tree).includes("titre ignoré"));
});

test("nominal: references resolve locally on normalized identifiers; definitions are not rendered", () => {
  const tree = toSafeSectionTree(
    "[full][Mon  Lien] [collapsed][] [shortcut]\n\n[mon lien]: /a\n[collapsed]: /b\n[SHORTCUT]: /c",
  );
  assert.deepEqual(tree.issues, []);
  assert.deepEqual(tree.blocks, [
    p(
      { kind: "link", href: "/a", children: [text("full")] },
      text(" "),
      { kind: "link", href: "/b", children: [text("collapsed")] },
      text(" "),
      { kind: "link", href: "/c", children: [text("shortcut")] },
    ),
  ]);
});

test("nominal: the first of duplicated definitions wins", () => {
  const tree = toSafeSectionTree("[a][r]\n\n[r]: /premier\n[R]: /second");
  assert.deepEqual(tree, {
    blocks: [p({ kind: "link", href: "/premier", children: [text("a")] })],
    issues: [],
  });
});

test("nominal: null-like inputs (empty, blank) give an empty tree without issue", () => {
  for (const markdown of ["", " ", "\n\n", " \t\n  "])
    assert.deepEqual(toSafeSectionTree(markdown), { blocks: [], issues: [] });
});

// --- Adverse cases ---------------------------------------------------------

test("adverse: block and inline HTML are removed, surrounding text is kept", () => {
  const tree = toSafeSectionTree(
    [
      '<script>alert("marqueur")</script>',
      "",
      'Avant <img src="/x.png" onerror="marqueur()"> après <b onclick="m()">gras</b>.',
      "",
      "<!-- commentaire -->",
      "",
      '<iframe src="https://exemple.fr"></iframe>',
      "",
      "<div>",
      "*bloc*",
      "</div>",
    ].join("\n"),
  );
  assert.deepEqual(tree.blocks, [
    p(text("Avant "), text(" après "), text("gras"), text(".")),
  ]);
  assert.deepEqual(tree.issues, [
    issue("HTML_REMOVED", 1),
    issue("HTML_REMOVED", 3),
    issue("HTML_REMOVED", 3),
    issue("HTML_REMOVED", 3),
    issue("HTML_REMOVED", 5),
    issue("HTML_REMOVED", 7),
    issue("HTML_REMOVED", 9),
  ]);
  for (const value of strings(tree))
    assert.ok(!/[<>]|onerror|onclick|script|iframe/i.test(value), value);
});

test("adverse: escaped HTML and entities stay plain text, decoded once", () => {
  const tree = toSafeSectionTree(
    "\\<script>x\\</script> &lt;b&gt; &amp;lt; &#60;i&#62;",
  );
  assert.deepEqual(tree, {
    blocks: [p(text("<script>x</script> <b> &lt; <i>"))],
    issues: [],
  });
});

test("adverse: JSX- or MDX-like expressions are plain text", () => {
  const tree = toSafeSectionTree(
    "{props.marqueur} {`${x}`}\n\nexport const y = 1\n\nimport z from 'z'",
  );
  assert.deepEqual(tree.issues, []);
  assert.deepEqual(tree.blocks, [
    p(
      text("{props.marqueur} {"),
      { kind: "inlineCode", value: "${x}" },
      text("}"),
    ),
    p(text("export const y = 1")),
    p(text("import z from 'z'")),
  ]);
  // A JSX-like tag is raw HTML for CommonMark: removed, never a component.
  const jsx = toSafeSectionTree("<Composant prop={1} />");
  assert.deepEqual(jsx, { blocks: [], issues: [issue("HTML_REMOVED", 1)] });
});

test("adverse: direct and resolved reference images are removed; unresolved ones stay inert text", () => {
  const tree = toSafeSectionTree(
    "Avant ![alt](/x.png) milieu ![ref][img] fin ![absent][nope]\n\n[img]: /y.png",
  );
  assert.deepEqual(tree.blocks, [
    p(text("Avant "), text(" milieu "), text(" fin ![absent][nope]")),
  ]);
  assert.deepEqual(tree.issues, [
    issue("IMAGE_REMOVED", 1),
    issue("IMAGE_REMOVED", 1),
  ]);
  // An image used as a link label disappears, the link itself stays.
  assert.deepEqual(toSafeSectionTree("[![a](/i.png) légende](/page)"), {
    blocks: [p({ kind: "link", href: "/page", children: [text(" légende")] })],
    issues: [issue("IMAGE_REMOVED", 1)],
  });
});

test("adverse: rejected destinations keep the label and never become a link", () => {
  const cases = [
    "javascript:void(0)",
    "JAVASCRIPT:void(0)",
    "javascript&#58;void(0)",
    "&#x6a;avascript:void(0)",
    "data:text/html,marqueur",
    "vbscript:marqueur",
    "//exemple.fr",
    "///exemple.fr",
    "/a&#92;b",
    "/a\\\\b",
    "<https:\\\\exemple.fr>",
    "galerie",
    "./galerie",
    "<java\tscript:x>",
    "&#x09;https://exemple.fr",
    "<https://exemple.fr/a b>",
  ];
  for (const destination of cases) {
    const tree = toSafeSectionTree(`[libellé *sûr*](${destination})`);
    assert.deepEqual(
      tree,
      {
        blocks: [
          p(text("libellé "), { kind: "emphasis", children: [text("sûr")] }),
        ],
        issues: [issue("UNSAFE_LINK", 1)],
      },
      destination,
    );
  }
});

test("adverse: an autolink with a forbidden scheme is not a link", () => {
  const tree = toSafeSectionTree("<javascript:void(0)> <data:x>");
  assert.ok(!JSON.stringify(tree.blocks).includes('"link"'));
  assert.deepEqual(tree.issues, [
    issue("UNSAFE_LINK", 1),
    issue("UNSAFE_LINK", 1),
  ]);
});

test("adverse: duplicated definitions, rejected first then allowed: the reference stays neutralized", () => {
  const tree = toSafeSectionTree(
    "[a][r]\n\n[r]: javascript:void(0)\n[r]: /autorise",
  );
  assert.deepEqual(tree, {
    blocks: [p(text("a"))],
    issues: [issue("UNSAFE_LINK", 3), issue("UNSAFE_LINK", 1)],
  });
});

test("adverse: duplicated definitions, allowed first then rejected: the first wins and the rejected one is reported", () => {
  const tree = toSafeSectionTree(
    "[a][r]\n\n[r]: /autorise\n[r]: javascript:void(0)",
  );
  assert.deepEqual(tree, {
    blocks: [p({ kind: "link", href: "/autorise", children: [text("a")] })],
    issues: [issue("UNSAFE_LINK", 4)],
  });
});

test("adverse: nested definitions take part in resolution in document order", () => {
  // Nested in a block quote, before a top-level duplicate: the nested one wins.
  assert.deepEqual(
    toSafeSectionTree("> [r]: /imbrique\n\n[r]: /racine\n\n[a][r]"),
    {
      blocks: [
        { kind: "blockquote", children: [] },
        p({ kind: "link", href: "/imbrique", children: [text("a")] }),
      ],
      issues: [],
    },
  );
  // A rejected nested definition in a list item neutralizes a later allowed one.
  assert.deepEqual(
    toSafeSectionTree("- [r]: data:x\n\n[r]: /racine\n\n[a][r]"),
    {
      blocks: [
        {
          kind: "list",
          ordered: false,
          start: null,
          tight: true,
          items: [{ children: [] }],
        },
        p(text("a")),
      ],
      issues: [issue("UNSAFE_LINK", 1), issue("UNSAFE_LINK", 5)],
    },
  );
});

test("adverse: an unused rejected definition is reported without content", () => {
  const tree = toSafeSectionTree("Texte.\n\n[r]: javascript:void(0)");
  assert.deepEqual(tree, {
    blocks: [p(text("Texte."))],
    issues: [issue("UNSAFE_LINK", 3)],
  });
});

test("adverse: identifiers like __proto__ or constructor are ordinary keys", () => {
  assert.deepEqual(toSafeSectionTree("[a][__proto__]\n\n[__proto__]: /p"), {
    blocks: [p({ kind: "link", href: "/p", children: [text("a")] })],
    issues: [],
  });
  // Without a definition, the parser keeps the text and nothing is resolved.
  assert.deepEqual(toSafeSectionTree("[a][constructor] [b][toString]"), {
    blocks: [p(text("[a][constructor] [b][toString]"))],
    issues: [],
  });
});

test("adverse: a reference defined in another section is never resolved", () => {
  const first = toSafeSectionTree("[a][r]\n\n[r]: /section-un");
  const second = toSafeSectionTree("[a][r]");
  assert.equal(first.blocks.length, 1);
  assert.deepEqual(second, { blocks: [p(text("[a][r]"))], issues: [] });
  // Calls do not share state: the first call is still the same afterwards.
  assert.deepEqual(toSafeSectionTree("[a][r]\n\n[r]: /section-un"), first);
});

test("adverse: H1 and H2, including nested ones, become paragraphs with a diagnostic", () => {
  const tree = toSafeSectionTree(
    "# Un\n\nTitre\n===\n\n## Deux\n\n> ## Cité\n\n- # Liste",
  );
  assert.deepEqual(tree.blocks, [
    p(text("Un")),
    p(text("Titre")),
    p(text("Deux")),
    { kind: "blockquote", children: [p(text("Cité"))] },
    {
      kind: "list",
      ordered: false,
      start: null,
      tight: true,
      items: [{ children: [p(text("Liste"))] }],
    },
  ]);
  assert.deepEqual(tree.issues, [
    issue("INVALID_HEADING", 1),
    issue("INVALID_HEADING", 3),
    issue("INVALID_HEADING", 6),
    issue("INVALID_HEADING", 8),
    issue("INVALID_HEADING", 10),
  ]);
});

test("adverse: control characters and backslashes in text stay text", () => {
  const tree = toSafeSectionTree("a\u0001b \\\\ c\u007f");
  assert.deepEqual(tree, {
    blocks: [p(text("a\u0001b \\ c\u007f"))],
    issues: [],
  });
});

test("adverse: mixed valid and neutralized content keeps every valid part", () => {
  const tree = toSafeSectionTree(
    [
      "### Titre",
      "",
      "Un [lien](/ok) et un [piège](javascript:void(0)) <span>doux</span>.",
      "",
      "![image](/x.png)",
      "",
      "- **un**",
      "- <em>deux</em>",
      "",
      "## Intrus",
    ].join("\n"),
  );
  assert.deepEqual(tree.blocks, [
    { kind: "heading", level: 3, children: [text("Titre")] },
    p(
      text("Un "),
      { kind: "link", href: "/ok", children: [text("lien")] },
      text(" et un "),
      text("piège"),
      text(" "),
      text("doux"),
      text("."),
    ),
    // The paragraph that only held the image is dropped.
    {
      kind: "list",
      ordered: false,
      start: null,
      tight: true,
      items: [
        { children: [p({ kind: "strong", children: [text("un")] })] },
        { children: [p(text("deux"))] },
      ],
    },
    p(text("Intrus")),
  ]);
  assert.deepEqual(tree.issues, [
    issue("UNSAFE_LINK", 3),
    issue("HTML_REMOVED", 3),
    issue("HTML_REMOVED", 3),
    issue("IMAGE_REMOVED", 5),
    issue("HTML_REMOVED", 8),
    issue("HTML_REMOVED", 8),
    issue("INVALID_HEADING", 10),
  ]);
});

test("adverse: diagnostics carry no Markdown content", () => {
  const tree = toSafeSectionTree(
    "<script>marqueur-secret</script>\n\n[x](javascript:marqueur-secret) ![marqueur-secret](/marqueur-secret.png)\n\n# marqueur-secret\n\n[r]: data:marqueur-secret",
  );
  assert.ok(tree.issues.length >= 4);
  for (const item of tree.issues) {
    assert.deepEqual(Object.keys(item).sort(), ["code", "line"]);
    assert.ok(!JSON.stringify(item).includes("marqueur"));
  }
});

test("adverse: the transformation is deterministic", () => {
  const markdown =
    "[a][r] <b>x</b> ![i](/i.png)\n\n# H\n\n[r]: javascript:void(0)\n[r]: /b";
  const first = JSON.stringify(toSafeSectionTree(markdown));
  for (let i = 0; i < 5; i++)
    assert.equal(JSON.stringify(toSafeSectionTree(markdown)), first);
});

// --- Synthetic trees: nodes the CommonMark parser never produces -------------

function synthetic(children: unknown[]): Root {
  return { type: "root", children } as Root;
}

test("synthetic: unknown block and inline nodes are removed with UNKNOWN_NODE", () => {
  const tree = safeTreeFromMdast(
    synthetic([
      { type: "table", children: [], position: { start: { line: 2 } } },
      {
        type: "paragraph",
        children: [
          { type: "text", value: "garde" },
          { type: "mdxJsxTextElement", name: "Composant", children: [] },
          { type: "footnoteReference", identifier: "1" },
        ],
      },
      { type: "yaml", value: "secret: marqueur" },
    ]),
  );
  assert.deepEqual(tree, {
    blocks: [p(text("garde"))],
    issues: [
      issue("UNKNOWN_NODE", 2),
      issue("UNKNOWN_NODE", null),
      issue("UNKNOWN_NODE", null),
      issue("UNKNOWN_NODE", null),
    ],
  });
});

test("synthetic: misplaced nodes are treated as unknown", () => {
  const tree = safeTreeFromMdast(
    synthetic([
      // A phrasing node at block level, a block node inside a paragraph, and a
      // non-item inside a list.
      { type: "text", value: "orphelin" },
      { type: "paragraph", children: [{ type: "thematicBreak" }] },
      {
        type: "list",
        ordered: false,
        spread: false,
        children: [{ type: "paragraph", children: [] }],
      },
    ]),
  );
  assert.deepEqual(tree, {
    blocks: [
      // The paragraph lost its only (misplaced) child and is dropped.
      { kind: "list", ordered: false, start: null, tight: true, items: [] },
    ],
    issues: [
      issue("UNKNOWN_NODE", null),
      issue("UNKNOWN_NODE", null),
      issue("UNKNOWN_NODE", null),
    ],
  });
});

test("synthetic: an unresolvable linkReference keeps its label with UNRESOLVED_REFERENCE", () => {
  const tree = safeTreeFromMdast(
    synthetic([
      {
        type: "paragraph",
        children: [
          {
            type: "linkReference",
            identifier: "absent",
            label: "absent",
            referenceType: "full",
            children: [{ type: "text", value: "libellé" }],
          },
        ],
      },
    ]),
  );
  assert.deepEqual(tree, {
    blocks: [p(text("libellé"))],
    issues: [issue("UNRESOLVED_REFERENCE", null)],
  });
});

test("synthetic: unexpected heading depths and list starts stay inside the closed types", () => {
  const tree = safeTreeFromMdast(
    synthetic([
      { type: "heading", depth: 7, children: [{ type: "text", value: "h" }] },
      {
        type: "list",
        ordered: true,
        start: 1.5,
        spread: false,
        children: [],
      },
    ]),
  );
  assert.deepEqual(tree, {
    blocks: [
      p(text("h")),
      { kind: "list", ordered: true, start: 1, tight: true, items: [] },
    ],
    issues: [issue("INVALID_HEADING", null)],
  });
});
