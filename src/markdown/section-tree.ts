// Pure transformation of one Publication section from CommonMark to a closed,
// typed "safe tree" (T4-P3/S2, contract T4-S2-IMPLEMENTATION-CONTRACT, section 5.2).
//
//   Markdown --(mdast-util-from-markdown, no extension)--> mdast
//            --(this module: allowlist + link policy)----> SafeSectionTree
//            --(render-section.ts)-----------------------> React elements
//
// Security model:
// - Only the node kinds listed in SafeBlock / SafeInline can exist in the output.
//   They are closed discriminated unions: no free tag name, no generic HTML node,
//   no attribute copied from the Markdown.
// - Every mdast node is matched against an explicit allowlist. Raw HTML, images and
//   any unknown or misplaced node are dropped, with a structured RenderIssue.
// - A link exists in the output only if its destination passed
//   isAllowedLinkDestination, the very rule D03 uses. Rejected links keep their
//   label as plain text.
// - Text and code values are copied as plain strings. They were already decoded once
//   by the CommonMark parser and are never decoded or interpreted again; React
//   escapes them when rendering.
//
// This module does not assume the content went through D03: it re-applies its
// own policy to whatever string it receives. It has no I/O and no shared state:
// each call builds its own definition table.

import { fromMarkdown } from "mdast-util-from-markdown";
import type {
  Definition,
  List,
  ListItem,
  Nodes,
  PhrasingContent,
  Root,
} from "mdast";
import { isAllowedLinkDestination } from "./link-destination.js";

// --- Public types ----------------------------------------------------------

export type RenderIssueCode =
  | "HTML_REMOVED"
  | "IMAGE_REMOVED"
  | "UNSAFE_LINK"
  | "INVALID_HEADING"
  | "UNRESOLVED_REFERENCE"
  | "UNKNOWN_NODE";

// A neutralization diagnostic. It deliberately carries no content from the
// Markdown (no HTML fragment, no URL, no text): only a stable code and the
// 1-based line within the section when the parser provides it.
export interface RenderIssue {
  code: RenderIssueCode;
  line: number | null;
}

export type SafeInline =
  | { kind: "text"; value: string }
  | { kind: "emphasis"; children: SafeInline[] }
  | { kind: "strong"; children: SafeInline[] }
  | { kind: "inlineCode"; value: string }
  | { kind: "break" }
  // `href` has passed isAllowedLinkDestination; no title, target or rel.
  | { kind: "link"; href: string; children: SafeInline[] };

export type HeadingLevel = 3 | 4 | 5 | 6;

export interface SafeListItem {
  children: SafeBlock[];
}

export type SafeBlock =
  | { kind: "paragraph"; children: SafeInline[] }
  | { kind: "heading"; level: HeadingLevel; children: SafeInline[] }
  | { kind: "blockquote"; children: SafeBlock[] }
  | {
      kind: "list";
      ordered: boolean;
      // First number of an ordered list (null for bullet lists).
      start: number | null;
      // CommonMark tight list: paragraphs of its items are rendered without <p>.
      tight: boolean;
      items: SafeListItem[];
    }
  // `lang` and `meta` of fenced code are ignored on purpose.
  | { kind: "code"; value: string }
  | { kind: "thematicBreak" };

export interface SafeSectionTree {
  blocks: SafeBlock[];
  issues: RenderIssue[];
}

// --- Entry points ----------------------------------------------------------

export function toSafeSectionTree(markdown: string): SafeSectionTree {
  // No micromark / mdast extension: plain CommonMark only (no GFM, no MDX).
  return safeTreeFromMdast(fromMarkdown(markdown));
}

// Applies the policy to an already parsed mdast root. Exposed for the tests that
// feed synthetic trees (unknown or misplaced nodes the parser never produces); it
// is the same transformation, not a way around it.
export function safeTreeFromMdast(root: Root): SafeSectionTree {
  const issues: RenderIssue[] = [];
  const definitions = collectDefinitions(root, issues);
  const blocks = transformBlocks(root.children, { definitions, issues });
  return { blocks, issues };
}

// --- Definitions -----------------------------------------------------------

interface Context {
  // Local to one call: definitions are never shared between sections or calls.
  definitions: Map<string, Definition>;
  issues: RenderIssue[];
}

function lineOf(node: {
  position?: { start: { line: number } };
}): number | null {
  return node.position?.start.line ?? null;
}

function report(
  issues: RenderIssue[],
  code: RenderIssueCode,
  node: { position?: { start: { line: number } } },
): void {
  issues.push({ code, line: lineOf(node) });
}

// Builds the definition table in document order (pre-order walk, nested
// definitions included, as CommonMark definitions are document-wide).
// "First definition wins" on the normalized identifier computed by mdast; a later
// definition with the same identifier never replaces the first one, even when the
// first one is rejected. A Map is used so that identifiers like "__proto__" or
// "constructor" are ordinary keys. Every rejected definition is reported once,
// whether or not it is used.
function collectDefinitions(
  root: Root,
  issues: RenderIssue[],
): Map<string, Definition> {
  const definitions = new Map<string, Definition>();
  const visit = (node: Nodes): void => {
    if (node.type === "definition") {
      if (!isAllowedLinkDestination(node.url))
        report(issues, "UNSAFE_LINK", node);
      if (!definitions.has(node.identifier))
        definitions.set(node.identifier, node);
      return;
    }
    if ("children" in node)
      for (const child of node.children as Nodes[]) visit(child);
  };
  visit(root);
  return definitions;
}

