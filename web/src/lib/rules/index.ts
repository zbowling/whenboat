// The rules the apps can download as a script (docs/domain/content-packs.md#the-rules).
// Each takes one JSON object and gives one back, and reads nothing else: no
// clock, no network, no storage. A field that is null may also be left out.
// `npm run rules` bundles them.
export { tripCheckRule as tripCheck } from "../engine/trip-check";
