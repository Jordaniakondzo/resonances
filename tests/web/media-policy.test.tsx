import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../../next.config";
import {
  checkImageDimensions,
  checkMediaDestination,
} from "../../src/components/media/media-policy";

// The corpus is written by hand, entry by entry, and does not derive "what should be
// accepted" from the function under test or from a shared regular expression.

const ACCEPTED: string[] = [
  "/media/a.webp",
  "/media/a.jpg",
  "/media/a.jpeg",
  "/media/a.png",
  "/media/deux-tasses-1600.webp",
  "/media/t3/web/quai_valise-480.webp",
  "/media/a/b/c/d/e.webp", // 4 directories: the maximum depth
  "/media/0.png",
];

const REFUSED: Array<[label: string, value: string]> = [
  // Remote and scheme-relative destinations
  ["remote https URL", "https://media.example.test/t3/web/a.webp"],
  ["remote http URL", "http://example.test/media/a.webp"],
  ["protocol-relative URL", "//example.test/media/a.webp"],
  ["absolute URL pointing at the media prefix", "https://x.test/media/a.webp"],
  // Outside the prefix
  ["no prefix", "a.webp"],
  ["root path", "/a.webp"],
  ["other prefix", "/images/a.webp"],
  ["prefix lookalike", "/media-private/a.webp"],
  ["prefix without trailing slash segment", "/mediaa.webp"],
  ["relative with prefix", "media/a.webp"],
  ["dot-relative", "./media/a.webp"],
  ["upper-case prefix", "/Media/a.webp"],
  // Traversal and ambiguous segments
  ["traversal", "/media/../secret.webp"],
  ["traversal in the middle", "/media/a/../b.webp"],
  ["current directory segment", "/media/./a.webp"],
  ["empty segment", "/media//a.webp"],
  ["trailing slash", "/media/a/"],
  ["only the prefix", "/media/"],
  ["hidden file", "/media/.hidden.webp"],
  ["double extension", "/media/a.b.webp"],
  ["traversal-looking name", "/media/..webp"],
  // Separators and control characters
  ["backslash", "/media/a\\b.webp"],
  ["backslash traversal", "/media/..\\a.webp"],
  ["NUL", "/media/a\u0000.webp"],
  ["tab", "/media/a\t.webp"],
  ["newline", "/media/a.webp\n"],
  ["carriage return", "/media/a.webp\r"],
  ["DEL", "/media/a\u007f.webp"],
  ["leading space", " /media/a.webp"],
  ["trailing space", "/media/a.webp "],
  ["inner space", "/media/a b.webp"],
  ["non-breaking space", "/media/a b.webp"],
  // Encoded sequences
  ["percent-encoded dot", "/media/%2e%2e/a.webp"],
  ["percent-encoded slash", "/media/a%2fb.webp"],
  ["percent-encoded letter", "/media/%61.webp"],
  ["double encoding", "/media/%252e%252e/a.webp"],
  ["encoded NUL", "/media/a%00.webp"],
  // Query string and fragment
  ["query string", "/media/a.webp?w=100"],
  ["empty query string", "/media/a.webp?"],
  ["fragment", "/media/a.webp#x"],
  ["query on a directory", "/media/a?x=1/b.webp"],
  // Schemes
  ["data URL", "data:image/webp;base64,AAAA"],
  ["blob URL", "blob:https://example.test/1234"],
  ["file URL", "file:///etc/passwd"],
  ["javascript URL", "javascript:alert(1)"],
  ["scheme in the media prefix", "/media/data:a.webp"],
  // Formats
  ["svg", "/media/a.svg"],
  ["svgz", "/media/a.svgz"],
  ["svg upper case", "/media/a.SVG"],
  ["gif", "/media/a.gif"],
  ["avif", "/media/a.avif"],
  ["bmp", "/media/a.bmp"],
  ["html", "/media/a.html"],
  ["no extension", "/media/a"],
  ["extension only", "/media/.webp"],
  ["upper-case extension", "/media/a.WEBP"],
  ["mixed-case extension", "/media/a.Jpg"],
  ["trailing dot", "/media/a.webp."],
  ["extension inside a directory name", "/media/a.webp/b"],
  // Characters outside the grammar
  ["upper-case name", "/media/A.webp"],
  ["non-ASCII letter", "/media/é.webp"],
  ["non-ASCII dot lookalike", "/media/a․webp"],
  ["fullwidth slash", "/media／a.webp"],
  ["leading separator", "/media/-a.webp"],
  ["trailing separator", "/media/a-.webp"],
  ["double separator", "/media/a--b.webp"],
  ["plus", "/media/a+b.webp"],
  ["colon", "/media/a:b.webp"],
  ["at sign", "/media/@a.webp"],
  // Bounds
  ["too many directories", "/media/a/b/c/d/e/f.webp"],
  ["too long", "/media/" + "a".repeat(200) + ".webp"],
  // Empty
  ["empty string", ""],
  ["blank string", "   "],
];

