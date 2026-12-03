import assert from "node:assert/strict";
import { inspect } from "node:util";
import { afterEach, beforeEach, test } from "node:test";
import GalleryPage from "../../src/app/galerie/page";
import PublicationPage, {
  generateMetadata,
} from "../../src/app/galerie/[slug]/page";
import { readPublication } from "../../src/app/galerie/[slug]/read-publication";
import {
  PUBLIC_READ_UNAVAILABLE_MESSAGE,
  PublicReadUnavailableError,
  sanitizePublicRead,
} from "../../src/app/galerie/sanitize-public-read";
import { PublicReadError } from "../../src/services/public-publications";

// S3-R1 / S3-F07. Every value below is SYNTHETIC: markers are invented strings, no real
// secret, no connection to PostgreSQL. The aim is to prove that a PublicReadError never
// reaches the framework with its raw cause, and that nothing else changes.

const INTERNAL_CAUSE = "MARK_INTERNAL_CAUSE_7f3a";
const MARKERS = [
  INTERNAL_CAUSE,
  "MARK_SQL_TEXT_select_secret_from_nowhere",
  "MARK_SQL_PARAM_91c2",
  "postgres://MARK_USER:MARK_PASSWORD@MARK_HOST.invalid:5432/MARK_DB",
  "MARK_NESTED_CAUSE_b04d",
  "MARK_EXTRA_PROPERTY_55e1",
];

// A raw failure shaped like a driver error: message, SQL, parameters, connection string,
// nested cause and an extra property.
function syntheticRawFailure(): Error {
  const nested = new Error(`nested ${MARKERS[4]}`);
  const driver = new Error(`failure ${MARKERS[0]} ${MARKERS[3]}`, {
    cause: nested,
  });
  return Object.assign(driver, {
    query: MARKERS[1],
    parameters: [MARKERS[2]],
    extra: MARKERS[5],
  });
}

// Every representation a logger or the framework could use, not only `message`.
function loggableViews(error: Error): string[] {
  return [
    String(error),
    String(error.message),
    String(error.stack),
    inspect(error, { depth: 20, showHidden: true }),
    JSON.stringify(error, Object.getOwnPropertyNames(error)),
    JSON.stringify(Object.getOwnPropertyDescriptors(error)),
  ];
}

function assertSanitised(error: unknown, original?: Error): void {
  assert.ok(error instanceof PublicReadUnavailableError);
  assert.ok(error instanceof Error);
  assert.notEqual(error, original);
  assert.equal(error.message, PUBLIC_READ_UNAVAILABLE_MESSAGE);
  assert.equal(error.name, "PublicReadUnavailableError");
  assert.equal(error.cause, undefined);
  assert.ok(!("cause" in error), "no `cause` property, not even undefined");
  // Own properties: only message, stack and the name set by the constructor.
  assert.deepEqual(Object.getOwnPropertyNames(error).sort(), [
    "message",
    "name",
    "stack",
  ]);
  assert.ok(!(error instanceof PublicReadError));
  for (const view of loggableViews(error)) {
    for (const marker of MARKERS) {
      assert.ok(!view.includes(marker), `marker leaked: ${marker}`);
    }
    assert.ok(!view.includes("APP_DATABASE_URL"));
  }
}

test("adapter: a PublicReadError becomes a fresh generic error without any trace of the original", async () => {
  const raw = syntheticRawFailure();
  const original = new PublicReadError(raw);
  // Control: the synthetic error really carries the markers, so the checks are not vacuous.
  assert.ok(loggableViews(original).length > 0);
  assert.equal(original.cause, raw);
  assert.ok(inspect(original, { depth: 20 }).includes(INTERNAL_CAUSE));

  await assert.rejects(
    sanitizePublicRead(() => Promise.reject(original)),
    (error: unknown) => {
      assertSanitised(error, original);
      return true;
    },
  );
});

test("adapter: the message does not depend on the input", async () => {
  const messages = new Set<string>();
  for (const cause of [
    new Error("a"),
    "a plain string cause",
    { query: MARKERS[1] },
    undefined,
    null,
  ]) {
    await assert.rejects(
      sanitizePublicRead(() => Promise.reject(new PublicReadError(cause))),
      (error: unknown) => {
        messages.add((error as Error).message);
        return true;
      },
    );
  }
  assert.deepEqual([...messages], [PUBLIC_READ_UNAVAILABLE_MESSAGE]);
});

