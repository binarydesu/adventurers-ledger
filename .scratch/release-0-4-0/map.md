# Map: release 0.4.0 and the plan after it

## Notes

This is a plan. The owner has not asked for the build yet.

## Decisions so far

- The hosted edition comes first, then the server edition, then the static edition. See `docs/adr/0001-order-of-the-editions.md`.
- Release 0.4.0 comes before new features. Until then, the work is only on bugs. The party backup below is the one exception. After 0.4.0, releases are small.
- "Save all to a file" also saves the parties of the DM. This comes before 0.4.0, because the parties are only in the browser of the DM.
- The hosted edition and the static edition are each a prototype until one real game evening without lost data. The evening has a DM and at least two players. One player uses a phone, and one player is in another network.
- The party backup has the rules, the treasury, the prepared loot, the encounters and the notes of a party. It has no keys and no characters of the players. After a restore, the DM sends a new invite link, and each player joins again.
- Release 0.4.0 has the zip of the static edition. The Dockerfile for a build at home comes later. No image of the static edition is published. See `docs/adr/0002-container-of-the-static-edition.md`.
- `npm run test:realdata` must pass before each release. The owner runs it on their own computer with their own 5etools copy. It does not run on GitHub.
- `shared/engine/evaluate.js` stays as it is until 0.4.0. After that, each larger change of a rule takes out the part that it touches. There is no large rewrite.

## Fog

- If the real game evening must come before release 0.4.0.
- What a restore does with a party that is still in the browser.