test("media policy: every destination of the accepted corpus is returned unchanged", () => {
  for (const value of ACCEPTED) {
    assert.deepEqual(checkMediaDestination(value), { ok: true, src: value });
  }
});

test("media policy: every destination of the adverse corpus is refused", () => {
  for (const [label, value] of REFUSED) {
    const result = checkMediaDestination(value);
    assert.equal(result.ok, false, `${label}: ${JSON.stringify(value)}`);
  }
});

test("media policy: a refused destination is never turned into an accepted one", () => {
  // No decoding, trimming or normalisation: the accepted twin of each refused value
  // below is a different string, and the refused one stays refused.
  const pairs: Array<[refused: string, accepted: string]> = [
    [" /media/a.webp", "/media/a.webp"],
    ["/media/a.webp ", "/media/a.webp"],
    ["/media/A.webp", "/media/a.webp"],
    ["/media/a.WEBP", "/media/a.webp"],
    ["/media/%61.webp", "/media/a.webp"],
    ["/media//a.webp", "/media/a.webp"],
    ["/media/./a.webp", "/media/a.webp"],
    ["/media/x/../a.webp", "/media/a.webp"],
    ["/media/a.webp?v=1", "/media/a.webp"],
  ];
  for (const [refused, accepted] of pairs) {
    assert.equal(checkMediaDestination(refused).ok, false, refused);
    assert.equal(checkMediaDestination(accepted).ok, true, accepted);
  }
});

test("media policy: values that are not strings are refused", () => {
  for (const value of [
    null,
    undefined,
    0,
    1,
    true,
    {},
    [],
    ["/media/a.webp"],
  ]) {
    assert.deepEqual(checkMediaDestination(value), {
      ok: false,
      reason: "not-a-string",
    });
  }
  // An object whose string form would be accepted is still refused.
  assert.equal(
    checkMediaDestination({ toString: () => "/media/a.webp" }).ok,
    false,
  );
});

test("media policy: the refusal reason never repeats the destination", () => {
  for (const [, value] of REFUSED) {
    const result = checkMediaDestination(value);
    if (result.ok) continue;
    assert.match(
      result.reason,
      /^(not-a-string|outside-media-prefix|unsupported-format|invalid-path)$/,
    );
  }
  assert.deepEqual(checkMediaDestination("https://x.test/a.webp"), {
    ok: false,
    reason: "outside-media-prefix",
  });
  assert.deepEqual(checkMediaDestination("/media/a.svg"), {
    ok: false,
    reason: "unsupported-format",
  });
  assert.deepEqual(checkMediaDestination("/media/../a.webp"), {
    ok: false,
    reason: "invalid-path",
  });
});

test("media policy: dimensions are known only when both sides are plausible pixel sizes", () => {
  assert.deepEqual(checkImageDimensions(1600, 1067), {
    kind: "known",
    width: 1600,
    height: 1067,
  });
  assert.deepEqual(checkImageDimensions(null, null), { kind: "unknown" });
  const invalid: Array<[unknown, unknown]> = [
    [1600, null],
    [null, 1067],
    [0, 100],
    [100, 0],
    [-1, 100],
    [100, -1],
    [1.5, 100],
    [100, 1.5],
    [Number.NaN, 100],
    [Number.POSITIVE_INFINITY, 100],
    [20001, 100],
    ["100", 100],
    [100, "100"],
    [undefined, undefined],
    [undefined, 100],
  ];
  for (const [w, h] of invalid) {
    assert.deepEqual(
      checkImageDimensions(w, h),
      { kind: "invalid" },
      `${String(w)} x ${String(h)}`,
    );
  }
});

// --- Coherence with the Next.js optimiser configuration (S3-D03, section 7) -----
//
// The guard and the optimiser are two separate protections. This checks that they
// were configured for the same thing: only "/media/" without any query string, no
// remote provider, no SVG, no local-network access. It reads the real configuration
// object; the real behaviour of /_next/image is qualified separately on a local
// server (C6).

test("next.config images: local-only, restricted to /media/ without query string", () => {
  const images = nextConfig.images;
  assert.ok(images, "images configuration is present");
  assert.deepEqual(images.localPatterns, [
    { pathname: "/media/**", search: "" },
  ]);
  assert.deepEqual(images.remotePatterns, []);
  assert.equal(images.dangerouslyAllowSVG, false);
  assert.equal(images.dangerouslyAllowLocalIP, false);
  assert.equal(images.maximumRedirects, 0);
  assert.deepEqual(images.qualities, [75]);
  // No workaround around the restrictions.
  assert.equal(images.unoptimized, undefined);
  assert.equal(images.loader, undefined);
  assert.equal(images.loaderFile, undefined);
  assert.equal(images.domains, undefined);
});
