import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import nextConfig from "../next.config.js";
import {
  analyseFile,
  analyseSource,
  importSpecifiers,
} from "./support/env-access.js";

// Turbopack cannot resolve "./x.js" to "./x.ts". The T2 modules use such specifiers,
// so next.config.ts declares exact aliases (turbopack.resolveAlias). Alias keys are
// matched against the request string anywhere in the bundle, so this test proves that:
//   1. every ".js" specifier that only exists as a TypeScript file in the Web graph
//      has an alias (exhaustive), and every alias is still needed (no stale entry);
//   2. each alias target is exactly the file the specifier means (no collision:
//      every occurrence of a key resolves to the alias target).
// Import specifiers come from the shared AST analysis of tests/support/env-access.ts
// (S1-AST-02): the analyser produces the imports, this test only checks the aliases
// against them; the boundary guard applies its own policy to the same facts.
// Limit: only the project's own graph is analysed, not node_modules.

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];

function listSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...listSourceFiles(full));
    else if (SOURCE_EXTENSIONS.includes(path.extname(full))) files.push(full);
  }
  return files;
}

function isFile(candidate: string): boolean {
  return existsSync(candidate) && statSync(candidate).isFile();
}

interface Occurrence {
  specifier: string;
  importer: string; // repo-relative
  literalFileExists: boolean; // the ".js" file itself exists on disk
  tsTarget: string | undefined; // "./"-prefixed repo path of the .ts/.tsx sibling
}

interface GraphScan {
  occurrences: Occurrence[];
  // Files reached by the walk that the parser rejected (repo-relative, with the error).
  unparsable: string[];
}

// Walks the relative-import graph from the entries and records every ".js" specifier.
// Each reached file is parsed once by the shared AST analysis (S1-AST-02).
function collectJsSpecifiers(root: string, entries: string[]): GraphScan {
  const rel = (absolute: string) =>
    path.relative(root, absolute).split(path.sep).join("/");
  const out: Occurrence[] = [];
  const unparsable: string[] = [];
  const visited = new Set<string>();
  const queue = [...entries];

  while (queue.length > 0) {
    const file = queue.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    const analysis = analyseFile(file);
    // An unparsable file hides its imports: it is a problem, never skipped.
    if (analysis.parseError !== undefined) {
      unparsable.push(`${rel(file)}: ${analysis.parseError}`);
      continue;
    }
    for (const specifier of importSpecifiers(analysis)) {
      if (!specifier.startsWith(".")) continue;
      const base = path.resolve(path.dirname(file), specifier);
      if (/\.(m?js)$/.test(specifier)) {
        const stem = base.replace(/\.(m?js)$/, "");
        const ts = [".ts", ".tsx"].map((e) => stem + e).find(isFile);
        out.push({
          specifier,
          importer: rel(file),
          literalFileExists: isFile(base),
          tsTarget: ts ? "./" + rel(ts) : undefined,
        });
        const next = isFile(base) ? base : ts;
        if (next) queue.push(next);
        continue;
      }
      const next = [
        base,
        ...SOURCE_EXTENSIONS.map((e) => base + e),
        ...SOURCE_EXTENSIONS.map((e) => path.join(base, "index" + e)),
      ].find(isFile);
      if (next && SOURCE_EXTENSIONS.includes(path.extname(next)))
        queue.push(next);
    }
  }
  return { occurrences: out, unparsable };
}