test("adapter: the name fallback also sanitises a PublicReadError from a second module copy", async () => {
  const lookalike = Object.assign(new Error("raw " + MARKERS[0]), {
    name: "PublicReadError",
    extra: MARKERS[5],
  });
  await assert.rejects(
    sanitizePublicRead(() => Promise.reject(lookalike)),
    (error: unknown) => {
      assertSanitised(error, lookalike);
      return true;
    },
  );
});

test("adapter: results, null and every other exception pass through unchanged", async () => {
  const value = { slug: "x" };
  assert.equal(await sanitizePublicRead(() => Promise.resolve(value)), value);
  assert.equal(await sanitizePublicRead(() => Promise.resolve(null)), null);

  // Next.js control-flow signals and internal errors are not touched.
  const signal = Object.assign(new Error("NEXT_NOT_FOUND"), {
    digest: "NEXT_HTTP_ERROR_FALLBACK;404",
  });
  const internal = new RangeError("internal rendering failure");
  for (const thrown of [signal, internal]) {
    await assert.rejects(
      sanitizePublicRead(() => Promise.reject(thrown)),
      (error: unknown) => error === thrown,
    );
  }
});

test("adapter: a synchronous throw inside the read is handled like a rejection", async () => {
  await assert.rejects(
    sanitizePublicRead(() => {
      throw new PublicReadError(syntheticRawFailure());
    }),
    (error: unknown) => {
      assertSanitised(error);
      return true;
    },
  );
});

// --- The three real read paths, with the real T2 service -------------------------
// Without APP_DATABASE_URL the real T2 service fails inside its own try block and throws
// a real PublicReadError, with no connection attempt. That is enough to exercise the
// real routes end to end without PostgreSQL and without mocking.

let savedUrl: string | undefined;
beforeEach(() => {
  savedUrl = process.env.APP_DATABASE_URL;
  delete process.env.APP_DATABASE_URL;
});
afterEach(() => {
  if (savedUrl === undefined) delete process.env.APP_DATABASE_URL;
  else process.env.APP_DATABASE_URL = savedUrl;
});

const VALID_SLUG = "une-publication-valide";

test("control: the raw T2 failure of this setup does carry a cause", async () => {
  const { getPublicationBySlug } =
    await import("../../src/services/public-publications");
  await assert.rejects(getPublicationBySlug(VALID_SLUG), (error: unknown) => {
    assert.ok(error instanceof PublicReadError);
    assert.ok(error.cause instanceof Error);
    assert.ok(error.cause.message.includes("APP_DATABASE_URL"));
    return true;
  });
});

test("route /galerie: a read failure is sanitised, not turned into a 404", async () => {
  await assert.rejects(GalleryPage(), (error: unknown) => {
    assertSanitised(error);
    assert.equal((error as { digest?: unknown }).digest, undefined);
    return true;
  });
});

test("route detail: a read failure is sanitised, not turned into a 404", async () => {
  await assert.rejects(
    PublicationPage({ params: Promise.resolve({ slug: VALID_SLUG }) }),
    (error: unknown) => {
      assertSanitised(error);
      assert.equal((error as { digest?: unknown }).digest, undefined);
      return true;
    },
  );
});

test("generateMetadata: a read failure is sanitised and rejects instead of yielding a title", async () => {
  await assert.rejects(
    generateMetadata({ params: Promise.resolve({ slug: VALID_SLUG }) }),
    (error: unknown) => {
      assertSanitised(error);
      return true;
    },
  );
});

test("readPublication: sanitised, memoised for one request scope, still an error", async () => {
  // Outside a React server render, cache() does not memoise (documented React behaviour),
  // so only the sanitising wrapper is checked here; memoisation itself is by design of
  // cache() and is not demonstrated without PostgreSQL (see the S3 notes).
  await assert.rejects(readPublication(VALID_SLUG), (error: unknown) => {
    assertSanitised(error);
    return true;
  });
});
