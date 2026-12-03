import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parse as parseModule } from "@babel/parser";
import {
  analyseFile,
  analyseSource,
  envNamesOf,
  importSpecifiers as specifiersOf,
  type ConstructKind,
  type SourceAnalysis,
} from "./support/env-access.js";

// Static guard for the Web application boundary (T1, evolved by T4-P2-D01/D02).
//
// Three zones are distinguished while walking the relative-import graph:
//
//   app      Server Components under src/app/. Never allowed to reach privileged
//            modules, database packages or database environment variables.
//   t2       The closure of the single allowed server entry point
//            (src/services/public-publications.ts). Only inside this closure may
//            `pg` / `drizzle-orm` be imported and APP_DATABASE_URL be read.
//            Privileged modules (D03 import engine, scripts, migrations,
//            ADR-B1 administration) stay forbidden here too.
//   client   Client Components ("use client") and everything they import.
//            They must never reach the T2 entry point, its closure or any
//            database package.
//   presentation  Server presentation components under src/components/ (T4-P3/S3,
//            S3-D12). Same policy as the app zone, plus: they never reach the T2
//            entry point or any T2 module, not even through a helper or a type-only
//            import. Routes are the only public consumers of T2; components receive
//            plain props. Every file under src/components/ is a root of its own, so
//            it is checked even while no route imports it.
//
// This is a source-level check; the built client bundle is scanned by
// scripts/check-client-bundle.ts after `npm run build:web`.

// The only module Server Components may import to read public data (T4-P2-D01).
const T2_ENTRY = "src/services/public-publications.ts";

// Deny-by-default list of the modules that may belong to the T2 closure. A module
// reached from the T2 zone that is not listed here is a violation, whatever its name:
// a new private module (D03 reader, dry-run, a shared helper...) is therefore never
// authorized by omission. Extending this list is a deliberate, reviewed decision.
const T2_ALLOWED_MODULES = [
  T2_ENTRY,
  "src/repositories/public-publications.ts",
  "src/repositories/public-database.ts",
  "db/public-views.ts",
];

// The only file allowed to read the public connection string.
const PUBLIC_ENV_READER = "src/repositories/public-database.ts";

// The only file under src/app/ allowed to be a Client Component (T4-P2-D02).
const CLIENT_COMPONENT_ALLOWLIST = ["src/app/error.tsx"];

// Source trees in which a "use client" directive is only accepted when the file is in
// the allowlist above (S3-D12 extends the rule from src/app/ to src/components/).
const CLIENT_RESTRICTED_PREFIXES = ["src/app/", "src/components/"];

// Repository paths (relative to the root, with "/" separators) that the Web app must never reach.
const FORBIDDEN_PATH_PREFIXES = [
  "src/editorial/import-writer",
  "src/repositories/editorial-import-writer",
  "src/repositories/editorial-reference-locks",
  "src/services/editorial-import",
  "scripts/",
  "db/migrations",
  "drizzle/",
  "drizzle.config",
];

// Bare package specifiers that open database connections or run migrations.
const FORBIDDEN_PACKAGES = ["pg", "drizzle-orm", "drizzle-kit", "postgres"];

// Exact package specifiers the T2 closure may import (S1-F02-FIX-AST). Deny by default:
// any other package, Node built-ins included ("node:fs" could read .env files), is a
// violation. This list is not derived from the imports found; extending it is a
// reviewed decision, like T2_ALLOWED_MODULES.
const T2_ALLOWED_PACKAGES = [
  "pg",
  "drizzle-orm",
  "drizzle-orm/node-postgres",
  "drizzle-orm/pg-core",
];

// Node built-ins that hand over the environment or load / evaluate code. Forbidden in
// the app and client zones (the T2 zone rejects every unlisted package anyway).
const FORBIDDEN_BUILTINS = [
  "process",
  "module",
  "vm",
  "worker_threads",
  "child_process",
];

// Environment policy (static analysis, not a guarantee against every leak):
//
// - APP_DATABASE_URL is the only connection variable of the public read path, and
//   only src/repositories/public-database.ts (inside the T2 zone) may read it.
// - Next.js configuration variables are always allowed.
// - In the T2 zone, every other variable is rejected (T2 needs nothing else), and the
//   only accepted form is `process.env.NAME` (not computed, not optional).
// - In the app and client zones, any variable that looks like a secret or a
//   connection setting is rejected; other variables are not restricted here.
// - Env accesses the analysis cannot resolve (computed keys, aliasing, spreading)
//   are reported in every zone.
const ALLOWED_ENV_NAMES = [/^NODE_ENV$/, /^NEXT_RUNTIME$/, /^NEXT_PUBLIC_\w+$/];
const SENSITIVE_ENV_NAME =
  /DATABASE|POSTGRES|^PG|PASSWORD|SECRET|TOKEN|CREDENTIAL|CONNECTION|_DSN$|PRIVATE_KEY|API_KEY/i;

const ALL_ZONES = ["app", "t2", "client", "presentation"] as const;

// Zones in which each sensitive construct found by the analysis is rejected.
// The T2 closure is the strictest: four known modules that need none of these.
// In the app and client zones, ordinary code (`items[index]`, a literal dynamic
// import, which the graph walk then checks) stays allowed.
const CONSTRUCT_POLICY: Record<ConstructKind, readonly Zone[]> = {
  "unresolved-env": ALL_ZONES,
  "process-member": ALL_ZONES,
  "global-object": ALL_ZONES,
  reflect: ALL_ZONES,
  eval: ALL_ZONES,
  "function-constructor": ALL_ZONES,
  require: ALL_ZONES,
  commonjs: ALL_ZONES,
  "computed-dynamic-import": ALL_ZONES,
  "constructor-access": ALL_ZONES,
  "import-meta": ["t2"],
  "dynamic-import": ["t2"],
  "prototype-reflection": ["t2"],
  "computed-member": ["t2"],
};

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];

type Zone = "app" | "t2" | "client" | "presentation";

interface ScanConfig {
  root: string;
  t2Entry: string;
  t2Allowed: string[];
  publicEnvReader: string;
  clientAllowlist: string[];
}

interface Violation {
  file: string;
  detail: string;
}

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

// A module is a Client Component when "use client" belongs to its directive prologue,
// at any position among the leading directives, like in Next.js (S1-AST-04). The
// prologue is a fact of the AST analysis; an unparsable file has none and is rejected
// by analysisViolations.
function hasClientDirective(analysis: SourceAnalysis): boolean {
  return analysis.directives.includes("use client");
}

function resolveRelative(
  fromFile: string,
  specifier: string,
): string | undefined {
  const base = path.resolve(path.dirname(fromFile), specifier);
  // NodeNext-style code may import "./x.js" for "./x.ts".
  const withoutJs = base.replace(/\.(m?js)$/, "");
  const candidates = [
    base,
    ...SOURCE_EXTENSIONS.map((ext) => base + ext),
    ...SOURCE_EXTENSIONS.map((ext) => withoutJs + ext),
    ...SOURCE_EXTENSIONS.map((ext) => path.join(base, "index" + ext)),
  ];
  return candidates.find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );
}

function packageNameOf(specifier: string): string {
  if (specifier.startsWith("node:")) return specifier;
  // Scoped packages ("@scope/name") are not a concern for the forbidden list.
  return specifier.split("/")[0] ?? specifier;
}

function envNameViolation(
  name: string,
  zone: Zone,
  repoPath: string,
  config: ScanConfig,
): string | undefined {
  if (name === "APP_DATABASE_URL") {
    return zone === "t2" && repoPath === config.publicEnvReader
      ? undefined
      : `reads APP_DATABASE_URL outside ${config.publicEnvReader} (zone ${zone})`;
  }
  if (ALLOWED_ENV_NAMES.some((pattern) => pattern.test(name))) return undefined;
  if (zone === "t2") return `reads unauthorized env name ${name} (zone t2)`;
  if (SENSITIVE_ENV_NAME.test(name))
    return `reads forbidden env name ${name} (zone ${zone})`;
  return undefined;
}

// Applies the zone policy to the facts collected by the syntactic analysis.
function analysisViolations(
  analysis: SourceAnalysis,
  zone: Zone,
  repoPath: string,
  config: ScanConfig,
): string[] {
  // A file that cannot be parsed is never silently skipped.
  if (analysis.parseError !== undefined)
    return [`cannot parse: ${analysis.parseError} (zone ${zone})`];

  const details: string[] = [];
  for (const name of envNamesOf(analysis)) {
    const detail = envNameViolation(name, zone, repoPath, config);
    if (detail) details.push(detail);
  }
  if (zone === "t2") {
    for (const read of analysis.envReads) {
      if (!read.canonical)
        details.push(
          `non-canonical env access ${read.text}: only process.env.NAME is allowed (zone t2)`,
        );
    }
  }
  for (const construct of analysis.constructs) {
    if (!CONSTRUCT_POLICY[construct.kind].includes(zone)) continue;
    details.push(
      construct.kind === "unresolved-env"
        ? `unresolvable env access: ${construct.description} (zone ${zone})`
        : `forbidden construct (${construct.kind}): ${construct.description} (zone ${zone})`,
    );
  }
  return details;
}

// Policy for a bare (non-relative) module specifier.
function packageViolation(specifier: string, zone: Zone): string | undefined {
  const packageName = packageNameOf(specifier);
  if (zone === "t2") {
    if (T2_ALLOWED_PACKAGES.includes(specifier)) return undefined;
    return FORBIDDEN_PACKAGES.includes(packageName)
      ? `imports forbidden package ${specifier} (zone t2)`
      : `T2 closure imports unlisted package ${specifier} (zone t2)`;
  }
  if (FORBIDDEN_PACKAGES.includes(packageName))
    return `imports forbidden package ${specifier} (zone ${zone})`;
  const builtin = specifier.replace(/^node:/, "").split("/")[0] ?? "";
  if (FORBIDDEN_BUILTINS.includes(builtin))
    return `imports forbidden built-in ${specifier} (zone ${zone})`;
  return undefined;
}

