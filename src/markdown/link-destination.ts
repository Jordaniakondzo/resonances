// Shared link-destination rule (T4-P2-D07, S2-D05).
//
// This predicate is the exact rule the D03 editorial validator applied inline in
// src/editorial/parse.ts before S2. It was moved here unchanged so that the D03
// validator and the public Markdown renderer use one single definition.
//
// The input is the destination as produced by mdast-util-from-markdown, that is
// after CommonMark has decoded character references and backslash escapes. The
// predicate must not decode, trim or normalize it again: the string that is
// validated is the string that ends up in `href`.
//
// Allowed: "http://" / "https://" (any case), "mailto:" (any case), a path that
// starts with exactly one "/", and a fragment starting with "#".
// Rejected: any C0 control character, space, DEL or backslash anywhere, and every
// other form (other schemes, relative paths, protocol-relative "//host", empty).
//
// Changing this rule changes D03 behaviour: it requires an explicit decision and
// the oracle in tests/markdown-link-destination.test.ts must be updated with it.
// The module is pure: no import, no side effect.

export function isAllowedLinkDestination(url: string): boolean {
  return !(
    /[\u0000-\u0020\u007f\\]/.test(url) ||
    !(
      /^https?:\/\//i.test(url) ||
      /^mailto:/i.test(url) ||
      /^\/(?!\/)/.test(url) ||
      /^#/.test(url)
    )
  );
}
