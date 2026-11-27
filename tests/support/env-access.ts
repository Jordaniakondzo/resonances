// Syntactic analysis of one source file for the Web boundary guard (S1-F02-FIX-AST).
//
// The file is parsed by @babel/parser into an abstract syntax tree (AST). This module
// only COLLECTS FACTS about the file: the modules it imports, the environment variables
// it reads, and the sensitive constructs it contains. Deciding which facts are allowed
// in which zone (app, t2, client) is the job of the policy in
// tests/web-boundaries.test.ts; walking the import graph is done there too. The import
// facts are also the only import extraction of tests/web-resolve-aliases.test.ts
// (S1-AST-02), which checks the Turbopack aliases against them.
//
// Why a real parser instead of the former hand-written lexer: telling a regular
// expression from a division, JSX text from code, or decoding `process` requires
// the JavaScript grammar. Every mistake of the lexer silently hid real code. A parse
// error is reported as a fact, never ignored.
//
// This is a static check, not a proof that no secret can leak: see
// docs/RESONANCES-V1-T4-S1-NOTES.md, section 1.

import { readFileSync } from "node:fs";

import { parse } from "@babel/parser";

// Minimal structural view of a Babel AST node. @babel/types is only a transitive
// dependency, so nodes are narrowed by their `type` field instead of imported types.
interface AstNode {
  type: string;
  start?: number | null;
  end?: number | null;
  loc?: { start: { line: number } } | null;
  [key: string]: unknown;
}

export type ImportKind = "static" | "re-export" | "dynamic" | "require";

export interface ImportFact {
  specifier: string;
  kind: ImportKind;
}

export interface EnvRead {
  root: "process.env" | "import.meta.env";
  name: string;
  // True only for `process.env.NAME`: neither computed nor optional (the T2 form).
  canonical: boolean;
  // Source text of the access, for diagnostics (never a value of the environment).
  text: string;
  line: number;
}

export type ConstructKind =
  // Environment or `process` accessed in a way that cannot be resolved to a fixed name.
  | "unresolved-env"
  // `process.X` with X other than `env` (cwd, getBuiltinModule, ...).
  | "process-member"
  // `globalThis` or `global`.
  | "global-object"
  | "reflect"
  | "eval"
  | "function-constructor"
  | "require"
  // CommonJS `module` / `exports`.
  | "commonjs"
  | "import-meta"
  // `import("literal")`: resolvable, its specifier is also listed in `imports`.
  | "dynamic-import"
  // `import(expression)`: destination unknown.
  | "computed-dynamic-import"
  // Member access to `.constructor` (reaches the Function constructor).
  | "constructor-access"
  // getPrototypeOf, getOwnPropertyDescriptor, defineProperty, __proto__, ...
  | "prototype-reflection"
  // `object[expression]` with a key that is not a literal.
  | "computed-member";

export interface Construct {
  kind: ConstructKind;
  description: string;
  line: number;
}

export interface SourceAnalysis {
  // Set when the file cannot be parsed; all other facts are then empty.
  parseError: string | undefined;
  // Directive prologue of the module (S1-AST-04): the leading string statements, in
  // order, with their decoded value ("use \x63lient" is "use client", as Next.js
  // compares it). Directives of nested functions are not module directives.
  directives: string[];
  imports: ImportFact[];
  envReads: EnvRead[];
  // Names that look like a database connection variable, wherever they appear in code
  // (identifier, string, template): a constant passed to a helper is not a
  // `process.env.X` read but still names the variable. JSX text is not code.
  dbUrlMentions: Set<string>;
  constructs: Construct[];
}

const DB_URL_IDENTIFIER = /\b[A-Z][A-Z0-9_]*DATABASE_URL\b/g;

// Identifiers whose mere reference is a sensitive construct.
const ROOT_IDENTIFIERS: Record<string, { kind: ConstructKind; label: string }> =
  {
    globalThis: { kind: "global-object", label: "global object access" },
    global: { kind: "global-object", label: "global object access" },
    Reflect: { kind: "reflect", label: "Reflect API" },
    eval: { kind: "eval", label: "eval" },
    Function: { kind: "function-constructor", label: "Function constructor" },
    require: { kind: "require", label: "require" },
    module: { kind: "commonjs", label: "CommonJS module object" },
    exports: { kind: "commonjs", label: "CommonJS exports object" },
  };