function collectViolations(
  entryFiles: string[],
  config: ScanConfig,
  // Modules always analysed as the T2 zone, even when no page imports them yet.
  t2Roots: string[] = [],
  // Presentation components (src/components/), always analysed as the presentation
  // zone, even when no route imports them yet (S3-D12).
  presentationRoots: string[] = [],
): Violation[] {
  const toRepoPath = (absolute: string) =>
    path.relative(config.root, absolute).split(path.sep).join("/");

  const violations: Violation[] = [];
  const visited = new Set<string>();
  // Each queue item carries the zone in which the file is being analysed:
  // the same file may legitimately be analysed in several zones.
  const queue: Array<{ file: string; zone: Zone }> = [];

  // One parse per file: the facts (directive prologue, imports, env reads) do not
  // depend on the zone, so the classification and the zone policy share them.
  const analyses = new Map<string, SourceAnalysis>();
  const analysisOf = (file: string): SourceAnalysis => {
    let analysis = analyses.get(file);
    if (analysis === undefined) {
      analysis = analyseFile(file);
      analyses.set(file, analysis);
    }
    return analysis;
  };

  for (const file of entryFiles) {
    const zone = hasClientDirective(analysisOf(file)) ? "client" : "app";
    queue.push({ file, zone });
  }
  for (const file of t2Roots) queue.push({ file, zone: "t2" });
  for (const file of presentationRoots) {
    // A root that declares "use client" is analysed (and rejected) as a client module.
    const zone = hasClientDirective(analysisOf(file))
      ? "client"
      : "presentation";
    queue.push({ file, zone });
  }

  while (queue.length > 0) {
    const { file, zone } = queue.pop()!;
    const key = `${zone}:${file}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const analysis = analysisOf(file);
    const repoPath = toRepoPath(file);

    // A "use client" directive anywhere in the graph switches to the client zone,
    // and is only accepted in the explicit allowlist (when under src/app/).
    if (hasClientDirective(analysis)) {
      if (
        CLIENT_RESTRICTED_PREFIXES.some((prefix) =>
          repoPath.startsWith(prefix),
        ) &&
        !config.clientAllowlist.includes(repoPath)
      ) {
        violations.push({
          file: repoPath,
          detail: "declares 'use client' outside the allowlist",
        });
      }
      if (zone !== "client") {
        queue.push({ file, zone: "client" });
        continue;
      }
    }

    // The same facts feed the classification, the env policy and the graph.
    for (const detail of analysisViolations(analysis, zone, repoPath, config)) {
      violations.push({ file: repoPath, detail });
    }

    for (const specifier of specifiersOf(analysis)) {
      if (!specifier.startsWith(".")) {
        const detail = packageViolation(specifier, zone);
        if (detail) violations.push({ file: repoPath, detail });
        continue;
      }

      const resolved = resolveRelative(file, specifier);
      const resolvedPath = toRepoPath(
        resolved ?? path.resolve(path.dirname(file), specifier),
      );

      if (FORBIDDEN_PATH_PREFIXES.some((p) => resolvedPath.startsWith(p))) {
        violations.push({
          file: repoPath,
          detail: `imports forbidden ${resolved ? "module" : "path"} ${resolvedPath}`,
        });
        continue;
      }
      if (!resolved) continue;

      // Deny by default inside the T2 zone: only the listed public modules may be reached.
      if (zone === "t2" && !config.t2Allowed.includes(resolvedPath)) {
        violations.push({
          file: repoPath,
          detail: `T2 closure reaches ${resolvedPath}, which is not in the T2 allowlist`,
        });
        continue;
      }

      // Presentation components never reach T2, directly or through a helper: the
      // routes read the data and pass plain props (S3-D01).
      if (
        zone === "presentation" &&
        (resolvedPath === config.t2Entry ||
          config.t2Allowed.includes(resolvedPath))
      ) {
        violations.push({
          file: repoPath,
          detail: `presentation component reaches the T2 module ${resolvedPath}`,
        });
        continue;
      }

      if (resolvedPath === config.t2Entry) {
        if (zone === "client") {
          violations.push({
            file: repoPath,
            detail: `client component imports the server-only entry ${resolvedPath}`,
          });
          continue;
        }
        // The only door from app code into the T2 zone.
        queue.push({ file: resolved, zone: "t2" });
        continue;
      }

      // Non-source assets (e.g. CSS Modules) are not traversed nor parsed as code.
      // In the T2 zone they never get here: the allowlist above only lists .ts modules.
      if (!SOURCE_EXTENSIONS.includes(path.extname(resolved))) continue;

      // Inside the T2 closure, everything stays in the T2 zone; elsewhere the
      // importer's zone is kept (so DB packages remain forbidden).
      queue.push({ file: resolved, zone });
    }
  }

  return violations;
}

const repoConfig: ScanConfig = {
  root: process.cwd(),
  t2Entry: T2_ENTRY,
  t2Allowed: T2_ALLOWED_MODULES,
  publicEnvReader: PUBLIC_ENV_READER,
  clientAllowlist: CLIENT_COMPONENT_ALLOWLIST,
};

const appDir = path.join(repoConfig.root, "src", "app");
const componentsDir = path.join(repoConfig.root, "src", "components");

// --- Real repository -------------------------------------------------------

test("src/app only reaches non-privileged modules", () => {
  const entries = listSourceFiles(appDir);
  assert.ok(entries.length > 0, "expected source files under src/app");
  assert.deepEqual(collectViolations(entries, repoConfig), []);
});

test("the real T2 closure is analysed on its own, without any consuming page", () => {
  // Roots are the app files plus the real service, so the closure is validated
  // even while no page imports it (S1-F01).
  const t2Root = path.join(repoConfig.root, T2_ENTRY);
  assert.deepEqual(collectViolations([], repoConfig, [t2Root]), []);
});

test("the real T2 closure reads only APP_DATABASE_URL, only in the public env reader", () => {
  const t2Root = path.join(repoConfig.root, T2_ENTRY);
  const seen = new Set<string>();
  const queue = [t2Root];
  const reads: string[] = [];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const repoPath = path
      .relative(repoConfig.root, file)
      .split(path.sep)
      .join("/");
    const analysis = analyseFile(file);
    // Every real T2 module parses and contains no sensitive construct at all.
    assert.equal(analysis.parseError, undefined, repoPath);
    assert.deepEqual(analysis.constructs, [], repoPath);
    // Every env read of the closure is in the canonical form.
    assert.ok(
      analysis.envReads.every((read) => read.canonical),
      `${repoPath}: ${JSON.stringify(analysis.envReads)}`,
    );
    for (const name of envNamesOf(analysis)) reads.push(`${repoPath}:${name}`);
    // Bare packages of the real closure stay inside the T2 package allowlist.
    for (const specifier of specifiersOf(analysis)) {
      if (!specifier.startsWith("."))
        assert.ok(
          T2_ALLOWED_PACKAGES.includes(specifier),
          `${repoPath}: ${specifier}`,
        );
    }
    for (const specifier of specifiersOf(analysis)) {
      if (!specifier.startsWith(".")) continue;
      const resolved = resolveRelative(file, specifier);
      if (resolved) queue.push(resolved);
    }
  }
  // The real closure is exactly the allowlist: nothing unlisted is reachable, and no
  // listed module is dead authorization.
  const closure = [...seen]
    .map((file) =>
      path.relative(repoConfig.root, file).split(path.sep).join("/"),
    )
    .sort();
  assert.deepEqual(closure, [...T2_ALLOWED_MODULES].sort());
  assert.deepEqual(reads, [`${PUBLIC_ENV_READER}:APP_DATABASE_URL`]);
});

test("the allowed T2 entry and public env reader exist where the guard expects them", () => {
  // Protects against a rename silently turning the allowlist into dead config.
  assert.ok(existsSync(path.join(repoConfig.root, T2_ENTRY)));
  assert.ok(existsSync(path.join(repoConfig.root, PUBLIC_ENV_READER)));
});

test("only allowlisted files under src/app declare a client directive", () => {
  const clientFiles = listSourceFiles(appDir)
    .filter((file) => hasClientDirective(analyseFile(file)))
    .map((file) =>
      path.relative(repoConfig.root, file).split(path.sep).join("/"),
    );
  for (const file of clientFiles) {
    assert.ok(
      CLIENT_COMPONENT_ALLOWLIST.includes(file),
      `${file} must not be a Client Component`,
    );
  }
});

// --- Presentation components (T4-P3/S3, S3-D12) ------------------------------

test("S3: every file under src/components is a presentation root and passes the policy", () => {
  const roots = listSourceFiles(componentsDir);
  assert.ok(roots.length > 0, "expected source files under src/components");
  assert.deepEqual(collectViolations([], repoConfig, [], roots), []);
});

test("S3: the app routes and the components pass together, as the build sees them", () => {
  const entries = listSourceFiles(appDir);
  const roots = listSourceFiles(componentsDir);
  assert.deepEqual(collectViolations(entries, repoConfig, [], roots), []);
});

test("S3: no file under src/components declares a client directive", () => {
  const clientFiles = listSourceFiles(componentsDir)
    .filter((file) => hasClientDirective(analyseFile(file)))
    .map((file) =>
      path.relative(repoConfig.root, file).split(path.sep).join("/"),
    );
  assert.deepEqual(clientFiles, []);
});

test("S3: a component's relative imports stay inside src/components, the S2 facade or stylesheets", () => {
  // Independent of the zone logic above: an explicit allowlist of resolved
  // destinations, which also covers type-only imports (T2 DTOs are never imported
  // by components: they declare their own minimal props, S3-D01).
  const allowedFacade = path.join(
    repoConfig.root,
    "src",
    "markdown",
    "render-section.ts",
  );
  for (const file of listSourceFiles(componentsDir)) {
    const analysis = analyseFile(file);
    assert.equal(analysis.parseError, undefined, file);
    for (const specifier of specifiersOf(analysis)) {
      if (!specifier.startsWith(".")) continue;
      if (specifier.endsWith(".css")) continue;
      const resolved = resolveRelative(file, specifier);
      assert.ok(resolved, `${file}: cannot resolve ${specifier}`);
      const insideComponents = !path
        .relative(componentsDir, resolved)
        .startsWith("..");
      assert.ok(
        insideComponents || resolved === allowedFacade,
        `${file} imports ${specifier}`,
      );
    }
  }
});

test("the allowlisted client error boundary imports no local module", () => {
  // error.tsx may only depend on packages (react, next); no service, no data code.
  for (const relative of CLIENT_COMPONENT_ALLOWLIST) {
    const absolute = path.join(repoConfig.root, relative);
    if (!existsSync(absolute)) continue;
    const analysis = analyseFile(absolute);
    assert.equal(analysis.parseError, undefined, relative);
    const local = specifiersOf(analysis).filter((specifier) =>
      specifier.startsWith("."),
    );
    // CSS Modules are presentation only and are not traversed.
    assert.deepEqual(
      local.filter((specifier) => !specifier.endsWith(".css")),
      [],
      `${relative} must not import local modules`,
    );
  }
});

// --- Markdown renderer (T4-P3/S2, S2-D03) ------------------------------------
//
// The public renderer facade is declared as an independent root, like the T2
// service: its real closure is checked even while no page imports it (S3).
// Two policies apply to it:
//   1. the general S1 policy of the app zone (it is meant for Server Components);
//   2. a renderer-specific deny-by-default policy: the closure is exactly
//      RENDERER_MODULES, packages are listed explicitly, and no environment
//      access, sensitive construct or client directive is admitted. This is what
//      keeps T2, the private D03 engine, PostgreSQL and secrets out of it: the app
//      zone alone would still allow reaching src/editorial/parse.ts, for example.
//
// The shared S1 analysis records type-only imports as edges too (stricter). To
// prove that the closure is made of real runtime dependencies, and not only of
// imports erased at compile time, runtimeImports() below lists the value imports
// separately. It does not change the S1 analyser.

const RENDERER_ENTRY = "src/markdown/render-section.ts";

// Deny-by-default list of the modules the renderer closure must be made of.
const RENDERER_MODULES = [
  RENDERER_ENTRY,
  "src/markdown/section-tree.ts",
  "src/markdown/link-destination.ts",
];

// Packages the renderer may import at runtime, and type-only packages.
const RENDERER_RUNTIME_PACKAGES = ["react", "mdast-util-from-markdown"];
const RENDERER_TYPE_PACKAGES = ["mdast"];

// Areas the renderer must never reach, whatever the allowlist says (defence in
// depth, and readable intent): T2, repositories, D03, scripts and the database.
const RENDERER_FORBIDDEN_PREFIXES = [
  "src/services/",
  "src/repositories/",
  "src/editorial/",
  "db/",
  "scripts/",
  "drizzle",
];

// Value (runtime) import specifiers of a TypeScript module: `import type`,
// imports whose specifiers are all `type`, and `export type ... from` are erased
// by the compiler and therefore skipped.
function runtimeImports(file: string): string[] {
  const program = parseModule(readFileSync(file, "utf8"), {
    sourceType: "module",
    plugins: ["typescript"],
    errorRecovery: false,
  }).program;
  const specifiers: string[] = [];
  for (const statement of program.body) {
    if (statement.type === "ImportDeclaration") {
      if (statement.importKind === "type") continue;
      const values = statement.specifiers.filter(
        (specifier) =>
          specifier.type !== "ImportSpecifier" ||
          specifier.importKind !== "type",
      );
      // `import "x"` (no specifier) is a runtime side-effect import.
      if (statement.specifiers.length > 0 && values.length === 0) continue;
      specifiers.push(statement.source.value);
    } else if (
      (statement.type === "ExportNamedDeclaration" ||
        statement.type === "ExportAllDeclaration") &&
      statement.source
    ) {
      if (statement.exportKind === "type") continue;
      specifiers.push(statement.source.value);
    }
  }
  return specifiers;
}

interface RendererScan {
  // Repo-relative modules reached through any import (the S1 analysis).
  closure: string[];
  // Repo-relative modules reached through runtime imports only.
  runtimeClosure: string[];
  runtimePackages: string[];
  problems: string[];
}

function scanRenderer(root: string, entry: string): RendererScan {
  const toRepoPath = (absolute: string) =>
    path.relative(root, absolute).split(path.sep).join("/");
  const problems: string[] = [];
  const packages = new Set<string>();

  const walk = (
    specifiersOfFile: (file: string) => string[],
    onFile: (file: string, repoPath: string) => void,
  ): string[] => {
    const seen = new Set<string>();
    const queue = [path.join(root, entry)];
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      const repoPath = toRepoPath(file);
      onFile(file, repoPath);
      for (const specifier of specifiersOfFile(file)) {
        if (!specifier.startsWith(".")) continue;
        const resolved = resolveRelative(file, specifier);
        const target = toRepoPath(
          resolved ?? path.resolve(path.dirname(file), specifier),
        );
        if (RENDERER_FORBIDDEN_PREFIXES.some((p) => target.startsWith(p)))
          problems.push(`${repoPath}: renderer reaches forbidden ${target}`);
        if (!RENDERER_MODULES.includes(target))
          problems.push(`${repoPath}: renderer reaches unlisted ${target}`);
        if (resolved && RENDERER_MODULES.includes(target)) queue.push(resolved);
      }
    }
    return [...seen].map(toRepoPath).sort();
  };

  // 1. Every import, as seen by the shared S1 analysis.
  const closure = walk(
    (file) => {
      const analysis = analyseFile(file);
      return analysis.parseError === undefined ? specifiersOf(analysis) : [];
    },
    (file, repoPath) => {
      const analysis = analyseFile(file);
      if (analysis.parseError !== undefined) {
        problems.push(`${repoPath}: cannot parse: ${analysis.parseError}`);
        return;
      }
      if (hasClientDirective(analysis))
        problems.push(`${repoPath}: renderer module declares 'use client'`);
      for (const read of analysis.envReads)
        problems.push(`${repoPath}: renderer reads env ${read.text}`);
      for (const name of analysis.dbUrlMentions)
        problems.push(`${repoPath}: renderer mentions ${name}`);
      for (const construct of analysis.constructs)
        problems.push(
          `${repoPath}: renderer uses ${construct.kind}: ${construct.description}`,
        );
      for (const specifier of specifiersOf(analysis)) {
        if (specifier.startsWith(".")) continue;
        if (
          !RENDERER_RUNTIME_PACKAGES.includes(specifier) &&
          !RENDERER_TYPE_PACKAGES.includes(specifier)
        )
          problems.push(
            `${repoPath}: renderer imports unlisted package ${specifier}`,
          );
      }
    },
  );

  // 2. Runtime imports only: the closure must not rest on erased type imports.
  const runtimeClosure = walk(
    (file) => {
      try {
        return runtimeImports(file);
      } catch (error) {
        problems.push(`${toRepoPath(file)}: cannot parse: ${String(error)}`);
        return [];
      }
    },
    (file, repoPath) => {
      let specifiers: string[] = [];
      try {
        specifiers = runtimeImports(file);
      } catch {
        return; // already reported
      }
      for (const specifier of specifiers) {
        if (specifier.startsWith(".")) continue;
        packages.add(specifier);
        if (!RENDERER_RUNTIME_PACKAGES.includes(specifier))
          problems.push(
            `${repoPath}: renderer imports ${specifier} at runtime, not in the runtime package list`,
          );
      }
    },
  );

  return {
    closure,
    runtimeClosure,
    runtimePackages: [...packages].sort(),
    problems: [...new Set(problems)],
  };
}

test("S2: the renderer facade passes the app-zone S1 policy as an independent root", () => {
  const rendererRoot = path.join(repoConfig.root, RENDERER_ENTRY);
  assert.ok(existsSync(rendererRoot), RENDERER_ENTRY);
  // Analysed as a Server Component entry would be: no client directive, so app zone.
  assert.equal(hasClientDirective(analyseFile(rendererRoot)), false);
  assert.deepEqual(collectViolations([rendererRoot], repoConfig), []);
});

test("S2: the real renderer closure is exactly its allowlist, through runtime imports", () => {
  const scan = scanRenderer(repoConfig.root, RENDERER_ENTRY);
  assert.deepEqual(scan.problems, []);
  // Parsing, policy, URL validation and React conversion are all reached...
  assert.deepEqual(scan.closure, [...RENDERER_MODULES].sort());
  // ...by real runtime imports, not only by type imports erased at compile time.
  assert.deepEqual(scan.runtimeClosure, [...RENDERER_MODULES].sort());
  assert.deepEqual(scan.runtimePackages, [...RENDERER_RUNTIME_PACKAGES].sort());
});

test("S2: the renderer closure reaches neither T2, D03, PostgreSQL nor secrets", () => {
  const scan = scanRenderer(repoConfig.root, RENDERER_ENTRY);
  for (const module of scan.closure) {
    assert.ok(!T2_ALLOWED_MODULES.includes(module), module);
    assert.ok(
      !RENDERER_FORBIDDEN_PREFIXES.some((p) => module.startsWith(p)),
      module,
    );
    const analysis = analyseFile(path.join(repoConfig.root, module));
    assert.deepEqual(analysis.envReads, [], module);
    assert.deepEqual([...envNamesOf(analysis)], [], module);
    assert.deepEqual(analysis.constructs, [], module);
    for (const specifier of specifiersOf(analysis))
      assert.ok(
        !FORBIDDEN_PACKAGES.includes(packageNameOf(specifier)) &&
          !T2_ALLOWED_PACKAGES.includes(specifier) &&
          !specifier.startsWith("node:"),
        `${module}: ${specifier}`,
      );
  }
});

// Self-checks: the renderer policy fails when it should.
function scanSyntheticRenderer(files: Record<string, string>): RendererScan {
  const tmp = mkdtempSync(path.join(tmpdir(), "renderer-"));
  try {
    for (const [relative, content] of Object.entries(files)) {
      const absolute = path.join(tmp, relative);
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, content);
    }
    return scanRenderer(tmp, RENDERER_ENTRY);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const RENDERER_FIXTURE: Record<string, string> = {
  "src/markdown/render-section.ts":
    'import { createElement } from "react";\nimport { toSafeSectionTree } from "./section-tree.js";\nexport const render = (m: string) => createElement("p", null, String(toSafeSectionTree(m)));\n',
  "src/markdown/section-tree.ts":
    'import { fromMarkdown } from "mdast-util-from-markdown";\nimport type { Root } from "mdast";\nimport { isAllowedLinkDestination } from "./link-destination.js";\nexport const toSafeSectionTree = (m: string): Root | boolean => isAllowedLinkDestination(m) && fromMarkdown(m);\n',
  "src/markdown/link-destination.ts":
    "export const isAllowedLinkDestination = (u: string) => u.length > 0;\n",
};

test("S2 self-check: the minimal renderer fixture passes", () => {
  const scan = scanSyntheticRenderer(RENDERER_FIXTURE);
  assert.deepEqual(scan.problems, []);
  assert.deepEqual(scan.runtimeClosure, [...RENDERER_MODULES].sort());
});

test("S2 self-check: reaching the D03 engine, T2, a repository or the database fails", () => {
  for (const [specifier, target] of [
    ["../editorial/parse.js", "src/editorial/parse.ts"],
    [
      "../services/public-publications.js",
      "src/services/public-publications.ts",
    ],
    [
      "../repositories/public-database.js",
      "src/repositories/public-database.ts",
    ],
    ["../../db/public-views.js", "db/public-views.ts"],
  ] as const) {
    const scan = scanSyntheticRenderer({
      ...RENDERER_FIXTURE,
      [target]: "export const x = 1;\n",
      "src/markdown/link-destination.ts": `import { x } from "${specifier}";\nexport const isAllowedLinkDestination = (u: string) => u.length > x;\n`,
    });
    assert.ok(
      scan.problems.some((p) => p.includes(`forbidden ${target}`)),
      `${specifier}: ${JSON.stringify(scan.problems)}`,
    );
  }
});

test("S2 self-check: a new unlisted helper is not authorized by omission", () => {
  const scan = scanSyntheticRenderer({
    ...RENDERER_FIXTURE,
    "src/markdown/helper.ts": "export const h = 1;\n",
    "src/markdown/link-destination.ts":
      'import { h } from "./helper.js";\nexport const isAllowedLinkDestination = (u: string) => u.length > h;\n',
  });
  assert.ok(
    scan.problems.some((p) => p.includes("unlisted src/markdown/helper.ts")),
    JSON.stringify(scan.problems),
  );
});

test("S2 self-check: database packages, Node built-ins and unlisted packages fail", () => {
  for (const specifier of ["pg", "drizzle-orm", "node:fs", "dotenv", "yaml"]) {
    const scan = scanSyntheticRenderer({
      ...RENDERER_FIXTURE,
      "src/markdown/link-destination.ts": `import x from "${specifier}";\nexport const isAllowedLinkDestination = (u: string) => u.length > 0 && Boolean(x);\n`,
    });
    assert.ok(
      scan.problems.some((p) => p.includes(`package ${specifier}`)),
      `${specifier}: ${JSON.stringify(scan.problems)}`,
    );
  }
});

test("S2 self-check: environment reads, secret mentions, constructs and client directives fail", () => {
  for (const [label, source, expected] of [
    [
      "env",
      "export const isAllowedLinkDestination = () => process.env.NODE_ENV;\n",
      "reads env",
    ],
    [
      "db url",
      'export const isAllowedLinkDestination = () => "APP_DATABASE_URL";\n',
      "mentions APP_DATABASE_URL",
    ],
    [
      "eval",
      "export const isAllowedLinkDestination = (u: string) => eval(u);\n",
      "uses eval",
    ],
    [
      "client",
      '"use client";\nexport const isAllowedLinkDestination = () => true;\n',
      "declares 'use client'",
    ],
  ] as const) {
    const scan = scanSyntheticRenderer({
      ...RENDERER_FIXTURE,
      "src/markdown/link-destination.ts": source,
    });
    assert.ok(
      scan.problems.some((p) => p.includes(expected)),
      `${label}: ${JSON.stringify(scan.problems)}`,
    );
  }
});

test("S2 self-check: a closure held only by type imports is not a runtime closure", () => {
  const scan = scanSyntheticRenderer({
    ...RENDERER_FIXTURE,
    "src/markdown/render-section.ts":
      'import { createElement } from "react";\nimport type { toSafeSectionTree } from "./section-tree.js";\nexport type T = typeof toSafeSectionTree;\nexport const render = () => createElement("p");\n',
  });
  // The S1 view still sees every module, the runtime view does not.
  assert.deepEqual(scan.closure, [...RENDERER_MODULES].sort());
  assert.deepEqual(scan.runtimeClosure, [RENDERER_ENTRY]);
});

// --- Self-checks: the guard is not vacuous --------------------------------

// Builds a throw-away project mirroring the repository layout and scans its app.
function scanSynthetic(files: Record<string, string>): Violation[] {
  const tmp = mkdtempSync(path.join(tmpdir(), "boundary-"));
  try {
    for (const [relative, content] of Object.entries(files)) {
      const absolute = path.join(tmp, relative);
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, content);
    }
    const entries = listSourceFiles(path.join(tmp, "src", "app"));
    // Like the real test: the T2 service is a root even when no page imports it.
    const t2Roots = [path.join(tmp, T2_ENTRY)].filter((file) =>
      existsSync(file),
    );
    // And every file under src/components is a presentation root (S3-D12).
    const presentationRoots = listSourceFiles(
      path.join(tmp, "src", "components"),
    );
    return collectViolations(
      entries,
      { ...repoConfig, root: tmp },
      t2Roots,
      presentationRoots,
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// A minimal T2 closure: entry -> repository -> database module reading the env.
const T2_FIXTURE: Record<string, string> = {
  "src/services/public-publications.ts":
    'import { repo } from "../repositories/public-publications.js";\nexport const read = () => repo;\n',
  "src/repositories/public-publications.ts":
    'import { eq } from "drizzle-orm";\nimport { getPublicDb } from "./public-database.js";\nexport const repo = [eq, getPublicDb];\n',
  "src/repositories/public-database.ts":
    'import pg from "pg";\nexport const getPublicDb = () => pg && process.env.APP_DATABASE_URL;\n',
};

test("a Server Component may import the T2 entry (positive case)", () => {
  assert.deepEqual(
    scanSynthetic({
      ...T2_FIXTURE,
      "src/app/galerie/page.tsx":
        'import { read } from "../../services/public-publications.js";\nexport default () => read();\n',
    }),
    [],
  );
});

test("a page importing pg directly is rejected", () => {
  const violations = scanSynthetic({
    "src/app/page.tsx": 'import pg from "pg";\nexport default () => pg;\n',
  });
  assert.equal(violations.length, 1);
  assert.match(violations[0]!.detail, /forbidden package pg/);
});

test("a page importing a repository directly bypasses the service and is rejected", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/app/page.tsx":
      'import { repo } from "../repositories/public-publications.js";\nexport default () => repo;\n',
  });
  assert.ok(
    violations.some((v) => /forbidden package drizzle-orm/.test(v.detail)),
    JSON.stringify(violations),
  );
});

test("a page reading APP_DATABASE_URL itself is rejected", () => {
  const violations = scanSynthetic({
    "src/app/page.tsx": "export default () => process.env.APP_DATABASE_URL;\n",
  });
  assert.equal(violations.length, 1);
  assert.match(violations[0]!.detail, /APP_DATABASE_URL/);
});

test("the T2 closure may not read APP_DATABASE_URL outside the public env reader", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/services/public-publications.ts":
      T2_FIXTURE["src/services/public-publications.ts"] +
      "export const leak = process.env.APP_DATABASE_URL;\n",
    "src/app/page.tsx":
      'import { read } from "../services/public-publications.js";\nexport default () => read();\n',
  });
  assert.equal(violations.length, 1);
  assert.equal(violations[0]!.file, "src/services/public-publications.ts");
});

test("the T2 closure may not reach privileged modules (transitive)", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    // The repository transitively reaches the D03 import writer.
    "src/repositories/public-database.ts":
      'import { w } from "../editorial/import-writer.js";\nexport const getPublicDb = () => w;\n',
    "src/editorial/import-writer.ts": "export const w = 1;\n",
    "src/app/page.tsx":
      'import { read } from "../services/public-publications.js";\nexport default () => read();\n',
  });
  assert.ok(
    violations.some((v) =>
      /forbidden module src\/editorial\/import-writer/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
});

test("the T2 closure may not import drizzle-kit or scripts", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-database.ts":
      'import "drizzle-kit";\nimport "../../scripts/migrate.js";\nexport const getPublicDb = () => process.env.APP_DATABASE_URL;\n',
    "scripts/migrate.ts": "export {};\n",
    "src/app/page.tsx":
      'import { read } from "../services/public-publications.js";\nexport default () => read();\n',
  });
  assert.ok(violations.some((v) => /drizzle-kit/.test(v.detail)));
  assert.ok(violations.some((v) => /scripts\/migrate/.test(v.detail)));
});

test("a Client Component importing the T2 entry is rejected", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/app/error.tsx":
      '"use client";\nimport { read } from "../services/public-publications.js";\nexport default () => read();\n',
  });
  assert.equal(violations.length, 1);
  assert.match(violations[0]!.detail, /client component imports/);
});

test("a Client Component reaching the T2 entry through a shared module is rejected", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/app/helper.ts":
      'import { read } from "../services/public-publications.js";\nexport const h = read;\n',
    "src/app/error.tsx":
      '"use client";\nimport { h } from "./helper.js";\nexport default () => h;\n',
  });
  // The helper is a plain module: in the client zone it must not reach the entry.
  assert.ok(
    violations.some((v) => /client component imports/.test(v.detail)),
    JSON.stringify(violations),
  );
});

test("a Server Component importing a Client Component that imports the service is rejected", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/app/widget.tsx":
      '"use client";\nimport { read } from "../services/public-publications.js";\nexport default () => read();\n',
    "src/app/page.tsx":
      'import Widget from "./widget.js";\nexport default () => Widget;\n',
  });
  assert.ok(violations.some((v) => /outside the allowlist/.test(v.detail)));
  assert.ok(violations.some((v) => /client component imports/.test(v.detail)));
});

test("'use client' is rejected on any file outside the allowlist", () => {
  const violations = scanSynthetic({
    "src/app/page.tsx": '"use client";\nexport default () => null;\n',
  });
  assert.equal(violations.length, 1);
  assert.match(violations[0]!.detail, /outside the allowlist/);
});

test("the allowlisted error boundary may be a Client Component without service imports", () => {
  assert.deepEqual(
    scanSynthetic({
      "src/app/error.tsx": '"use client";\nexport default () => null;\n',
    }),
    [],
  );
});

test("a client directive preceded by comments is still detected", () => {
  assert.equal(
    hasClientDirective(
      analyseSource(
        '// comment\n/* block */\n"use client";\nexport {};\n',
        "c.tsx",
      ),
    ),
    true,
  );
  // After another statement, the string is not part of the prologue.
  assert.equal(
    hasClientDirective(analyseSource('export {};\n"use client";\n', "c.tsx")),
    false,
  );
});

// --- S1-AST-04: "use client" anywhere in the directive prologue -------------
//
// Next.js 16.4.5 (SWC transform, checked with a throw-away probe outside the project)
// classifies a module as a Client Component when "use client" is one of its leading
// directives, at any position, comparing the decoded string value. A string assigned
// to a variable or a directive inside a function does not classify the module. A
// top-level "use client" after another statement or in parentheses is a build error
// in Next.js, not a classification (documented limit, not tested here).

interface PrologueCase {
  label: string;
  prologue: string;
  client: boolean;
}

const PROLOGUE_CASES: PrologueCase[] = [
  { label: "alone", prologue: '"use client";\n', client: true },
  {
    label: "after another directive (Codex counter-example)",
    prologue: '"use strict";\n"use client";\n',
    client: true,
  },
  {
    label: "several directives with comments in between",
    prologue:
      "\uFEFF// leading comment\n\"use strict\";\n/* block */\n'use something';\n// between\n'use client';\n",
    client: true,
  },
  {
    label: "without semicolon",
    prologue: '"use strict"\n"use client"\n',
    client: true,
  },
  {
    label: "escaped spelling (decoded value, as Next.js does)",
    prologue: '"use strict";\n"use \\x63lient";\n',
    client: true,
  },
  { label: "server module without directive", prologue: "", client: false },
  {
    label: "server module with another directive only",
    prologue: '"use strict";\n',
    client: false,
  },
];

// Bodies placed after the prologue; both import the real-shaped T2 service.
const IMPORTS_T2 =
  'import { read } from "../services/public-publications.js";\n';

// A module that is NOT a Client Component whatever its strings say.
const NOT_A_DIRECTIVE: Array<{ label: string; code: string }> = [
  {
    label: "ordinary string containing the text",
    code:
      IMPORTS_T2 +
      'const marker = "use client";\nexport default () => [marker, read()];\n',
  },
  {
    label: "directive inside a nested function",
    code:
      IMPORTS_T2 +
      'export function f() {\n  "use client";\n  return read();\n}\nexport default f;\n',
  },
  {
    label: "JSX text and template containing the text",
    code:
      IMPORTS_T2 +
      "export default () => <p>use client {`use client`} {read()}</p>;\n",
  },
];

const CLIENT_REJECTED = /declares 'use client' outside the allowlist/;
const CLIENT_IMPORTS_T2 = /client component imports the server-only entry/;

function assertClientGuarantees(
  violations: Violation[],
  clientFile: string,
  context: string,
) {
  const details = JSON.stringify(violations);
  assert.ok(
    violations.some(
      (v) => v.file === clientFile && CLIENT_REJECTED.test(v.detail),
    ),
    `${context}: unlisted Client Component not rejected: ${details}`,
  );
  assert.ok(
    violations.some(
      (v) => v.file === clientFile && CLIENT_IMPORTS_T2.test(v.detail),
    ),
    `${context}: T2 access from a Client Component not rejected: ${details}`,
  );
}

test("S1-AST-04: a Client Component is classified from the whole directive prologue (page entry)", () => {
  for (const c of PROLOGUE_CASES) {
    const violations = scanSynthetic({
      ...T2_FIXTURE,
      "src/app/page.tsx":
        c.prologue + IMPORTS_T2 + "export default () => read();\n",
    });
    if (c.client)
      assertClientGuarantees(violations, "src/app/page.tsx", c.label);
    // A Server Component may import the T2 entry: nothing to report.
    else assert.deepEqual(violations, [], c.label);
  }
});

test("S1-AST-04: a Client Component reached transitively is classified from its prologue", () => {
  for (const c of PROLOGUE_CASES) {
    const violations = scanSynthetic({
      ...T2_FIXTURE,
      // page (server) -> helper (server) -> widget
      "src/app/page.tsx":
        'import { helper } from "./helper.js";\nexport default () => helper;\n',
      "src/app/helper.ts":
        'import Widget from "./widget.js";\nexport const helper = Widget;\n',
      "src/app/widget.tsx":
        c.prologue + IMPORTS_T2 + "export default () => read();\n",
    });
    if (c.client)
      assertClientGuarantees(violations, "src/app/widget.tsx", c.label);
    else assert.deepEqual(violations, [], c.label);
  }
});

test("S1-AST-04: strings that are not module directives never classify a Client Component", () => {
  for (const c of NOT_A_DIRECTIVE) {
    for (const file of ["src/app/page.tsx", "src/app/widget.tsx"]) {
      const files: Record<string, string> = { ...T2_FIXTURE, [file]: c.code };
      if (file !== "src/app/page.tsx")
        files["src/app/page.tsx"] =
          'import Widget from "./widget.js";\nexport default () => Widget;\n';
      assert.deepEqual(scanSynthetic(files), [], `${file} / ${c.label}`);
    }
  }
});

test("S1-AST-04: the error.tsx exception holds for any prologue, and T2 stays forbidden there", () => {
  const prologue = '"use strict";\n// comment\n"use client";\n';
  assert.deepEqual(
    scanSynthetic({
      "src/app/error.tsx": prologue + "export default () => null;\n",
    }),
    [],
  );
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/app/error.tsx":
      prologue + IMPORTS_T2 + "export default () => read();\n",
  });
  assert.equal(violations.length, 1, JSON.stringify(violations));
  assert.equal(violations[0]!.file, "src/app/error.tsx");
  assert.match(violations[0]!.detail, CLIENT_IMPORTS_T2);
});

test("S1-AST-04: the analysis lists the module prologue only, in order, decoded", () => {
  const directivesOf = (source: string) =>
    analyseSource(source, "m.tsx").directives;
  assert.deepEqual(
    directivesOf("\"use strict\";\n// c\n'use \\x63lient';\nexport {};\n"),
    ["use strict", "use client"],
  );
  assert.deepEqual(
    directivesOf('export function f() { "use client"; }\n"use client";\n'),
    [],
  );
  assert.deepEqual(directivesOf('("use client");\nexport {};\n'), []);
  assert.deepEqual(
    directivesOf('const s = "use client";\nexport default s;\n'),
    [],
  );
});

test("S1-AST-04: an unparsable module is rejected, never classified by its first line", () => {
  const violations = scanSynthetic({
    "src/app/page.tsx":
      '"use strict";\n"use client";\nexport default () => <p>;\n',
  });
  assert.ok(
    violations.some((v) => /cannot parse/.test(v.detail)),
    JSON.stringify(violations),
  );
});

// --- S1-F01: the T2 closure is validated without a consuming page ---------

test("a forbidden dependency inside the T2 closure is detected without any page", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-publications.ts":
      'import { w } from "../editorial/import-writer.js";\nexport const repo = w;\n',
    "src/editorial/import-writer.ts": "export const w = 1;\n",
  });
  assert.ok(
    violations.some((v) =>
      /forbidden module src\/editorial\/import-writer/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
});

test("an unauthorized package in the T2 closure is detected without any page", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-publications.ts":
      'import "drizzle-kit";\nexport const repo = 1;\n',
  });
  assert.ok(violations.some((v) => /drizzle-kit/.test(v.detail)));
});

// --- S1-F02: environment policy -------------------------------------------

function envViolations(file: string, source: string): string[] {
  return scanSynthetic({
    ...T2_FIXTURE,
    [file]: source,
  }).map((v) => v.detail);
}

test("env policy: BACKUP_DATABASE_URL is rejected in the T2 closure and in pages", () => {
  const inT2 = envViolations(
    "src/repositories/public-publications.ts",
    "export const repo = process.env.BACKUP_DATABASE_URL;\n",
  );
  assert.ok(
    inT2.some((d) => /BACKUP_DATABASE_URL/.test(d)),
    String(inT2),
  );
  const inPage = scanSynthetic({
    "src/app/page.tsx":
      'export default () => process.env["BACKUP_DATABASE_URL"];\n',
  }).map((v) => v.detail);
  assert.ok(
    inPage.some((d) => /BACKUP_DATABASE_URL/.test(d)),
    String(inPage),
  );
});

test("env policy: any unlisted variable is rejected in the T2 closure", () => {
  const details = envViolations(
    "src/repositories/public-publications.ts",
    "export const repo = process.env.SOME_OTHER_VAR;\n",
  );
  assert.ok(
    details.some((d) => /unauthorized env name SOME_OTHER_VAR/.test(d)),
  );
});

test("env policy: destructuring forms are resolved", () => {
  const details = envViolations(
    "src/repositories/public-publications.ts",
    "const { APP_DATABASE_URL: u, ADMIN_DATABASE_URL } = process.env;\nexport const repo = [u, ADMIN_DATABASE_URL];\n",
  );
  assert.ok(
    details.some((d) => /ADMIN_DATABASE_URL/.test(d)),
    String(details),
  );
});

test("env policy: unresolvable forms are reported", () => {
  for (const code of [
    "const k = 'X';\nexport const v = process.env[k];\n",
    "export const v = { ...process.env };\n",
    "const e = process.env;\nexport const v = e;\n",
    "const { ...all } = process.env;\nexport const v = all;\n",
    "export const v = process['env'];\n",
  ]) {
    const details = scanSynthetic({ "src/app/page.tsx": code }).map(
      (v) => v.detail,
    );
    assert.ok(
      details.some((d) => /unresolvable env access/.test(d)),
      `${code} => ${details}`,
    );
  }
});

test("env policy: Next.js configuration variables and unrelated names stay allowed", () => {
  assert.deepEqual(
    scanSynthetic({
      "src/app/page.tsx":
        "export default () => [process.env.NODE_ENV, process.env.NEXT_PUBLIC_SITE_NAME, process.env.SITE_NAME];\n",
    }),
    [],
  );
  // The same names remain allowed (NODE_ENV) or rejected (others) inside T2.
  const t2 = envViolations(
    "src/repositories/public-publications.ts",
    "export const repo = process.env.NODE_ENV;\n",
  );
  assert.deepEqual(t2, []);
});

test("env policy: mentions in comments do not trigger the analysis", () => {
  assert.deepEqual(
    scanSynthetic({
      "src/app/page.tsx":
        "// reads process.env[x] and DATABASE_URL in prose\nexport default () => null;\n",
    }),
    [],
  );
});

// --- S1-F01 (2nd review): the T2 closure is deny-by-default ---------------

// None of the modules below is named in a deny list: a new private module must not
// become authorized by omission.
test("T2 allowlist: the public service importing the D03 dry-run fails without any page", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/services/public-publications.ts":
      'import "../services/editorial-dry-run.js";\nexport const read = 1;\n',
    "src/services/editorial-dry-run.ts": "export {};\n",
  });
  assert.ok(
    violations.some((v) =>
      /editorial-dry-run.*not in the T2 allowlist/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
});

test("T2 allowlist: a private repository import fails", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-publications.ts":
      'import "./editorial-import-reader.js";\nexport const repo = 1;\n',
    "src/repositories/editorial-import-reader.ts": "export {};\n",
  });
  assert.ok(
    violations.some((v) =>
      /editorial-import-reader.*not in the T2 allowlist/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
});

test("T2 allowlist: an indirect import through an intermediate helper fails", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-publications.ts":
      'import "../util/shared.js";\nexport const repo = 1;\n',
    "src/util/shared.ts":
      'import "../editorial/import-reader.js";\nexport {};\n',
    "src/editorial/import-reader.ts": "export {};\n",
  });
  // The helper itself is not authorized, so the chain is cut at the first hop.
  assert.ok(
    violations.some((v) =>
      /src\/util\/shared.*not in the T2 allowlist/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
});

test("T2 allowlist: a brand-new module with an innocuous name is not authorized by omission", () => {
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-database.ts":
      T2_FIXTURE["src/repositories/public-database.ts"] +
      'import "./brand-new-thing.js";\n',
    "src/repositories/brand-new-thing.ts": "export {};\n",
  });
  assert.ok(
    violations.some((v) =>
      /brand-new-thing.*not in the T2 allowlist/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
});

test("T2 allowlist: the legitimate public modules stay authorized", () => {
  assert.deepEqual(scanSynthetic({ ...T2_FIXTURE }), []);
});

// --- S1-F02 (2nd review): token-based environment analysis -----------------

function t2Env(code: string): string[] {
  return scanSynthetic({
    ...T2_FIXTURE,
    "src/repositories/public-publications.ts": code,
  }).map((v) => v.detail);
}

test("env tokens: optional chaining, spacing, comments and template forms are caught in T2", () => {
  for (const code of [
    "export const k = process?.env.OPENAI_API_KEY;\n",
    "export const k = process?.env?.OPENAI_API_KEY;\n",
    "export const k = process.env?.OPENAI_API_KEY;\n",
    'export const k = process?.["env"]["OPENAI_API_KEY"];\n',
    "export const k = process . env\n  .OPENAI_API_KEY;\n",
    "export const k = process.env /* c */ . OPENAI_API_KEY;\n",
    "export const k = globalThis.process.env.OPENAI_API_KEY;\n",
    "export const k = `${process.env.OPENAI_API_KEY}`;\n",
  ]) {
    const details = t2Env(code);
    assert.ok(
      details.some((d) => /OPENAI_API_KEY/.test(d)),
      `${code} => ${details}`,
    );
  }
});

test("env tokens: BACKUP_DATABASE_URL and a non-secret-looking name are both rejected in T2", () => {
  assert.ok(
    t2Env("export const k = process.env.BACKUP_DATABASE_URL;\n").some((d) =>
      /BACKUP_DATABASE_URL/.test(d),
    ),
  );
  assert.ok(
    t2Env("export const k = process.env.FEATURE_FLAG_X;\n").some((d) =>
      /unauthorized env name FEATURE_FLAG_X/.test(d),
    ),
  );
});

test("env tokens: destructuring, computed, aliased and imported accesses are rejected in T2", () => {
  for (const code of [
    "const { OPENAI_API_KEY } = process.env;\nexport const k = OPENAI_API_KEY;\n",
    "const { A: renamed = f(1, B) } = process.env;\nexport const k = renamed;\n",
    "const { ...all } = process.env;\nexport const k = all;\n",
    "const key = 'X';\nexport const k = process.env[key];\n",
    "export const k = process.env[`X${1}`];\n",
    "const e = process.env;\nexport const k = e.X;\n",
    "const p = process;\nexport const k = p.env.X;\n",
    "const { env } = process;\nexport const k = env.X;\n",
    "export const k = { ...process.env };\n",
    "export const k = Object.keys(process.env);\n",
    "export const k = globalThis['process'].env.X;\n",
    "import { env } from 'node:process';\nexport const k = env.X;\n",
    "export const k = import.meta.env.OPENAI_API_KEY;\n",
  ]) {
    assert.ok(t2Env(code).length > 0, `not rejected: ${code}`);
  }
});

test("env tokens: a dynamic access is reported as unresolvable in T2", () => {
  const details = t2Env(
    "const key = 'X';\nexport const k = process.env[key];\n",
  );
  assert.ok(
    details.some((d) =>
      /unresolvable env access: computed process\.env\[\.\.\.\]/.test(d),
    ),
    String(details),
  );
});

// --- S1-F02-FIX-AST: adversarial corpus -----------------------------------
//
// Each entry must produce at least one violation. `expect`, when present, must match
// one of the violation details, so that a case is not "passing" only because some
// unrelated rule fired. Codes are written in the T2 closure, in a page (app zone) or in
// the allowlisted Client Component, without any page consuming T2. They are only
// parsed by the static analysis, never executed (including the `eval` samples).

interface AdversarialCase {
  label: string;
  code: string;
  expect?: RegExp;
}

const T2_ADVERSARIAL: AdversarialCase[] = [
  // Global object and reflection (D1).
  {
    label: "optional computed globalThis access (Codex counter-example)",
    code: 'export const k = globalThis?.["process"].env.OPENAI_API_KEY;\n',
    expect: /globalThis/,
  },
  {
    label: "optional computed global access",
    code: 'export const k = global?.["process"].env.OPENAI_API_KEY;\n',
    expect: /global/,
  },
  {
    label: "parenthesized globalThis",
    code: 'export const k = (globalThis)["process"].env.OPENAI_API_KEY;\n',
    expect: /globalThis/,
  },
  {
    label: "aliased globalThis",
    code: 'const g = globalThis;\nexport const k = g["process"].env.X;\n',
    expect: /globalThis/,
  },
  {
    label: "Reflect.get on the global object",
    code: 'export const k = Reflect.get(globalThis, "process").env.X;\n',
    expect: /Reflect/,
  },
  {
    label: "process.getBuiltinModule",
    code: 'export const k = process.getBuiltinModule("node:process").env.X;\n',
    expect: /getBuiltinModule/,
  },
  {
    label: "Function constructor",
    code: 'export const k = Function("return process")().env.X;\n',
    expect: /Function/,
  },
  {
    label: "eval",
    code: 'export const k = eval("process").env.X;\n',
    expect: /eval/,
  },
  {
    label: "constructor reached through a function",
    code: 'export const k = (() => 0).constructor("return 1")();\n',
    expect: /constructor/,
  },
  {
    label: "constructor reached through a computed key",
    code: 'const f = () => 0;\nexport const k = f["constr" + "uctor"];\n',
    expect: /computed member/,
  },
  {
    label: "prototype reflection",
    code: "export const k = Object.getPrototypeOf(() => 0);\n",
    expect: /getPrototypeOf/,
  },
  {
    label: "property descriptor reflection",
    code: 'export const k = Object.getOwnPropertyDescriptor({}, "a");\n',
    expect: /getOwnPropertyDescriptor/,
  },
  // Lexical traps that desynchronized the former lexer (D2).
  {
    label: "unicode escape in the process identifier",
    code: "export const k = proc\\u0065ss.env.OPENAI_API_KEY;\n",
    expect: /OPENAI_API_KEY/,
  },
  {
    label: "division after a postfix increment",
    code: "let a = 1;\nexport const r = a++ / 2; export const k = process.env.OPENAI_API_KEY; // end\n",
    expect: /OPENAI_API_KEY/,
  },
  {
    label: "regular expression after an if condition",
    code: "declare const ok: boolean, s: string;\nif (ok) /'/.test(s);\nexport const k = process.env.OPENAI_API_KEY;\n",
    expect: /OPENAI_API_KEY/,
  },
  {
    label: "division after a keyword-named property",
    code: "declare const o: { return: number };\nexport const r = o.return / 2; export const k = process.env.OPENAI_API_KEY; // x\n",
    expect: /OPENAI_API_KEY/,
  },
  // Non-canonical environment forms (restrictive T2 policy).
  {
    label: "optional process",
    code: "export const k = process?.env.NODE_ENV;\n",
    expect: /non-canonical env access/,
  },
  {
    label: "optional env",
    code: "export const k = process.env?.NODE_ENV;\n",
    expect: /non-canonical env access/,
  },
  {
    label: "literal computed env key",
    code: 'export const k = process.env["NODE_ENV"];\n',
    expect: /non-canonical env access/,
  },
  {
    label: "computed env key",
    code: "const key = 'NODE_ENV';\nexport const k = process.env[key];\n",
    expect: /computed process\.env\[\.\.\.\]/,
  },
  {
    label: "env destructuring",
    code: "const { NODE_ENV } = process.env;\nexport const k = NODE_ENV;\n",
    expect: /non-canonical env access/,
  },
  {
    label: "env alias",
    code: "const e = process.env;\nexport const k = e.NODE_ENV;\n",
    expect: /unresolvable env access/,
  },
  {
    label: "process alias",
    code: "const p = process;\nexport const k = p.env.NODE_ENV;\n",
    expect: /unresolvable env access/,
  },
  {
    label: "process.cwd()",
    code: "export const k = process.cwd();\n",
    expect: /process\.cwd/,
  },
  {
    label: "innocuous unlisted variable",
    code: "export const k = process.env.SOME_OTHER_VAR;\n",
    expect: /unauthorized env name SOME_OTHER_VAR/,
  },
  {
    label: "import.meta",
    code: "export const k = import.meta.url;\n",
    expect: /import\.meta/,
  },
  // Module loading (D3, D4).
  {
    label: "dynamic import with a space",
    code: 'export const k = await import ("pg");\n',
    expect: /dynamic import/,
  },
  {
    label: "dynamic import with a comment",
    code: 'export const k = await import(/* comment */ "node:process");\n',
    expect: /node:process/,
  },
  {
    label: "dynamic import with a template",
    code: "export const k = await import(`pg`);\n",
    expect: /dynamic import/,
  },
  {
    label: "computed dynamic import",
    code: "const m = 'pg';\nexport const k = await import(m);\n",
    expect: /computed dynamic import/,
  },
  {
    label: "require call",
    code: 'export const k = require("pg");\n',
    expect: /require/,
  },
  {
    label: "TypeScript import-equals require",
    code: 'import pg = require("pg");\nexport const k = pg;\n',
    expect: /require/,
  },
  {
    label: "CommonJS module object",
    code: 'export const k = module.require("pg");\n',
    expect: /module/,
  },
  {
    label: "node:fs package",
    code: 'import fs from "node:fs";\nexport const k = fs;\n',
    expect: /node:fs/,
  },
  {
    label: "dotenv side-effect import",
    code: 'import "dotenv/config";\nexport const k = 1;\n',
    expect: /dotenv\/config/,
  },
  {
    label: "unlisted drizzle-orm subpath",
    code: 'import { sql } from "drizzle-orm/sql";\nexport const k = sql;\n',
    expect: /drizzle-orm\/sql/,
  },
  {
    label: "re-export of a private module",
    code: 'export * from "../editorial/import-reader.js";\n',
    expect: /not in the T2 allowlist/,
  },
  {
    label: "named re-export of an unlisted module",
    code: 'export { x } from "./brand-new.js";\n',
    expect: /not in the T2 allowlist/,
  },
  {
    label: "computed member with a non-literal key",
    code: "const o: Record<string, number> = {};\nconst key = 'a';\nexport const k = o[key];\n",
    expect: /computed member/,
  },
  {
    label: "invalid syntax",
    code: "export const k = ;\n",
    expect: /cannot parse/,
  },
];

// Private modules used by the re-export cases above.
const ADVERSARIAL_SUPPORT_FILES: Record<string, string> = {
  "src/editorial/import-reader.ts": "export const r = 1;\n",
  "src/repositories/brand-new.ts": "export const x = 1;\n",
};

test("adversarial corpus: every forbidden construction is rejected in the T2 closure", () => {
  const misses: string[] = [];
  for (const c of T2_ADVERSARIAL) {
    const details = scanSynthetic({
      ...T2_FIXTURE,
      ...ADVERSARIAL_SUPPORT_FILES,
      "src/repositories/public-publications.ts": c.code,
    }).map((v) => v.detail);
    const hit = c.expect
      ? details.some((d) => c.expect!.test(d))
      : details.length > 0;
    if (!hit) misses.push(`${c.label}: ${JSON.stringify(details)}`);
  }
  assert.deepEqual(misses, []);
});

const APP_ADVERSARIAL: AdversarialCase[] = [
  {
    label: "French JSX text with an apostrophe",
    code: "export default () => <p>L'amour {process.env.OPENAI_API_KEY}</p>;\n",
    expect: /OPENAI_API_KEY/,
  },
  {
    label: "JSX text containing a URL",
    code: "export default () => <p>https://x.fr {process.env.OPENAI_API_KEY}</p>;\n",
    expect: /OPENAI_API_KEY/,
  },
  {
    label: "JSX text containing a backtick",
    code: "export default () => (\n  <p>\n    un ` isolé {process.env.SECRET_TOKEN}\n  </p>\n);\n",
    expect: /SECRET_TOKEN/,
  },
  {
    label: "nested template literal",
    code: "export default () => `a${`b${process.env.SECRET_TOKEN}`}`;\n",
    expect: /SECRET_TOKEN/,
  },
  {
    label: "global object",
    code: "export default () => globalThis.process.env.NODE_ENV;\n",
    expect: /globalThis/,
  },
  {
    label: "optional computed global object (counter-example)",
    code: 'export default () => globalThis?.["process"].env.OPENAI_API_KEY;\n',
    expect: /globalThis/,
  },
  {
    label: "computed dynamic import",
    code: "const m = 'pg';\nexport default async () => import(m);\n",
    expect: /computed dynamic import/,
  },
  {
    label: "literal dynamic import of a forbidden package",
    code: 'export default async () => import ("pg");\n',
    expect: /forbidden package pg/,
  },
  {
    label: "process.getBuiltinModule",
    code: 'export default () => process.getBuiltinModule("node:process").env.X;\n',
    expect: /getBuiltinModule/,
  },
  {
    label: "createRequire from node:module",
    code: 'import { createRequire } from "node:module";\nexport default () => createRequire(import.meta.url)("process").env.X;\n',
    expect: /node:module/,
  },
  {
    label: "node:process import",
    code: 'import { env } from "node:process";\nexport default () => env.X;\n',
    expect: /node:process/,
  },
  {
    label: "eval in a page",
    code: 'export default () => eval("1");\n',
    expect: /eval/,
  },
  {
    label: "require in a page",
    code: 'export default () => require("pg");\n',
    expect: /require/,
  },
  {
    label: "constructor reached through a function",
    code: 'export default () => (() => 0).constructor("return 1")();\n',
    expect: /constructor/,
  },
  {
    label: "invalid syntax",
    code: "export default () => <p>;\n",
    expect: /cannot parse/,
  },
];

