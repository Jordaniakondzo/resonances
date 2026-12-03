import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Hello } from "./fixtures/Hello";
import hello from "./fixtures/Hello.module.css";

// Proves the dedicated Web test chain itself (C1): TSX is compiled with the
// automatic JSX runtime, real HTML is produced, and CSS Modules are handled only
// by the narrow test hook (tests/web/css-modules-hook.mjs).

test("chain: a .tsx component renders real HTML with its CSS Module class", () => {
  assert.equal(
    renderToStaticMarkup(<Hello name="<b>x</b>" />),
    '<p class="greeting">Bonjour &lt;b&gt;x&lt;/b&gt;</p>',
  );
});

test("chain: the CSS Module hook rejects a class the stylesheet does not define", () => {
  assert.equal(hello.greeting, "greeting");
  assert.throws(() => hello.typo, /Unknown CSS Module class: typo/);
});

test("chain: the hook does not neutralise a global stylesheet import", async () => {
  await assert.rejects(
    import("../../src/styles/globals.css"),
    /only \*\.module\.css is supported/,
  );
});
