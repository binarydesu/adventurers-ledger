# T8: Hit point box for death saves and damage types (S)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The sheet does the small calculations that players often get wrong in combat.

**Build:** Apply the result of a death save. Accept a damage type in the damage input.

**Accept when:**
- At 0 hit points, a roll of 10 or more adds one success. A roll from 2 to 9 adds one failure.
- A natural 1 adds two failures. A natural 20 gives 1 hit point and clears all marks.
- "-10 fire" with fire resistance removes 5 hit points and says why. "-10" removes 10.
- The concentration save DC uses the damage after resistance.

**Start:** `client/src/lib/hp-input.js`, `client/src/components/HpField.jsx`, `Sheet.jsx` (`HpBox`, death saves),
`evaluate.js` (`applyResistances`), `shared/engine/concentration.js` (`noteHit`).

**Data:** Partly. Ledger already collects resistances and immunities. A resistance with a condition needs a
manual choice. We did not look for vulnerability data.

**Open questions:** Does damage at 0 hit points add a failure automatically?

## Comments

2026-12-23:

- Fixed in `shared/engine/damage.js` and `hp-input.js`.
- Decision: damage at 0 hit points marks one failure. The app does not ask if the hit was a critical hit, so the player marks the second failure.