test("adversarial corpus: app and client zones reject forbidden constructions", () => {
  const misses: string[] = [];
  for (const c of APP_ADVERSARIAL) {
    for (const [file, prefix] of [
      ["src/app/page.tsx", ""],
      ["src/app/error.tsx", '"use client";\n'],
    ] as const) {
      const details = scanSynthetic({ [file]: prefix + c.code }).map(
        (v) => v.detail,
      );
      const hit = c.expect
        ? details.some((d) => c.expect!.test(d))
        : details.length > 0;
      if (!hit) misses.push(`${file} / ${c.label}: ${JSON.stringify(details)}`);
    }
  }
  assert.deepEqual(misses, []);
});

test("adversarial corpus: JSX text, strings and comments are not executable code", () => {
  assert.deepEqual(
    scanSynthetic({
      "src/app/page.tsx":
        "// process.env.SECRET_TOKEN and globalThis in a comment\n" +
        "const s = 'globalThis.process.env.SECRET_TOKEN';\n" +
        "const items = ['a', 'b'];\n" +
        "export default () => (\n" +
        "  <section>\n" +
        "    <h1>L'amour, d'une image à l'autre</h1>\n" +
        "    <p>process.env.SECRET_TOKEN, globalThis, eval(x) et https://x.fr</p>\n" +
        '    <p title="process.env.SECRET_TOKEN">{s}{items[0]}</p>\n' +
        "    {items.map((item, index) => <span key={item}>{items[index]}</span>)}\n" +
        "  </section>\n" +
        ");\n",
    }),
    [],
  );
});

