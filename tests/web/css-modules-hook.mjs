// Node module-customization hook used ONLY by the Web presentation tests
// (npm run test:web-presentation). It is never loaded by Next.js or by the
// application: Next.js compiles CSS Modules itself.
//
// Scope is deliberately narrow:
// - only specifiers ending in ".module.css" are handled, any other ".css" import
//   (global stylesheet, third-party CSS) is NOT neutralised and fails loudly;
// - the file must live under src/ or tests/web/fixtures/ of this repository;
// - the exported object maps each class name found in the file to itself, and
//   throws on any other key, so a typo in a component's `styles.foo` fails the test
//   instead of rendering `class="undefined"`.
//
// Second, equally narrow job: Next.js components ("next/image", "next/link") are
// CommonJS packages whose default export, under plain Node ESM, is the whole
// `module.exports` object instead of the component. The bundler unwraps this itself
// in the real application. For exactly these two specifiers, the hook serves a tiny
// virtual module that unwraps `.default`. Any other package is left untouched.
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const NEXT_INTEROP = new Set(["next/image", "next/link"]);
const INTEROP_SCHEME = "next-interop:";

export async function resolve(specifier, context, nextResolve) {
  if (NEXT_INTEROP.has(specifier)) {
    return { url: INTEROP_SCHEME + specifier, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

const ALLOWED_ROOTS = [
  path.resolve(process.cwd(), "src"),
  path.resolve(process.cwd(), "tests", "web", "fixtures"),
];

function isCssModuleUrl(url) {
  return url.startsWith("file:") && url.endsWith(".module.css");
}

export async function load(url, context, nextLoad) {
  if (url.startsWith(INTEROP_SCHEME)) {
    const specifier = url.slice(INTEROP_SCHEME.length);
    if (!NEXT_INTEROP.has(specifier)) {
      throw new Error(`css-modules-hook: unexpected interop module ${url}`);
    }
    const source = `
import { createRequire } from "node:module";
const require = createRequire(${JSON.stringify(pathToFileURL(path.join(process.cwd(), "package.json")).href)});
const mod = require(${JSON.stringify(specifier)});
export default mod.default ?? mod;
${specifier === "next/image" ? "export const getImageProps = mod.getImageProps;" : ""}
`;
    return { format: "module", source, shortCircuit: true };
  }
  if (!url.endsWith(".css")) return nextLoad(url, context);
  if (!isCssModuleUrl(url)) {
    throw new Error(`css-modules-hook: only *.module.css is supported: ${url}`);
  }
  const file = path.resolve(fileURLToPath(url));
  const inside = ALLOWED_ROOTS.some((root) => {
    const relative = path.relative(root, file);
    return !relative.startsWith("..") && !path.isAbsolute(relative);
  });
  if (!inside) {
    throw new Error(
      `css-modules-hook: file outside the allowed roots: ${file}`,
    );
  }
  const css = await readFile(file, "utf8");
  // Strip comments first so commented-out selectors are not exported.
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const names = new Set();
  for (const match of withoutComments.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
    names.add(match[1]);
  }
  const source = `
const known = new Set(${JSON.stringify([...names])});
const map = Object.fromEntries([...known].map((n) => [n, n]));
export default new Proxy(map, {
  get(target, key) {
    if (typeof key === "symbol") return target[key];
    if (!known.has(key)) throw new Error("Unknown CSS Module class: " + key + " in ${pathToFileURL(file).pathname.split("/").pop()}");
    return target[key];
  },
});
`;
  return { format: "module", source, shortCircuit: true };
}
