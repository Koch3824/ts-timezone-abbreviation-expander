import { test } from "node:test";
import assert from "node:assert/strict";

import {
  expand,
  expandAll,
  listAbbreviations,
  isKnownAbbreviation,
  TimezoneError,
} from "../src/index.js";

test("expand returns the canonical zone for an unambiguous abbreviation", () => {
  assert.equal(expand("PST"), "America/Los_Angeles");
  assert.equal(expand("JST"), "Asia/Tokyo");
});

test("expand is case-insensitive and trims whitespace", () => {
  assert.equal(expand("  pst "), "America/Los_Angeles");
  assert.equal(expand("EdT"), "America/New_York");
});

test("expand rejects non-string input", () => {
  assert.throws(() => expand(42), TimezoneError);
  assert.throws(() => expand(null), TimezoneError);
});

test("expand throws a TimezoneError for unknown abbreviations", () => {
  assert.throws(() => expand("XYZ"), (err) => {
    assert.ok(err instanceof TimezoneError);
    assert.match(err.message, /unknown timezone abbreviation: XYZ/);
    return true;
  });
});

test("season hint selects the winter or summer zone", () => {
  // Both variants of US Eastern map to the same IANA zone, but the hint must
  // still be accepted and validated.
  assert.equal(expand("EST", { season: "winter" }), "America/New_York");
  assert.equal(expand("EST", { season: "summer" }), "America/New_York");
});

test("a bad season hint is rejected", () => {
  assert.throws(() => expand("EST", { season: "autumn" }), TimezoneError);
});

test("offset hint must agree with the abbreviation", () => {
  assert.equal(expand("PST", { offset: -8 }), "America/Los_Angeles");
  assert.throws(() => expand("PST", { offset: -7 }), TimezoneError);
});

test("offset hint is range checked", () => {
  assert.throws(() => expand("PST", { offset: 99 }), TimezoneError);
  assert.throws(() => expand("PST", { offset: Number.NaN }), TimezoneError);
});

test("ambiguous abbreviation prefers the documented default", () => {
  // CST defaults to China Standard Time, which never shifts with DST.
  assert.equal(expand("CST"), "Asia/Shanghai");
  assert.equal(expand("BST"), "Europe/London");
  assert.equal(expand("IST"), "Asia/Kolkata");
});

test("options must be an object when provided", () => {
  assert.throws(() => expand("PST", "nope"), TimezoneError);
  assert.throws(() => expand("PST", null), TimezoneError);
});

test("expandAll replaces only whole known tokens", () => {
  const input = "Meeting at 9 EST, backup at 10 PST. BEST regards.";
  const out = expandAll(input);
  assert.equal(
    out,
    "Meeting at 9 America/New_York, backup at 10 America/Los_Angeles. BEST regards.",
  );
});

test("expandAll leaves unknown tokens untouched", () => {
  assert.equal(expandAll("hello XYZ world"), "hello XYZ world");
});

test("expandAll validates options even when no token matches", () => {
  assert.throws(() => expandAll("nothing here", { season: "spring" }), TimezoneError);
});

test("expandAll rejects non-string text", () => {
  assert.throws(() => expandAll(123), TimezoneError);
});

test("listAbbreviations is sorted and contains known entries", () => {
  const list = listAbbreviations();
  assert.ok(list.includes("EST"));
  assert.ok(list.includes("PST"));
  assert.ok(list.includes("BST"));
  const sorted = [...list].sort();
  assert.deepEqual(list, sorted);
});

test("isKnownAbbreviation is case-insensitive and never throws", () => {
  assert.equal(isKnownAbbreviation("est"), true);
  assert.equal(isKnownAbbreviation("  pst "), true);
  assert.equal(isKnownAbbreviation("XYZ"), false);
  assert.equal(isKnownAbbreviation(7), false);
  assert.equal(isKnownAbbreviation(undefined), false);
});