test("adversarial corpus: legitimate T2 code stays allowed", () => {
  assert.deepEqual(
    scanSynthetic({
      ...T2_FIXTURE,
      "src/repositories/public-publications.ts":
        'import { and, eq } from "drizzle-orm";\n' +
        'import { integer, pgSchema } from "drizzle-orm/pg-core";\n' +
        "// Reads process.env and globalThis only in prose.\n" +
        "const PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;\n" +
        "export class ReadError extends Error {\n" +
        "  constructor(cause: unknown) {\n" +
        '    super("Unavailable (process stopped).", { cause });\n' +
        '    this.name = "ReadError";\n' +
        "  }\n" +
        "}\n" +
        "const rows = [1, 2];\n" +
        "export const repo = [and, eq, integer, pgSchema, PATTERN.test('a-b'), rows[0], process.env.NODE_ENV, process.env.NEXT_PUBLIC_SITE];\n",
    }),
    [],
  );
});

// --- S1-AST-01: JSX element names are executable references -----------------
//
// The JSX transforms (React, TypeScript, SWC used by Next.js) compile `<a.b.c />` to the
// member expression `a.b.c`, and `<Name />` to the variable `Name`. A lowercase or
// hyphenated single name (`<div>`, `<my-element>`) is an intrinsic element, i.e. a
// string, like attribute names and namespaced names (`<svg:rect>`). Every case is
// written as a real file with a `.tsx` or `.jsx` extension and analysed by the guard.