// Property names that manipulate prototypes or property descriptors.
const PROTOTYPE_REFLECTION = new Set([
  "__proto__",
  "getPrototypeOf",
  "setPrototypeOf",
  "getOwnPropertyDescriptor",
  "getOwnPropertyDescriptors",
  "defineProperty",
  "defineProperties",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

// Node fields that are not child nodes.
const NON_CHILD_KEYS = new Set([
  "type",
  "start",
  "end",
  "loc",
  "range",
  "extra",
  "leadingComments",
  "trailingComments",
  "innerComments",
  "comments",
  "tokens",
]);

// Fields holding TypeScript type syntax, erased at runtime.
const TYPE_ONLY_KEYS = new Set([
  "typeAnnotation",
  "returnType",
  "typeParameters",
  "typeArguments",
  "superTypeArguments",
  "superTypeParameters",
  "implements",
]);

// Declarations that only exist at the type level.
const TYPE_ONLY_NODES = new Set([
  "TSInterfaceDeclaration",
  "TSTypeAliasDeclaration",
  "TSDeclareFunction",
  "TSDeclareMethod",
]);

const isNode = (value: unknown): value is AstNode =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { type?: unknown }).type === "string";

// A JSX element name `<a.b.c />` is compiled to the member expression `a.b.c`
// (S1-AST-01), so JSXMemberExpression is a member access like the other two. It is
// never computed nor optional: an env read written this way is never canonical.
const isMember = (node: AstNode | undefined): node is AstNode =>
  node?.type === "MemberExpression" ||
  node?.type === "OptionalMemberExpression" ||
  node?.type === "JSXMemberExpression";

// Value of a literal used as a key: "x", 0, `x` (without `${}`).
function literalKey(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === "StringLiteral") return node.value as string;
  if (node.type === "NumericLiteral") return String(node.value);
  if (node.type === "TemplateLiteral") {
    const quasis = node.quasis as AstNode[];
    const expressions = node.expressions as unknown[];
    if (expressions.length === 0 && quasis.length === 1) {
      const value = quasis[0]!.value as { cooked?: string | null };
      return value.cooked ?? undefined;
    }
  }
  return undefined;
}

// Name of the property read by a member expression, when it is static.
function memberKey(member: AstNode): string | undefined {
  const property = member.property as AstNode;
  if (member.computed) return literalKey(property);
  return property.type === "Identifier" || property.type === "JSXIdentifier"
    ? (property.name as string)
    : undefined;
}

// Name of an object-literal or object-pattern key, when it is static.
function propertyKey(property: AstNode): string | undefined {
  const key = property.key as AstNode;
  if (property.computed) return literalKey(key);
  if (key.type === "Identifier") return key.name as string;
  return literalKey(key);
}

function parserPlugins(fileName: string): Array<"typescript" | "jsx"> {
  if (/\.(ts|mts|cts)$/.test(fileName)) return ["typescript"];
  if (fileName.endsWith(".tsx")) return ["typescript", "jsx"];
  return ["jsx"];
}

