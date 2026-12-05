// Public entry point. Re-exports the small, focused surface of the library so
// consumers only ever import from a single path.
export {
  expand,
  expandAll,
  listAbbreviations,
  isKnownAbbreviation,
  TimezoneError,
} from "./core.js";