const JSX_FILES = [
  ["src/app/page.tsx", ""],
  ["src/app/page.jsx", ""],
  ["src/app/error.tsx", '"use client";\n'],
] as const;

const JSX_ADVERSARIAL: AdversarialCase[] = [
  {
    label: "env read in a JSX member name (Codex A)",
    code: "const A = () => <process.env.SECRET_TOKEN />;\nexport default A;\n",
    expect: /forbidden env name SECRET_TOKEN/,
  },
  {
    label: "global object in a JSX member name (Codex B)",
    code: "const B = () => <globalThis.process.env.SECRET_TOKEN />;\nexport default B;\n",
    expect: /global-object\).*globalThis\.process\.env\.SECRET_TOKEN/,
  },
  {
    label: "`global` in a JSX member name",
    code: "export default () => <global.process.env.SECRET_TOKEN />;\n",
    expect: /global-object\).*global\.process\.env\.SECRET_TOKEN/,
  },
  {
    label: "deeper JSX chain after the env read",
    code: "export default () => <process.env.SECRET_TOKEN.Panel.Item />;\n",
    expect: /forbidden env name SECRET_TOKEN/,
  },
  {
    label: "deeper JSX chain after the global object",
    code: "export default () => <globalThis.process.env.SECRET_TOKEN.Panel.Item />;\n",
    expect: /global-object\)/,
  },
  {
    label: "JSX member name with children and a closing tag",
    code: "export default () => (\n  <process.env.SECRET_TOKEN>texte</process.env.SECRET_TOKEN>\n);\n",
    expect: /forbidden env name SECRET_TOKEN/,
  },
  {
    label: "JSX member name nested in another element",
    code: "export default () => (\n  <section>\n    <p>Titre</p>\n    <process.env.SECRET_TOKEN />\n  </section>\n);\n",
    expect: /forbidden env name SECRET_TOKEN/,
  },
  {
    label: "JSX member name inside an expression container",
    code: "export default () => <div>{[1].map(() => <process.env.SECRET_TOKEN />)}</div>;\n",
    expect: /forbidden env name SECRET_TOKEN/,
  },
  {
    label: "APP_DATABASE_URL read through a JSX member name",
    code: "export default () => <process.env.APP_DATABASE_URL />;\n",
    expect: /reads APP_DATABASE_URL outside/,
  },
  {
    label: "process.env itself used as a JSX component",
    code: "export default () => <process.env />;\n",
    expect: /unresolvable env access/,
  },
  {
    label: "process member other than env in a JSX name",
    code: "export default () => <process.cwd />;\n",
    expect: /process-member/,
  },
  {
    label: "Reflect in a JSX name",
    code: "export default () => <Reflect.get />;\n",
    expect: /reflect\)/,
  },
  {
    label: "Function constructor as a JSX component",
    code: "export default () => <Function />;\n",
    expect: /function-constructor/,
  },
  {
    label: "constructor reached through a JSX member name",
    code: "const Card = () => null;\nexport default () => <Card.constructor />;\n",
    expect: /constructor-access/,
  },
  {
    label: "unicode escape in a JSX name (rejected either way)",
    code: "export default () => <proc\\u0065ss.env.SECRET_TOKEN />;\n",
    expect: /SECRET_TOKEN|cannot parse/,
  },
  {
    label: "mismatched JSX closing tag",
    code: "export default () => <UI.Card></process.env.SECRET_TOKEN>;\n",
    expect: /cannot parse/,
  },
];

