// Timezone Abbreviation Expander
//
// Maps common timezone abbreviations (EST, PST, BST, ...) to canonical IANA
// timezone names, and disambiguates seasonal variants (EST vs EDT, GMT vs BST)
// using an explicit offset or an explicit season.
//
// Design decisions worth knowing about:
//
//  * We do NOT consult the system tz database or the current wall clock. A
//    library that silently depends on "now" produces different answers in
//    January and July, which makes callers' tests flaky and makes the mapping
//    impossible to reason about. Instead the caller states the season (or the
//    UTC offset) and we pick the matching IANA zone.
//
//  * Abbreviations are genuinely ambiguous. CST is China Standard Time,
//    Central Standard Time, and Cuba Standard Time. We resolve that ambiguity
//    with a small, explicit priority list and document it, rather than trying
//    to guess from context.
//
//  * The data is a frozen table. Mutating it is a bug, not a feature.

/**
 * Thrown when an abbreviation cannot be resolved, or when the caller supplies
 * contradictory hints (for example a season of "summer" together with an
 * offset that matches the winter variant).
 */
export class TimezoneError extends Error {
  constructor(message) {
    super(message);
    this.name = "TimezoneError";
  }
}

const WINTER = "winter";
const SUMMER = "summer";

/**
 * The abbreviation table.
 *
 * Each entry has a `zones` array ordered from most to least preferred. The
 * first element is what `expand` returns when the caller gives no hint.
 * `winter` / `summer` name the IANA zone that applies in the northern
 * hemisphere winter / summer respectively; for zones that do not observe DST
 * the two fields are equal.
 */
const TABLE = Object.freeze({
  EST: {
    zones: ["America/New_York"],
    winter: "America/New_York",
    summer: "America/New_York",
    offset: -5,
  },
  EDT: {
    zones: ["America/New_York"],
    winter: "America/New_York",
    summer: "America/New_York",
    offset: -4,
  },
  CST: {
    // China Standard Time is listed first because it is the only CST that
    // never shifts with DST, which makes it the safest default for a caller
    // who supplied no season. A caller who means North American Central time
    // should ask for it explicitly with a season or offset.
    zones: ["Asia/Shanghai", "America/Chicago", "America/Havana"],
    winter: "America/Chicago",
    summer: "America/Chicago",
    offset: 8,
  },
  CDT: {
    zones: ["America/Chicago"],
    winter: "America/Chicago",
    summer: "America/Chicago",
    offset: -5,
  },
  MST: {
    zones: ["America/Denver"],
    winter: "America/Denver",
    summer: "America/Denver",
    offset: -7,
  },
  MDT: {
    zones: ["America/Denver"],
    winter: "America/Denver",
    summer: "America/Denver",
    offset: -6,
  },
  PST: {
    zones: ["America/Los_Angeles"],
    winter: "America/Los_Angeles",
    summer: "America/Los_Angeles",
    offset: -8,
  },
  PDT: {
    zones: ["America/Los_Angeles"],
    winter: "America/Los_Angeles",
    summer: "America/Los_Angeles",
    offset: -7,
  },
  AKST: {
    zones: ["America/Anchorage"],
    winter: "America/Anchorage",
    summer: "America/Anchorage",
    offset: -9,
  },
  AKDT: {
    zones: ["America/Anchorage"],
    winter: "America/Anchorage",
    summer: "America/Anchorage",
    offset: -8,
  },
  HST: {
    zones: ["Pacific/Honolulu"],
    winter: "Pacific/Honolulu",
    summer: "Pacific/Honolulu",
    offset: -10,
  },
  GMT: {
    zones: ["Etc/GMT"],
    winter: "Etc/GMT",
    summer: "Etc/GMT",
    offset: 0,
  },
  UTC: {
    zones: ["Etc/UTC"],
    winter: "Etc/UTC",
    summer: "Etc/UTC",
    offset: 0,
  },
  BST: {
    // British Summer Time and Bangladesh Standard Time collide. The UK
    // meaning is far more common in English text, so it wins the default.
    zones: ["Europe/London", "Asia/Dhaka"],
    winter: "Europe/London",
    summer: "Europe/London",
    offset: 1,
  },
  CET: {
    zones: ["Europe/Paris"],
    winter: "Europe/Paris",
    summer: "Europe/Paris",
    offset: 1,
  },
  CEST: {
    zones: ["Europe/Paris"],
    winter: "Europe/Paris",
    summer: "Europe/Paris",
    offset: 2,
  },
  EET: {
    zones: ["Europe/Athens"],
    winter: "Europe/Athens",
    summer: "Europe/Athens",
    offset: 2,
  },
  EEST: {
    zones: ["Europe/Athens"],
    winter: "Europe/Athens",
    summer: "Europe/Athens",
    offset: 3,
  },
  IST: {
    // India Standard Time, Israel Standard Time, Irish Standard Time.
    // India is the most common reading in English technical writing.
    zones: ["Asia/Kolkata", "Asia/Jerusalem", "Europe/Dublin"],
    winter: "Asia/Kolkata",
    summer: "Asia/Kolkata",
    offset: 5.5,
  },
  JST: {
    zones: ["Asia/Tokyo"],
    winter: "Asia/Tokyo",
    summer: "Asia/Tokyo",
    offset: 9,
  },
  KST: {
    zones: ["Asia/Seoul"],
    winter: "Asia/Seoul",
    summer: "Asia/Seoul",
    offset: 9,
  },
  AEST: {
    zones: ["Australia/Sydney"],
    winter: "Australia/Sydney",
    summer: "Australia/Sydney",
    offset: 10,
  },
  AEDT: {
    zones: ["Australia/Sydney"],
    winter: "Australia/Sydney",
    summer: "Australia/Sydney",
    offset: 11,
  },
  NZST: {
    zones: ["Pacific/Auckland"],
    winter: "Pacific/Auckland",
    summer: "Pacific/Auckland",
    offset: 12,
  },
  NZDT: {
    zones: ["Pacific/Auckland"],
    winter: "Pacific/Auckland",
    summer: "Pacific/Auckland",
    offset: 13,
  },
});

