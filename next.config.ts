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

// The Markdown renderer (T4-P3/S2) follows the same NodeNext ".js" convention, so
// its two internal runtime imports need the same exact aliases. They are listed
// separately to keep each set reviewable; tests/web-resolve-aliases.test.ts checks
// the merged list (exhaustive, collision-free, S1 entries unchanged).
const rendererSpecifierAliases = {
  "./link-destination.js": "./src/markdown/link-destination.ts",
  "./section-tree.js": "./src/markdown/section-tree.ts",
};

const nextConfig: NextConfig = {
  // The Web app uses its own tsconfig; the root tsconfig.json keeps the Node/editorial context.
  typescript: { tsconfigPath: "tsconfig.web.json" },
  turbopack: {
    resolveAlias: { ...t2SpecifierAliases, ...rendererSpecifierAliases },
  },
  // Image optimiser (T4-P3/S3, S3-D02 / S3-D03): local-first and restrictive.
  // The application guard (src/components/media/media-policy.ts) decides what the
  // components render; this block independently restricts what the /_next/image
  // endpoint accepts, including for requests that never go through a component.
  // Both are checked against each other in tests/web/media-policy.test.tsx.
  images: {
    // Only files under /media/, and no query string on the source URL.
    localPatterns: [{ pathname: "/media/**", search: "" }],
    // No remote provider in S3 (L0-D07, the definitive media hosting, stays open).
    remotePatterns: [],
    // Single quality, as required by Next.js 16 (an explicit allowlist).
    qualities: [75],
    // SVG can carry script: never optimised or served by the optimiser.
    dangerouslyAllowSVG: false,
    // Explicitly refuse source URLs that resolve to local-network addresses.
    dangerouslyAllowLocalIP: false,
    // The optimiser never follows redirects.
    maximumRedirects: 0,
  },
  poweredByHeader: false,
  // `next dev` would otherwise append a generated block to the project's AGENTS.md.
  agentRules: false,
};

export default nextConfig;