test("S1-AST-01: sensitive accesses in JSX element names are rejected (.tsx, .jsx, client)", () => {
  const misses: string[] = [];
  for (const c of JSX_ADVERSARIAL) {
    for (const [file, prefix] of JSX_FILES) {
      const details = scanSynthetic({ [file]: prefix + c.code }).map(
        (v) => v.detail,
      );
      if (!details.some((d) => c.expect!.test(d)))
        misses.push(`${file} / ${c.label}: ${JSON.stringify(details)}`);
    }
  }
  assert.deepEqual(misses, []);
});

test("S1-AST-01: legitimate JSX names and JSX text produce no violation", () => {
  const code =
    "const UI = { Card: { Header: { Title: () => null } } };\n" +
    "const motion = { div: () => null };\n" +
    "const Fragment = () => null;\n" +
    "const props = { id: 'x' };\n" +
    "const C = () => <UI.Card />;\n" +
    "const D = () => <p>process.env.SECRET_TOKEN</p>;\n" +
    "export default () => (\n" +
    "  <>\n" +
    "    <C />\n" +
    "    <D />\n" +
    "    <UI.Card.Header.Title {...props} />\n" +
    "    <motion.div />\n" +
    "    <Fragment>globalThis.process.env.SECRET_TOKEN</Fragment>\n" +
    '    <div className="process.env.SECRET_TOKEN" />\n' +
    // Attribute names are prop keys, not references.
    '    <p process="x" globalThis="y" />\n' +
    // Lowercase single names are intrinsic elements: the string "process".
    "    <process />\n" +
    "    <my-element />\n" +
    '    <svg:rect x="1" />\n' +
    "  </>\n" +
    ");\n";
  for (const [file, prefix] of JSX_FILES) {
    assert.deepEqual(scanSynthetic({ [file]: prefix + code }), [], file);
  }
});

