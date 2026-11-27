// Public facade of the Markdown section renderer (T4-P3/S2, contract section 5.3).
//
// renderMarkdownSection is the only export meant for pages: it always runs the
// pure safe-tree transformation (section-tree.ts) and only then converts the safe
// tree to React elements. The conversion functions below are private on purpose,
// so no caller can render a tree that did not come out of the transformation.
//
// Conversion rules:
// - Elements are created with createElement and a fixed tag chosen by `kind`
//   (closed union): no tag name, component or prop comes from the Markdown.
// - The only attributes ever emitted are `href` on an allowed link and `start` on
//   an ordered list that does not start at 1. Keys are list indexes, which is
//   correct here because the content is static for one render.
// - Text and code are passed as React string children, so React escapes them.
//   React's raw-HTML injection prop is never used (a test forbids its name in
//   every renderer module).
//
// This module is a plain .ts server-side module: no client directive, no hook, no I/O.

import { createElement, Fragment, type ReactNode } from "react";
import {
  toSafeSectionTree,
  type HeadingLevel,
  type RenderIssue,
  type SafeBlock,
  type SafeInline,
  type SafeListItem,
} from "./section-tree.js";

export type { RenderIssue, RenderIssueCode } from "./section-tree.js";

export interface RenderedSection {
  // null when the section is absent or blank; S3 decides how to present that.
  content: ReactNode;
  // Neutralization diagnostics; empty for compliant content.
  issues: RenderIssue[];
}

export function renderMarkdownSection(
  markdown: string | null,
): RenderedSection {
  if (markdown === null || markdown.trim() === "")
    return { content: null, issues: [] };
  const tree = toSafeSectionTree(markdown);
  return {
    content:
      tree.blocks.length > 0
        ? createElement(Fragment, null, ...renderBlocks(tree.blocks, false))
        : null,
    issues: tree.issues,
  };
}

// Explicit mapping from the closed heading level to a fixed tag name.
function headingTag(level: HeadingLevel): "h3" | "h4" | "h5" | "h6" {
  switch (level) {
    case 3:
      return "h3";
    case 4:
      return "h4";
    case 5:
      return "h5";
    case 6:
      return "h6";
  }
}

// `tightItem` is true for the direct children of an item of a tight list: like
// the CommonMark reference renderer, their paragraphs are rendered without <p>.
function renderBlocks(
  blocks: readonly SafeBlock[],
  tightItem: boolean,
): ReactNode[] {
  return blocks.map((block, index) => renderBlock(block, index, tightItem));
}

function renderBlock(
  block: SafeBlock,
  key: number,
  tightItem: boolean,
): ReactNode {
  switch (block.kind) {
    case "paragraph":
      return tightItem
        ? createElement(Fragment, { key }, ...renderInlines(block.children))
        : createElement("p", { key }, ...renderInlines(block.children));
    case "heading":
      return createElement(
        headingTag(block.level),
        { key },
        ...renderInlines(block.children),
      );
    case "blockquote":
      return createElement(
        "blockquote",
        { key },
        ...renderBlocks(block.children, false),
      );
    case "list":
      return renderList(block, key);
    case "code":
      return createElement(
        "pre",
        { key },
        createElement("code", null, block.value),
      );
    case "thematicBreak":
      return createElement("hr", { key });
  }
}

function renderList(
  block: Extract<SafeBlock, { kind: "list" }>,
  key: number,
): ReactNode {
  const items = block.items.map((item: SafeListItem, index) =>
    createElement(
      "li",
      { key: index },
      ...renderBlocks(item.children, block.tight),
    ),
  );
  if (!block.ordered) return createElement("ul", { key }, ...items);
  // `start` is a number from the parser, never a string from the Markdown.
  const props =
    block.start !== null && block.start !== 1
      ? { key, start: block.start }
      : { key };
  return createElement("ol", props, ...items);
}

function renderInlines(inlines: readonly SafeInline[]): ReactNode[] {
  return inlines.map((inline, index) => renderInline(inline, index));
}

function renderInline(inline: SafeInline, key: number): ReactNode {
  switch (inline.kind) {
    case "text":
      // A plain string child: React escapes it.
      return inline.value;
    case "emphasis":
      return createElement("em", { key }, ...renderInlines(inline.children));
    case "strong":
      return createElement(
        "strong",
        { key },
        ...renderInlines(inline.children),
      );
    case "inlineCode":
      return createElement("code", { key }, inline.value);
    case "break":
      return createElement("br", { key });
    case "link":
      // Only href: no title, target, rel or other attribute from the Markdown.
      return createElement(
        "a",
        { key, href: inline.href },
        ...renderInlines(inline.children),
      );
  }
}
