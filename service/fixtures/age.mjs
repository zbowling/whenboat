// age/cases.json: which age group a rider is in, from the app store's answer
// (docs/flows/age.md), by hand.

const range = (lower, upper) => ({ kind: "range", lower, upper });
const c = (id, note, answer, group) => ({ id, note, answer, group });

export function ageFixtures() {
  return {
    description:
      "The rider's age group from the app store's answer (docs/flows/age.md). config: the first age of a teen and of an adult. group(answer) → child | teen | adult | unknown | unanswered: the youngest group the range allows. A range's ages are inclusive; `lower` null: below the lowest age asked about, `upper` null: no top. notShared: the store has no age to give. unavailable: the store couldn't be asked. allows(group) → `sharing`: whether the app may offer to share data at all (nothing is on until the rider chooses it); `alerts`: whether it may offer route alerts.",
    config: { teenFrom: 13, adultFrom: 18 },
    group: [
      c("twelve-or-under", "", range(0, 12), "child"),
      c("below-the-lowest-gate", "", range(null, 12), "child"),
      c("thirteen-to-fifteen", "", range(13, 15), "teen"),
      c("sixteen-or-seventeen", "", range(16, 17), "teen"),
      c("eighteen-or-over", "", range(18, null), "adult"),
      c("a-closed-adult-range", "", range(18, 20), "adult"),
      c("anyone-under-eighteen", "It could be a child.", range(null, 17), "child"),
      c("across-thirteen", "", range(12, 14), "child"),
      c("across-eighteen", "", range(16, 20), "teen"),
      c("open-from-sixteen", "", range(16, null), "teen"),
      c("open-from-ten", "", range(10, null), "child"),
      c("an-empty-range", "The same as no age.", range(null, null), "unknown"),
      c("not-shared", "", { kind: "notShared" }, "unknown"),
      c("unavailable", "", { kind: "unavailable" }, "unanswered"),
    ],
    allows: [
      { group: "child", sharing: false, alerts: false },
      { group: "teen", sharing: false, alerts: true },
      { group: "adult", sharing: true, alerts: true },
      { group: "unknown", sharing: true, alerts: true },
      { group: "unanswered", sharing: false, alerts: true },
    ],
  };
}
