# Map: release 0.4.0 and the plan after it

## Notes

This is a plan. The owner has not asked for the build yet.

## Decisions so far

- The hosted edition comes first, then the server edition, then the static edition. See `docs/adr/0001-order-of-the-editions.md`.
- Release 0.4.0 comes before new features. Until then, the work is only on bugs. The party backup below is the one exception. After 0.4.0, releases are small.
- "Save all to a file" also saves the parties of the DM. This comes before 0.4.0, because the parties are only in the browser of the DM.
- The hosted edition and the static edition are each a prototype until one real game evening without lost data. The evening has a DM and at least two players. One player uses a phone, and one player is in another network.

## Fog

- What the party backup does with the keys of the players.
- The container of the static edition.
- When the tests with real 5etools data run.
- The size of `shared/engine/evaluate.js`.
