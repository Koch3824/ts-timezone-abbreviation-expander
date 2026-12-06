# ts-timezone-abbreviation-expander

Maps common timezone abbreviations such as `EST`, `PST`, and `BST` to canonical IANA zone names, and disambiguates seasonal variants when you tell it which season or UTC offset you mean.

## Usage

```js
import { expand, expandAll, listAbbreviations, isKnownAbbreviation, TimezoneError } from "ts-timezone-abbreviation-expander";

expand("PST");
// => "America/Los_Angeles"

expand("EST", { season: "summer" });
// => "America/New_York"

expand("PST", { offset: -8 });
// => "America/Los_Angeles"

expandAll("Call at 9 EST, again at 10 PST.");
// => "Call at 9 America/New_York, again at 10 America/Los_Angeles."

listAbbreviations().includes("BST");
// => true

isKnownAbbreviation("pst");
// => true

try {
  expand("XYZ");
} catch (err) {
  if (err instanceof TimezoneError) {
    // unknown timezone abbreviation: XYZ
  }
}
```

## Why this exists

Abbreviations like `CST`, `IST`, and `BST` each name several different zones. `CST` is China Standard Time, Central Standard Time, and Cuba Standard Time. `IST` is India, Israel, or Ireland. A naive map that returns a single string is wrong for most of its callers and silently wrong for the rest.

The trade-off made here is that the library never consults the current wall clock or the host's tz database. Instead the caller states the season (`"winter"` or `"summer"`) or the UTC offset, and the library picks the matching IANA zone. That keeps results deterministic and keeps your tests from passing in January and failing in July. When no hint is supplied, the first zone in the entry's documented priority list wins.

The priority lists are deliberate: `CST` defaults to `Asia/Shanghai` because it is the only CST that never shifts with DST, and `BST` defaults to `Europe/London` because that is the common English reading. If you mean Central Time or Bangladesh Standard Time, pass a season or an offset.

## The awkward edge

Offsets are exact matches, not ranges. `expand("PST", { offset: -7 })` throws rather than guessing that you meant Pacific Daylight Time; ask for `PDT` or `{ season: "summer" }` instead. Likewise `expandAll` only rewrites whole alphabetic tokens, so `BEST` is left alone and `GMT+1` is not treated as an abbreviation.

## API

- `expand(abbreviation, options?)` — returns the IANA zone name. `options` may contain `season` (`"winter"` or `"summer"`) and/or `offset` (a number). Throws `TimezoneError` for unknown abbreviations or contradictory hints.
- `expandAll(text, options?)` — replaces whole known abbreviation tokens in `text`, leaving everything else untouched.
- `listAbbreviations()` — returns the sorted list of known abbreviations.
- `isKnownAbbreviation(abbreviation)` — case-insensitive membership test that never throws.
- `TimezoneError` — the error class thrown by the other functions.