test("S1-AST-01: the analysis records the env read of a JSX name as non-canonical", () => {
  for (const fileName of ["component.jsx", "component.tsx"]) {
    const analysis = analyseSource(
      "export const A = () => <process.env.SECRET_TOKEN />;\n",
      fileName,
    );
    assert.equal(analysis.parseError, undefined, fileName);
    assert.deepEqual(
      analysis.envReads.map((read) => [read.root, read.name, read.canonical]),
      [["process.env", "SECRET_TOKEN", false]],
      fileName,
    );
    // JSX text is never a read.
    assert.deepEqual(
      analyseSource(
        "export const D = () => <p>process.env.SECRET_TOKEN</p>;\n",
        fileName,
      ).envReads,
      [],
      fileName,
    );
  }
});

test("env tokens: legitimate accesses and look-alikes in strings, comments and regexes stay allowed", () => {
  // T2 only accepts the canonical form. `process.env['X']` and `process.cwd()` were
  // accepted here before S1-F02-FIX-AST; they are now rejected in T2 by the approved
  // restrictive policy (see the adversarial corpus) and stay allowed in pages.
  assert.deepEqual(
    t2Env(
      "export const k = [process.env.NODE_ENV, process.env.NEXT_PUBLIC_X];\n",
    ),
    [],
  );
  assert.deepEqual(
    scanSynthetic({
      "src/app/page.tsx":
        "// process.env[x] in a comment\nconst s = 'process.env[y]';\nexport default () => [s, /process.env[a]/.test('x'), process.env['NEXT_PUBLIC_X']];\n",
    }),
    [],
  );
});