// Returns human-readable problems; an empty list means the aliases are correct.
function checkAliases(
  root: string,
  entries: string[],
  aliases: Record<string, string>,
): string[] {
  const { occurrences, unparsable } = collectJsSpecifiers(root, entries);
  const problems = unparsable.map((detail) => `cannot parse ${detail}`);

  // Orphans: neither a real .js file nor a TypeScript sibling exists. No alias can
  // fix them; the import is simply broken (typo, deleted or renamed module).
  for (const o of occurrences) {
    if (!o.literalFileExists && !o.tsTarget) {
      problems.push(
        `orphan import "${o.specifier}" in ${o.importer}: no .js file and no .ts/.tsx target`,
      );
    }
  }

  // Specifiers Turbopack cannot resolve by itself: only a TypeScript sibling exists.
  const needed = new Set(
    occurrences
      .filter((o) => !o.literalFileExists && o.tsTarget)
      .map((o) => o.specifier),
  );
  for (const specifier of needed) {
    if (!(specifier in aliases))
      problems.push(`missing alias for "${specifier}"`);
  }
  for (const key of Object.keys(aliases)) {
    if (!needed.has(key)) problems.push(`stale alias "${key}"`);
  }

  // Every occurrence of an alias key must mean exactly the alias target.
  for (const o of occurrences) {
    const target = aliases[o.specifier];
    if (target === undefined) continue;
    if (o.literalFileExists || o.tsTarget !== target) {
      problems.push(
        `collision: "${o.specifier}" in ${o.importer} resolves to ${
          o.literalFileExists ? "a real .js file" : o.tsTarget
        }, alias says ${target}`,
      );
    }
  }
  return problems;
}

const root = process.cwd();
const aliases = (nextConfig.turbopack?.resolveAlias ?? {}) as Record<
  string,
  string
>;

test("next.config aliases are exact string-to-string entries (no wildcard, no conditions)", () => {
  assert.ok(Object.keys(aliases).length > 0);
  for (const [key, value] of Object.entries(aliases)) {
    assert.ok(!key.includes("*"), `wildcard key ${key}`);
    assert.equal(typeof value, "string", `conditional alias ${key}`);
    assert.ok(isFile(path.join(root, value)), `alias target missing: ${value}`);
  }
});

test("the Turbopack aliases cover the Web graph exactly, without collision", () => {
  // Entries: the app plus the one T2 service the app is allowed to import
  // (it is not reachable from src/app/ until S3 adds a page that imports it),
  // and the Markdown renderer facade (S2-D03), for the same reason.
  const entries = [
    ...listSourceFiles(path.join(root, "src", "app")),
    // Presentation components are roots too (S3-D12), routed or not.
    ...listSourceFiles(path.join(root, "src", "components")),
    path.join(root, "src", "services", "public-publications.ts"),
    path.join(root, RENDERER_ENTRY),
  ];
  assert.deepEqual(checkAliases(root, entries, aliases), []);
});

// --- T4-P3/S2: Markdown renderer ---------------------------------------------

const RENDERER_ENTRY = "src/markdown/render-section.ts";
const T2_ENTRY = "src/services/public-publications.ts";

// The four S1 aliases (T4-S1-RESOLVE-01), which S2 must keep unchanged.
const S1_ALIASES = {
  "../../db/public-views.js": "./db/public-views.ts",
  "../repositories/public-database.js": "./src/repositories/public-database.ts",
  "../repositories/public-publications.js":
    "./src/repositories/public-publications.ts",
  "./public-database.js": "./src/repositories/public-database.ts",
};

// The aliases the renderer graph needs: one per ".js" runtime import of its modules.
const RENDERER_ALIASES = {
  "./link-destination.js": "./src/markdown/link-destination.ts",
  "./section-tree.js": "./src/markdown/section-tree.ts",
};

function subset(keys: string[]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(aliases).filter(([key]) => keys.includes(key)),
  );
}

test("S2: the four S1 aliases are preserved exactly", () => {
  assert.deepEqual(subset(Object.keys(S1_ALIASES)), S1_ALIASES);
});

test("S2: the configured aliases are exactly the S1 aliases plus the renderer aliases", () => {
  assert.deepEqual(aliases, { ...S1_ALIASES, ...RENDERER_ALIASES });
});

test("S2: the renderer facade, analysed alone, needs exactly its two aliases", () => {
  const entries = [path.join(root, RENDERER_ENTRY)];
  const { occurrences, unparsable } = collectJsSpecifiers(root, entries);
  assert.deepEqual(unparsable, []);
  // Each occurrence: importer, specifier and the file it really means.
  assert.deepEqual(
    occurrences
      .map((o) => `${o.importer} ${o.specifier} -> ${o.tsTarget}`)
      .sort(),
    [
      "src/markdown/render-section.ts ./section-tree.js -> ./src/markdown/section-tree.ts",
      "src/markdown/section-tree.ts ./link-destination.js -> ./src/markdown/link-destination.ts",
    ],
  );
  // Exhaustive, no stale entry, targets exist, no collision.
  assert.deepEqual(
    checkAliases(root, entries, subset(Object.keys(RENDERER_ALIASES))),
    [],
  );
  // Without its aliases the renderer graph is reported as unresolved.
  assert.deepEqual(checkAliases(root, entries, {}), [
    'missing alias for "./section-tree.js"',
    'missing alias for "./link-destination.js"',
  ]);
});