export function analyseSource(
  source: string,
  fileName: string,
): SourceAnalysis {
  const analysis: SourceAnalysis = {
    parseError: undefined,
    directives: [],
    imports: [],
    envReads: [],
    dbUrlMentions: new Set(),
    constructs: [],
  };

  let program: AstNode;
  try {
    const file = parse(source, {
      sourceType: "module",
      plugins: parserPlugins(fileName),
      errorRecovery: false,
      attachComment: false,
      sourceFilename: fileName,
    }) as unknown as AstNode;
    program = file.program as AstNode;
  } catch (error) {
    analysis.parseError =
      error instanceof Error ? error.message : String(error);
    return analysis;
  }

  // Babel separates the prologue into `program.directives`: a string assigned to a
  // variable, placed after another statement or in parentheses is never listed there.
  // `value` keeps the raw text between the quotes; `extra.expressionValue` is the
  // decoded string, which is what Next.js compares.
  for (const directive of program.directives as AstNode[]) {
    const literal = directive.value as AstNode;
    const extra = literal.extra as { expressionValue?: unknown } | undefined;
    analysis.directives.push(
      typeof extra?.expressionValue === "string"
        ? extra.expressionValue
        : (literal.value as string),
    );
  }

  // Parent links, filled while walking down the tree.
  const parentOf = new Map<AstNode, AstNode>();
  const keyOf = new Map<AstNode, string>();
  const seen = new Set<string>();

  const lineOf = (node: AstNode) => node.loc?.start.line ?? 0;
  const textOf = (node: AstNode) => {
    const text = source
      .slice(node.start ?? 0, node.end ?? 0)
      .replace(/\s+/g, " ");
    return text.length > 100 ? `${text.slice(0, 97)}...` : text;
  };

  // The whole access chain around a node: `globalThis?.["process"].env.X`.
  const chainOf = (node: AstNode) => {
    let top = node;
    for (;;) {
      const parent = parentOf.get(top);
      const extends_ =
        parent !== undefined &&
        ((isMember(parent) && parent.object === top) ||
          ((parent.type === "CallExpression" ||
            parent.type === "OptionalCallExpression" ||
            parent.type === "NewExpression") &&
            parent.callee === top));
      if (!extends_) return top;
      top = parent;
    }
  };

  const addConstruct = (
    kind: ConstructKind,
    description: string,
    node: AstNode,
  ) => {
    const line = lineOf(node);
    const key = `${kind}|${line}|${description}`;
    if (seen.has(key)) return;
    seen.add(key);
    analysis.constructs.push({ kind, description, line });
  };

  const addImport = (specifier: string, kind: ImportKind) => {
    analysis.imports.push({ specifier, kind });
  };

  const mention = (text: string | null | undefined) => {
    if (!text) return;
    for (const m of text.matchAll(DB_URL_IDENTIFIER))
      analysis.dbUrlMentions.add(m[0]);
  };

  // Whether an Identifier denotes a variable (reference or binding) rather than a
  // property name, an object key, a label or an imported/exported external name.
  const isVariable = (node: AstNode): boolean => {
    const parent = parentOf.get(node);
    const key = keyOf.get(node);
    if (!parent) return true;
    switch (parent.type) {
      case "MemberExpression":
      case "OptionalMemberExpression":
        return key !== "property" || parent.computed === true;
      case "ObjectProperty":
      case "ObjectMethod":
      case "ClassMethod":
      case "ClassPrivateMethod":
      case "ClassProperty":
      case "ClassAccessorProperty":
      case "TSPropertySignature":
      case "TSMethodSignature":
        return key !== "key" || parent.computed === true;
      case "ImportSpecifier":
        return key !== "imported";
      case "ExportSpecifier":
      case "ExportNamespaceSpecifier":
      case "ExportDefaultSpecifier":
        return key !== "exported";
      case "TSEnumMember":
        return key !== "id";
      case "LabeledStatement":
      case "BreakStatement":
      case "ContinueStatement":
      case "MetaProperty":
      case "PrivateName":
        return false;
      default:
        return true;
    }
  };

  // `envObject` is the node evaluating to the environment (`process.env`,
  // `import.meta.env`); `baseCanonical` tells whether that node itself is in the
  // canonical, non-computed and non-optional form.
  const readEnvironment = (
    envObject: AstNode,
    root: EnvRead["root"],
    baseCanonical: boolean,
  ) => {
    const parent = parentOf.get(envObject);

    if (isMember(parent) && parent.object === envObject) {
      const name = memberKey(parent);
      if (name === undefined) {
        addConstruct("unresolved-env", `computed ${root}[...] access`, parent);
        return;
      }
      analysis.envReads.push({
        root,
        name,
        canonical:
          baseCanonical &&
          parent.type === "MemberExpression" &&
          parent.computed !== true,
        text: textOf(parent),
        line: lineOf(parent),
      });
      return;
    }

    // const { A, B: b } = process.env / ({ A } = process.env) / f({ A } = process.env)
    let pattern: unknown;
    if (parent?.type === "VariableDeclarator" && parent.init === envObject)
      pattern = parent.id;
    else if (
      (parent?.type === "AssignmentExpression" ||
        parent?.type === "AssignmentPattern") &&
      parent.right === envObject
    )
      pattern = parent.left;

    if (isNode(pattern) && pattern.type === "ObjectPattern") {
      for (const property of pattern.properties as AstNode[]) {
        if (property.type === "RestElement") {
          addConstruct(
            "unresolved-env",
            "rest element of the environment",
            property,
          );
          continue;
        }
        const name = propertyKey(property);
        if (name === undefined) {
          addConstruct(
            "unresolved-env",
            "computed key in an environment destructuring",
            property,
          );
          continue;
        }
        analysis.envReads.push({
          root,
          name,
          canonical: false,
          text: `destructuring of ${root}: ${name}`,
          line: lineOf(property),
        });
      }
      return;
    }

    addConstruct(
      "unresolved-env",
      `${root} used as a value (alias, spread, argument): ${textOf(chainOf(envObject))}`,
      envObject,
    );
  };

  const inspectProcess = (node: AstNode) => {
    const parent = parentOf.get(node);
    if (!(isMember(parent) && parent.object === node)) {
      addConstruct(
        "unresolved-env",
        "process used as a value (alias or pass-through)",
        node,
      );
      return;
    }
    const key = memberKey(parent);
    if (key === undefined) {
      addConstruct("unresolved-env", "computed process[...] access", parent);
    } else if (key !== "env") {
      addConstruct(
        "process-member",
        `${textOf(chainOf(node))} (only process.env.NAME may be used)`,
        parent,
      );
    } else {
      readEnvironment(
        parent,
        "process.env",
        parent.type === "MemberExpression" && parent.computed !== true,
      );
    }
  };

  // Whether a JSXIdentifier is evaluated as a JavaScript variable (S1-AST-01). The JSX
  // transforms (React, TypeScript, SWC used by Next.js) follow the same rule:
  //   <a.b.c />        the root `a` is a variable, `b` and `c` are property names;
  //   <Name />         a variable;
  //   <div />          lowercase or hyphenated single name: an intrinsic element, i.e.
  //                    the string "div" (so `<process />` reads nothing);
  //   <p name="..." /> attribute names and namespaced names (`<svg:rect>`) are strings.
  // Any other position is treated as a variable, so that an unknown form is checked
  // rather than ignored (restrictive policy).
  const isJsxVariable = (node: AstNode): boolean => {
    const parent = parentOf.get(node);
    const key = keyOf.get(node);
    switch (parent?.type) {
      case "JSXMemberExpression":
        return key === "object";
      case "JSXOpeningElement": {
        const name = node.name as string;
        return !/^[a-z]/.test(name) && !name.includes("-");
      }
      case "JSXAttribute":
      case "JSXNamespacedName":
        return false;
      default:
        return true;
    }
  };

  // A variable reference, written in JavaScript or in a JSX element name.
  const inspectReference = (node: AstNode) => {
    const name = node.name as string;
    if (name === "process") {
      inspectProcess(node);
      return;
    }
    const root = ROOT_IDENTIFIERS[name];
    if (root)
      addConstruct(root.kind, `${root.label}: ${textOf(chainOf(node))}`, node);
  };

  const inspectIdentifier = (node: AstNode) => {
    mention(node.name as string);
    if (isVariable(node)) inspectReference(node);
  };

  const inspectJsxIdentifier = (node: AstNode) => {
    mention(node.name as string);
    if (isJsxVariable(node)) inspectReference(node);
  };

  const inspectMember = (node: AstNode) => {
    const key = memberKey(node);
    if (key === "constructor") {
      addConstruct("constructor-access", textOf(chainOf(node)), node);
    } else if (key !== undefined && PROTOTYPE_REFLECTION.has(key)) {
      addConstruct("prototype-reflection", textOf(chainOf(node)), node);
    } else if (node.computed === true && key === undefined) {
      addConstruct(
        "computed-member",
        `computed member with a non-literal key: ${textOf(node)}`,
        node,
      );
    }
  };

  // Keys of a destructuring pattern read properties too: `const { constructor: C } = f`.
  const inspectPatternProperty = (node: AstNode) => {
    const key = propertyKey(node);
    if (key === "constructor") {
      addConstruct(
        "constructor-access",
        `destructuring: ${textOf(node)}`,
        node,
      );
    } else if (key !== undefined && PROTOTYPE_REFLECTION.has(key)) {
      addConstruct(
        "prototype-reflection",
        `destructuring: ${textOf(node)}`,
        node,
      );
    } else if (key === undefined) {
      addConstruct(
        "computed-member",
        `computed key in a destructuring: ${textOf(node)}`,
        node,
      );
    }
  };

  const inspectDynamicImport = (node: AstNode, source: unknown) => {
    const specifier = literalKey(source);
    if (specifier === undefined) {
      addConstruct(
        "computed-dynamic-import",
        `computed dynamic import: ${textOf(node)}`,
        node,
      );
      return;
    }
    addImport(specifier, "dynamic");
    addConstruct("dynamic-import", `dynamic import of "${specifier}"`, node);
  };

  const inspect = (node: AstNode) => {
    switch (node.type) {
      case "Identifier":
        inspectIdentifier(node);
        break;
      case "JSXIdentifier":
        inspectJsxIdentifier(node);
        break;
      case "StringLiteral":
        mention(node.value as string);
        break;
      case "TemplateElement":
        mention((node.value as { cooked?: string | null }).cooked);
        break;
      case "MetaProperty": {
        const meta = (node.meta as AstNode).name;
        if (meta !== "import") break;
        addConstruct("import-meta", textOf(chainOf(node)), node);
        const parent = parentOf.get(node);
        if (
          isMember(parent) &&
          parent.object === node &&
          memberKey(parent) === "env"
        )
          readEnvironment(parent, "import.meta.env", false);
        break;
      }
      case "MemberExpression":
      case "OptionalMemberExpression":
      case "JSXMemberExpression":
        inspectMember(node);
        break;
      case "ObjectProperty":
        if (parentOf.get(node)?.type === "ObjectPattern")
          inspectPatternProperty(node);
        break;
      case "ImportDeclaration":
        addImport((node.source as AstNode).value as string, "static");
        break;
      case "ExportAllDeclaration":
      case "ExportNamedDeclaration":
        if (isNode(node.source))
          addImport(node.source.value as string, "re-export");
        break;
      case "ImportExpression":
        inspectDynamicImport(node, node.source);
        break;
      case "CallExpression": {
        const callee = node.callee as AstNode;
        const args = node.arguments as unknown[];
        // Older AST shape of `import(...)`, kept so a parser option cannot hide it.
        if (callee.type === "Import") inspectDynamicImport(node, args[0]);
        if (callee.type === "Identifier" && callee.name === "require") {
          const specifier = literalKey(args[0]);
          if (specifier !== undefined) addImport(specifier, "require");
        }
        break;
      }
      case "TSExternalModuleReference": {
        // import x = require("...")
        const specifier = literalKey(node.expression);
        if (specifier !== undefined) addImport(specifier, "require");
        addConstruct("require", `import-equals require: ${textOf(node)}`, node);
        break;
      }
    }
  };

  const walk = (node: AstNode, parent: AstNode | undefined, key: string) => {
    // Type-only syntax and ambient `declare` declarations do not exist at runtime.
    if (TYPE_ONLY_NODES.has(node.type) || node.declare === true) return;
    // A closing tag repeats the name of its opening tag, which is analysed; the parser
    // (errorRecovery: false) rejects a closing name that differs from the opening one.
    // Skipping it avoids reporting every JSX name twice.
    if (node.type === "JSXClosingElement") return;
    if (parent) {
      parentOf.set(node, parent);
      keyOf.set(node, key);
    }
    inspect(node);
    for (const [childKey, value] of Object.entries(node)) {
      if (NON_CHILD_KEYS.has(childKey) || TYPE_ONLY_KEYS.has(childKey))
        continue;
      if (Array.isArray(value)) {
        for (const item of value) if (isNode(item)) walk(item, node, childKey);
      } else if (isNode(value)) {
        walk(value, node, childKey);
      }
    }
  };

  walk(program, undefined, "program");
  return analysis;
}

// Reads and parses a file once. Both the boundary guard and the Turbopack alias test
// (tests/web-resolve-aliases.test.ts) consume the same facts from this analysis.
export function analyseFile(file: string): SourceAnalysis {
  return analyseSource(readFileSync(file, "utf8"), file);
}

// Distinct module specifiers of a file: static imports, re-exports, literal dynamic
// imports and require(). A non-literal `import(expression)` has no specifier; it is
// reported as a `computed-dynamic-import` construct instead.
export function importSpecifiers(analysis: SourceAnalysis): string[] {
  return [...new Set(analysis.imports.map((i) => i.specifier))];
}

// All environment variable names a file refers to: direct reads and DB URL mentions.
export function envNamesOf(analysis: SourceAnalysis): Set<string> {
  return new Set([
    ...analysis.envReads.map((read) => read.name),
    ...analysis.dbUrlMentions,
  ]);
}