// --- Blocks ----------------------------------------------------------------

function transformBlocks(
  nodes: readonly Nodes[],
  context: Context,
): SafeBlock[] {
  const blocks: SafeBlock[] = [];
  for (const node of nodes) {
    const block = transformBlock(node, context);
    if (block) blocks.push(block);
  }
  return blocks;
}

function transformBlock(node: Nodes, context: Context): SafeBlock | null {
  switch (node.type) {
    case "paragraph": {
      // A paragraph whose content was entirely removed (e.g. a lone image or HTML
      // tag) is dropped rather than rendered as an empty <p>.
      const children = transformInlines(node.children, context);
      return children.length > 0 ? { kind: "paragraph", children } : null;
    }
    case "heading":
      if (node.depth >= 3 && node.depth <= 6)
        return {
          kind: "heading",
          level: node.depth as HeadingLevel,
          children: transformInlines(node.children, context),
        };
      // H1/H2 belong to the page structure (S3 renders the four section headings):
      // the text stays readable as a paragraph.
      report(context.issues, "INVALID_HEADING", node);
      return {
        kind: "paragraph",
        children: transformInlines(node.children, context),
      };
    case "blockquote":
      return {
        kind: "blockquote",
        children: transformBlocks(node.children, context),
      };
    case "list":
      return transformList(node, context);
    case "code":
      return { kind: "code", value: node.value };
    case "thematicBreak":
      return { kind: "thematicBreak" };
    case "definition":
      // Already validated by collectDefinitions; never rendered.
      return null;
    case "html":
      report(context.issues, "HTML_REMOVED", node);
      return null;
    case "image":
    case "imageReference":
      report(context.issues, "IMAGE_REMOVED", node);
      return null;
    default:
      // Unknown or misplaced node (e.g. a phrasing node at block level).
      report(context.issues, "UNKNOWN_NODE", node);
      return null;
  }
}

// Same looseness rule as mdast-util-to-hast: a list is loose when the list or any
// of its items is spread; an item without `spread` information is spread when it
// has several children.
function isLoose(list: List): boolean {
  if (list.spread) return true;
  return list.children.some((item: ListItem) =>
    item.spread === null || item.spread === undefined
      ? item.children.length > 1
      : item.spread,
  );
}

function transformList(node: List, context: Context): SafeBlock {
  const items: SafeListItem[] = [];
  for (const child of node.children as Nodes[]) {
    if (child.type !== "listItem") {
      report(context.issues, "UNKNOWN_NODE", child);
      continue;
    }
    items.push({ children: transformBlocks(child.children, context) });
  }
  const ordered = node.ordered === true;
  const start =
    ordered &&
    typeof node.start === "number" &&
    Number.isSafeInteger(node.start)
      ? node.start
      : ordered
        ? 1
        : null;
  return {
    kind: "list",
    ordered,
    start,
    tight: !isLoose(node),
    items,
  };
}

// --- Inlines ---------------------------------------------------------------

function transformInlines(
  nodes: readonly Nodes[],
  context: Context,
): SafeInline[] {
  const inlines: SafeInline[] = [];
  for (const node of nodes) inlines.push(...transformInline(node, context));
  return inlines;
}

// Returns a list because a neutralized link is replaced by its label (zero or
// more inline nodes), and a removed node by nothing.
function transformInline(node: Nodes, context: Context): SafeInline[] {
  switch (node.type) {
    case "text":
      return [{ kind: "text", value: node.value }];
    case "emphasis":
      return [
        {
          kind: "emphasis",
          children: transformInlines(node.children, context),
        },
      ];
    case "strong":
      return [
        { kind: "strong", children: transformInlines(node.children, context) },
      ];
    case "inlineCode":
      return [{ kind: "inlineCode", value: node.value }];
    case "break":
      return [{ kind: "break" }];
    case "link":
      return linkOrLabel(node.url, node.children, node, context);
    case "linkReference": {
      const definition = context.definitions.get(node.identifier);
      if (definition === undefined) {
        // The parser only creates a reference when a definition exists in the same
        // document, so this is reached by synthetic trees only. Keep the label.
        report(context.issues, "UNRESOLVED_REFERENCE", node);
        return transformInlines(node.children, context);
      }
      // The resolved destination is validated again here: a rejected definition is
      // reported at its own line by collectDefinitions, and each neutralized use is
      // reported at the line of the reference.
      return linkOrLabel(definition.url, node.children, node, context);
    }
    case "html":
      report(context.issues, "HTML_REMOVED", node);
      return [];
    case "image":
    case "imageReference":
      report(context.issues, "IMAGE_REMOVED", node);
      return [];
    default:
      // Unknown or misplaced node (e.g. a block node inside a paragraph).
      report(context.issues, "UNKNOWN_NODE", node);
      return [];
  }
}

function linkOrLabel(
  url: string,
  children: readonly PhrasingContent[],
  node: Nodes,
  context: Context,
): SafeInline[] {
  const label = transformInlines(children, context);
  if (isAllowedLinkDestination(url))
    return [{ kind: "link", href: url, children: label }];
  report(context.issues, "UNSAFE_LINK", node);
  return label;
}