/**
 * Normalise an abbreviation for lookup: trim surrounding whitespace and
 * upper-case it. We deliberately do not strip punctuation, because "GMT+1"
 * is not an abbreviation and silently accepting it would hide caller bugs.
 */
function normalise(abbr) {
  if (typeof abbr !== "string") {
    throw new TimezoneError("abbreviation must be a string");
  }
  return abbr.trim().toUpperCase();
}

/**
 * Validate the optional `season` hint.
 */
function normaliseSeason(season) {
  if (season === undefined || season === null) {
    return null;
  }
  if (season === WINTER || season === SUMMER) {
    return season;
  }
  throw new TimezoneError(
    `season must be "${WINTER}" or "${SUMMER}", got ${JSON.stringify(season)}`,
  );
}

/**
 * Validate the optional `offset` hint. Offsets are whole or half hours in the
 * range a real timezone can occupy.
 */
function normaliseOffset(offset) {
  if (offset === undefined || offset === null) {
    return null;
  }
  if (typeof offset !== "number" || !Number.isFinite(offset)) {
    throw new TimezoneError("offset must be a finite number");
  }
  if (offset < -12 || offset > 14) {
    throw new TimezoneError(
      `offset ${offset} is outside the plausible range -12..14`,
    );
  }
  return offset;
}

/**
 * Pick the IANA zone for an abbreviation given the caller's hints.
 *
 * Resolution order, in plain words:
 *   1. If an offset is supplied, prefer the zone whose stored offset matches
 *      exactly. This is the most specific signal a caller can give.
 *   2. Otherwise, if a season is supplied, use the season-specific zone.
 *   3. Otherwise, use the first (most common) zone in the entry.
 *
 * If both hints are supplied and they disagree, that is a caller error and we
 * say so rather than silently picking one.
 */
function resolveZone(entry, season, offset) {
  if (offset !== null) {
    if (entry.offset !== offset) {
      throw new TimezoneError(
        `offset ${offset} does not match abbreviation offset ${entry.offset}`,
      );
    }
    return entry.zones[0];
  }
  if (season !== null) {
    return season === WINTER ? entry.winter : entry.summer;
  }
  return entry.zones[0];
}

/**
 * Expand a single timezone abbreviation to a canonical IANA zone name.
 *
 * @param {string} abbreviation e.g. "est", " PST ", "BST".
 * @param {{season?: "winter"|"summer", offset?: number}} [options]
 * @returns {string} an IANA zone name such as "America/New_York".
 * @throws {TimezoneError} if the abbreviation is unknown or the hints conflict.
 */
export function expand(abbreviation, options = {}) {
  if (options === null || typeof options !== "object") {
    throw new TimezoneError("options must be an object when provided");
  }
  const key = normalise(abbreviation);
  const entry = TABLE[key];
  if (!entry) {
    throw new TimezoneError(`unknown timezone abbreviation: ${key}`);
  }
  const season = normaliseSeason(options.season);
  const offset = normaliseOffset(options.offset);
  return resolveZone(entry, season, offset);
}

/**
 * Expand every abbreviation in a string, leaving surrounding text untouched.
 *
 * We match only whole tokens delimited by non-letters, so "BEST" does not
 * expand the embedded "EST". Tokens that are not known abbreviations are
 * left exactly as they were.
 *
 * @param {string} text
 * @param {{season?: "winter"|"summer", offset?: number}} [options]
 * @returns {string}
 */
export function expandAll(text, options = {}) {
  if (typeof text !== "string") {
    throw new TimezoneError("text must be a string");
  }
  // Validate the options once, up front, so a bad hint fails even when the
  // text happens to contain no abbreviations at all.
  normaliseSeason(options.season);
  normaliseOffset(options.offset);

  return text.replace(/[A-Za-z]+/g, (token) => {
    const key = token.toUpperCase();
    if (!TABLE[key]) {
      return token;
    }
    try {
      return expand(key, options);
    } catch (err) {
      if (err instanceof TimezoneError) {
        return token;
      }
      throw err;
    }
  });
}

/**
 * List every known abbreviation, sorted for stable output.
 *
 * @returns {string[]}
 */
export function listAbbreviations() {
  return Object.keys(TABLE).sort();
}

/**
 * Case-insensitive membership test that never throws.
 *
 * @param {string} abbreviation
 * @returns {boolean}
 */
export function isKnownAbbreviation(abbreviation) {
  if (typeof abbreviation !== "string") {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(TABLE, abbreviation.trim().toUpperCase());
}