// --- Presentation components: synthetic positive and negative cases (S3-D12) ---

const SERVER_COMPONENT = "export function Card() {\n  return <p>card</p>;\n}\n";
const COMPONENT_PAGE =
  'import { Card } from "../components/gallery/Card.js";\nexport default () => <Card />;\n';

// The S2 facade stand-in: same path as the real one, inside the synthetic project.
const S2_FACADE_FIXTURE: Record<string, string> = {
  "src/markdown/render-section.ts":
    "export function renderMarkdownSection(markdown: string | null) {\n  return { content: markdown, issues: [] };\n}\n",
};

test("S3: a conforming Server Component under src/components passes (positive case)", () => {
  assert.deepEqual(
    scanSynthetic({
      "src/components/gallery/Card.tsx": SERVER_COMPONENT,
      "src/app/page.tsx": COMPONENT_PAGE,
    }),
    [],
  );
});

test("S3: a component using the S2 facade passes (positive case)", () => {
  assert.deepEqual(
    scanSynthetic({
      ...S2_FACADE_FIXTURE,
      "src/components/editorial/Section.tsx":
        'import { renderMarkdownSection } from "../../markdown/render-section.js";\nexport function Section({ md }: { md: string | null }) {\n  return <div>{renderMarkdownSection(md).content}</div>;\n}\n',
    }),
    [],
  );
});

test("S3: a Client Component under src/components is rejected, imported or not", () => {
  const client =
    '"use client";\nexport function Card() {\n  return <p />;\n}\n';
  // Not imported by any route: the independent root still catches it.
  const alone = scanSynthetic({ "src/components/gallery/Card.tsx": client });
  assert.equal(alone.length, 1, JSON.stringify(alone));
  assert.equal(alone[0]!.file, "src/components/gallery/Card.tsx");
  assert.match(alone[0]!.detail, CLIENT_REJECTED);
  // Imported by a Server Component route: still rejected.
  const imported = scanSynthetic({
    "src/components/gallery/Card.tsx": client,
    "src/app/page.tsx": COMPONENT_PAGE,
  });
  assert.ok(
    imported.some(
      (v) =>
        v.file === "src/components/gallery/Card.tsx" &&
        CLIENT_REJECTED.test(v.detail),
    ),
    JSON.stringify(imported),
  );
});

test("S3: every directive variant covered by S1 is detected under src/components", () => {
  for (const c of PROLOGUE_CASES) {
    const violations = scanSynthetic({
      "src/components/gallery/Card.tsx": c.prologue + SERVER_COMPONENT,
    });
    if (c.client)
      assert.ok(
        violations.some((v) => CLIENT_REJECTED.test(v.detail)),
        `${c.label}: ${JSON.stringify(violations)}`,
      );
    else assert.deepEqual(violations, [], c.label);
  }
});

test("S3: the error.tsx allowlist does not extend to a component of the same name", () => {
  const violations = scanSynthetic({
    "src/components/error.tsx": '"use client";\nexport default () => null;\n',
  });
  assert.equal(violations.length, 1, JSON.stringify(violations));
  assert.match(violations[0]!.detail, CLIENT_REJECTED);
});

test("S3: a component importing a private D03 module is rejected", () => {
  const violations = scanSynthetic({
    "src/editorial/import-writer.ts": "export const w = 1;\n",
    "src/components/gallery/Card.tsx":
      'import { w } from "../../editorial/import-writer.js";\nexport const Card = () => <p>{w}</p>;\n',
  });
  assert.ok(
    violations.some((v) => /imports forbidden module/.test(v.detail)),
    JSON.stringify(violations),
  );
});

test("S3: a component importing pg or a Node built-in that hands over the environment is rejected", () => {
  for (const specifier of ["pg", "node:process", "node:child_process"]) {
    const violations = scanSynthetic({
      "src/components/gallery/Card.tsx": `import x from "${specifier}";\nexport const Card = () => <p>{String(x)}</p>;\n`,
    });
    assert.ok(violations.length > 0, specifier);
  }
});

test("S3: a component reading a sensitive environment variable is rejected", () => {
  const violations = scanSynthetic({
    "src/components/gallery/Card.tsx":
      "export const Card = () => <p>{process.env.APP_DATABASE_URL}</p>;\n",
  });
  assert.ok(
    violations.some((v) => /APP_DATABASE_URL/.test(v.detail)),
    JSON.stringify(violations),
  );
  const unresolved = scanSynthetic({
    "src/components/gallery/Card.tsx":
      "export const Card = (k: string) => <p>{process.env[k]}</p>;\n",
  });
  assert.ok(unresolved.length > 0);
});

test("S3: a component importing the T2 entry is rejected, even though a route may", () => {
  const component =
    'import { read } from "../../services/public-publications.js";\nexport const Card = () => <p>{String(read)}</p>;\n';
  const violations = scanSynthetic({
    ...T2_FIXTURE,
    "src/components/gallery/Card.tsx": component,
  });
  assert.ok(
    violations.some(
      (v) =>
        v.file === "src/components/gallery/Card.tsx" &&
        /presentation component reaches the T2 module/.test(v.detail),
    ),
    JSON.stringify(violations),
  );
  // The same import from a route stays legitimate (positive control).
  assert.deepEqual(
    scanSynthetic({
      ...T2_FIXTURE,
      "src/app/page.tsx":
        'import { read } from "../services/public-publications.js";\nexport default () => read();\n',
    }),
    [],
  );
});

test("S3: a component reaching T2 through a helper, a type-only import or a repository is rejected", () => {
  const cases: Record<string, Record<string, string>> = {
    "indirect through a helper under src/components": {
      "src/components/gallery/Card.tsx":
        'import { h } from "./helper.js";\nexport const Card = () => <p>{String(h)}</p>;\n',
      "src/components/gallery/helper.ts":
        'import { read } from "../../services/public-publications.js";\nexport const h = read;\n',
    },
    "type-only import of the T2 entry": {
      "src/components/gallery/Card.tsx":
        'import type { read } from "../../services/public-publications.js";\nexport const Card = (p: { r: typeof read }) => <p>{String(p)}</p>;\n',
    },
    "repository module": {
      "src/components/gallery/Card.tsx":
        'import { repo } from "../../repositories/public-publications.js";\nexport const Card = () => <p>{String(repo)}</p>;\n',
    },
    "T2 database module": {
      "src/components/gallery/Card.tsx":
        'import { getPublicDb } from "../../repositories/public-database.js";\nexport const Card = () => <p>{String(getPublicDb)}</p>;\n',
    },
  };
  for (const [label, files] of Object.entries(cases)) {
    const violations = scanSynthetic({ ...T2_FIXTURE, ...files });
    assert.ok(
      violations.some((v) =>
        /presentation component reaches the T2 module/.test(v.detail),
      ),
      `${label}: ${JSON.stringify(violations)}`,
    );
  }
});

test("S3: a route importing a conforming component, and the T2 service, passes", () => {
  assert.deepEqual(
    scanSynthetic({
      ...T2_FIXTURE,
      "src/components/gallery/Card.tsx": SERVER_COMPONENT,
      "src/app/galerie/page.tsx":
        'import { read } from "../../services/public-publications.js";\nimport { Card } from "../../components/gallery/Card.js";\nexport default () => <Card key={String(read)} />;\n',
    }),
    [],
  );
});

test("S3: a component with an unparsable body is reported, never skipped", () => {
  const violations = scanSynthetic({
    "src/components/gallery/Card.tsx": "export const = ;\n",
  });
  assert.ok(violations.some((v) => /cannot parse/.test(v.detail)));
});
