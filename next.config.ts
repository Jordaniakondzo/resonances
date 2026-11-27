import type { NextConfig } from "next";

// Turbopack does not rewrite "./x.js" to "./x.ts", but the T2 public-read modules
// must keep NodeNext-style ".js" specifiers (tsc and tsx need them).
// Each entry maps one exact specifier, as written in the T2 closure of
// src/services/public-publications.ts, to its TypeScript file. Targets are resolved
// from the project root, not from the importing file, and keys apply to the whole
// Web graph: tests/web-resolve-aliases.test.ts checks that this list is exhaustive
// and collision-free. Do not turn these into wildcard patterns.
const t2SpecifierAliases = {
  "../../db/public-views.js": "./db/public-views.ts",
  "../repositories/public-database.js": "./src/repositories/public-database.ts",
  "../repositories/public-publications.js":
    "./src/repositories/public-publications.ts",
  "./public-database.js": "./src/repositories/public-database.ts",
};

const nextConfig: NextConfig = {
  // The Web app uses its own tsconfig; the root tsconfig.json keeps the Node/editorial context.
  typescript: { tsconfigPath: "tsconfig.web.json" },
  turbopack: { resolveAlias: t2SpecifierAliases },
  poweredByHeader: false,
  // `next dev` would otherwise append a generated block to the project's AGENTS.md.
  agentRules: false,
};

export default nextConfig;
