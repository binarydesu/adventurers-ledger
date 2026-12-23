# T7: Conditions change rolls (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** A player does not forget the disadvantage or the speed limit of a condition.

**Build:** Add a curated table for each rules year. It covers speed, attacks, ability checks, saves and
initiative. The sheet sets the roll mode and names the reason.

**Accept when:**
- With Poisoned, attack rolls and ability checks have disadvantage, and the roll label names the reason.
- With Restrained, the sheet shows speed 0.
- Advantage from the player plus disadvantage from a condition gives a normal roll.
- A condition with no table row changes nothing.

**Start:** `shared/engine/curated.js`, `evaluate.js` (`computeSheet`, `computeSpeed`),
`Sheet.jsx` (`modeOf`, `ConditionsPanel`).

**Data:** No. `data/conditionsdiseases.json` has 30 condition entries. Their fields hold text and references, not
rule values.

**Open questions:** Can the player ignore a condition for one roll?

## Comments

2026-12-23:

- Fixed. The table is `CONDITION_RULES` in `curated.js`. It also has the roll modes of 2014 exhaustion.
- Decision: "Ignore conditions" leaves the conditions out of one roll, then it switches itself off.
