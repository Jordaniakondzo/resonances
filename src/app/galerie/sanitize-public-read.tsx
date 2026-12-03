import { PublicReadError } from "../../services/public-publications";

// Web-boundary adapter for T2 read failures (T4-P3/S3-R1, finding S3-F07).
//
// Problem: T2 keeps the raw failure in `PublicReadError.cause` "for server logs". When
// that error reaches the error boundary, Next.js writes the whole error, including its
// cause chain, to the server output. With a real PostgreSQL outage the cause can carry
// SQL text, parameters or connection details.
//
// Fix: at the point where a route reads from T2, replace a PublicReadError by a NEW
// error that is built from nothing but a fixed string. The original object is not
// attached, not copied (no cause, no extra properties, no message, no stack) and not
// logged. Nothing here reads a single field of the original error.
//
// What this is not: a second read service. It adds no query, no retry, no fallback and
// no caching; it only wraps the call it is given. Every other outcome passes through
// untouched: a result stays a result, `null` stays `null` (the route turns it into a
// 404), and any other exception (for example Next.js control-flow signals, or an
// internal rendering error) is rethrown as is.
//
// File extension note: .tsx on purpose, like read-publication.tsx (the NodeNext root
// program would otherwise demand ".js" import specifiers).

// Fixed text, independent of any input. It is the only content of the error.
export const PUBLIC_READ_UNAVAILABLE_MESSAGE =
  "Public content is temporarily unavailable.";

export class PublicReadUnavailableError extends Error {
  constructor() {
    // No `options` argument: there is deliberately no way to attach a cause.
    super(PUBLIC_READ_UNAVAILABLE_MESSAGE);
    this.name = "PublicReadUnavailableError";
  }
}

// `instanceof` is the normal test. The name check is a fallback in case the T2 module
// were ever evaluated twice (two copies of the class would defeat `instanceof`), which
// would silently let the raw error through. Reading `name` is the only property access.
function isPublicReadError(error: unknown): boolean {
  if (error instanceof PublicReadError) return true;
  return error instanceof Error && error.name === "PublicReadError";
}

export async function sanitizePublicRead<T>(
  read: () => Promise<T>,
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isPublicReadError(error)) throw new PublicReadUnavailableError();
    throw error;
  }
}