test("S3: components use extensionless imports, so they need no alias of their own", () => {
  const componentEntries = listSourceFiles(
    path.join(root, "src", "components"),
  );
  assert.ok(componentEntries.length > 0);
  const { occurrences, unparsable } = collectJsSpecifiers(
    root,
    componentEntries,
  );
  assert.deepEqual(unparsable, []);
  assert.deepEqual(
    occurrences.filter((o) => o.importer.startsWith("src/components/")),
    [],
  );
});

test("S2: the T2 and renderer graphs need disjoint alias sets", () => {
  // The T2 closure still needs exactly the S1 aliases, and the renderer aliases are
  // not reached from it (no stale or colliding meaning across the two graphs).
  assert.deepEqual(
    checkAliases(
      root,
      [path.join(root, T2_ENTRY)],
      subset(Object.keys(S1_ALIASES)),
    ),
    [],
  );
});

// --- Self-checks: the test fails when it should ----------------------------

function synthetic(
  files: Record<string, string>,
  a: Record<string, string>,
  entries: string[] = ["src/services/s.ts"],
) {
  const tmp = mkdtempSync(path.join(tmpdir(), "alias-"));
  try {
    for (const [relative, content] of Object.entries(files)) {
      const absolute = path.join(tmp, relative);
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, content);
    }
    return checkAliases(
      tmp,
      entries.map((entry) => path.join(tmp, entry)),
      a,
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const BASE = {
  "src/services/s.ts": 'import "../repositories/r.js";\n',
  "src/repositories/r.ts": "export {};\n",
};
const GOOD = { "../repositories/r.js": "./src/repositories/r.ts" };

test("self-check: a correct alias passes", () => {
  assert.deepEqual(synthetic(BASE, GOOD), []);
});

test("self-check: a new .js import without alias fails explicitly", () => {
  const problems = synthetic(
    {
      ...BASE,
      "src/services/s.ts":
        'import "../repositories/r.js";\nimport "./new.js";\n',
      "src/services/new.ts": "export {};\n",
    },
    GOOD,
  );
  assert.deepEqual(problems, ['missing alias for "./new.js"']);
});

test("self-check: a stale alias fails", () => {
  const problems = synthetic(BASE, { ...GOOD, "./gone.js": "./src/gone.ts" });
  assert.deepEqual(problems, ['stale alias "./gone.js"']);
});

test("self-check: a wrong target fails", () => {
  const problems = synthetic(BASE, {
    "../repositories/r.js": "./src/services/s.ts",
  });
  assert.ok(problems.some((p) => p.startsWith("collision")));
});

test("self-check: the same spelling meaning two different files is a collision", () => {
  const problems = synthetic(
    {
      "src/services/s.ts": 'import "./dup.js";\nimport "../other/o.js";\n',
      "src/services/dup.ts": "export {};\n",
      "src/other/o.ts": 'import "./dup.js";\n',
      "src/other/dup.ts": "export {};\n",
    },
    {
      "./dup.js": "./src/services/dup.ts",
      "../other/o.js": "./src/other/o.ts",
    },
  );
  assert.ok(
    problems.some(
      (p) => p.includes("collision") && p.includes("src/other/o.ts"),
    ),
    JSON.stringify(problems),
  );
});

test("self-check: an orphan .js import (no .js, no .ts target) fails with a clear diagnostic", () => {
  const problems = synthetic(
    {
      ...BASE,
      "src/services/s.ts":
        'import "../repositories/r.js";\nimport "./missing.js";\n',
    },
    GOOD,
  );
  assert.deepEqual(problems, [
    'orphan import "./missing.js" in src/services/s.ts: no .js file and no .ts/.tsx target',
  ]);
});

test("self-check: an alias key that points to a missing module is also reported as an orphan", () => {
  const problems = synthetic(
    {
      ...BASE,
      "src/services/s.ts": 'import "./gone.js";\n',
    },
    { "./gone.js": "./src/services/gone.ts" },
  );
  assert.ok(
    problems.some((p) => p.startsWith('orphan import "./gone.js"')),
    JSON.stringify(problems),
  );
});

// --- S1-AST-02: import forms only a parser extracts reliably ----------------

// A non-normalized spelling of an aliased module: Turbopack matches alias keys against
// the exact request string, so this spelling needs its own alias.
const COMMENTED_SPECIFIER =
  "../repositories/../repositories/public-database.js";
const COMMENTED_FILES = {
  "src/services/s.ts": `import /* boundary */ "${COMMENTED_SPECIFIER}";\n`,
  "src/repositories/public-database.ts": "export {};\n",
};

test("self-check: an import with a comment before its specifier is extracted and checked", () => {
  assert.deepEqual(synthetic(COMMENTED_FILES, {}), [
    `missing alias for "${COMMENTED_SPECIFIER}"`,
  ]);
  // The same specifier is accepted once its exact alias exists.
  assert.deepEqual(
    synthetic(COMMENTED_FILES, {
      [COMMENTED_SPECIFIER]: "./src/repositories/public-database.ts",
    }),
    [],
  );
});

// Literal dynamic imports are admitted in the app zone (forbidden in T2 by the
// boundary guard), so the entry here is a page.
const DYNAMIC_FILES = {
  "src/app/page.tsx":
    "export default async function Page() {\n" +
    '  const lazy = await import(/* lazy */ "../services/lazy.js");\n' +
    "  return <p>{String(lazy)}</p>;\n" +
    "}\n",
  "src/services/lazy.ts": "export {};\n",
};

test("self-check: a literal dynamic import in a page is extracted and checked", () => {
  assert.deepEqual(synthetic(DYNAMIC_FILES, {}, ["src/app/page.tsx"]), [
    'missing alias for "../services/lazy.js"',
  ]);
  assert.deepEqual(
    synthetic(
      DYNAMIC_FILES,
      { "../services/lazy.js": "./src/services/lazy.ts" },
      ["src/app/page.tsx"],
    ),
    [],
  );
});

test("self-check: a multi-line re-export is extracted and checked", () => {
  assert.deepEqual(
    synthetic(
      {
        "src/services/s.ts": 'export {\n  value,\n} from\n  "./re.js";\n',
        "src/services/re.ts": "export const value = 1;\n",
      },
      {},
    ),
    ['missing alias for "./re.js"'],
  );
});

test("self-check: a non-literal dynamic import has no specifier and stays a construct", () => {
  // No alias can be checked for `import(expression)`: the shared analysis records it as
  // a computed-dynamic-import construct, which the boundary guard rejects in every zone.
  const source =
    'const name = "./lazy.js";\nexport const load = () => import(name);\n';
  const analysis = analyseSource(source, "s.ts");
  assert.deepEqual(importSpecifiers(analysis), []);
  assert.deepEqual(
    analysis.constructs.map((c) => c.kind),
    ["computed-dynamic-import"],
  );
  assert.deepEqual(
    synthetic(
      { "src/services/s.ts": source, "src/services/lazy.ts": "export {};\n" },
      {},
    ),
    [],
  );
});

test("self-check: a file that cannot be parsed is reported, never skipped", () => {
  const problems = synthetic(
    { "src/services/s.ts": 'import "./x.js"\nexport const = ;\n' },
    {},
  );
  assert.equal(problems.length, 1, JSON.stringify(problems));
  assert.match(problems[0]!, /^cannot parse src\/services\/s\.ts: /);
});

test("self-check: a real .js file needs no alias", () => {
  assert.deepEqual(
    synthetic(
      {
        "src/services/s.ts": 'import "./plain.js";\n',
        "src/services/plain.js": "export {};\n",
      },
      {},
    ),
    [],
  );
});
