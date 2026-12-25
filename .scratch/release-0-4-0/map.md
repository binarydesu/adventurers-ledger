# Map: release 0.4.0 and the plan after it

## Notes

The owner confirmed the plan. The party backup and the zip in the release are built on a branch.

## Decisions so far

- The hosted edition comes first, then the server edition, then the static edition. See `docs/adr/0001-order-of-the-editions.md`.
- Release 0.4.0 comes before new features. Until then, the work is only on bugs. The party backup below is the one exception. After 0.4.0, releases are small.
- "Save all to a file" also saves the parties of the DM. This comes before 0.4.0, because the parties are only in the browser of the DM.
- The hosted edition and the static edition are each a prototype until one real game evening without lost data. The evening has a DM and at least two players. One player uses a phone, and one player is in another network.
- The party backup has the rules, the treasury, the prepared loot, the encounters and the notes of a party. It has no keys and no characters of the players. After a restore, the DM sends a new invite link, and each player joins again.
- Release 0.4.0 has the zip of the static edition. The Dockerfile for a build at home comes later. No image of the static edition is published. See `docs/adr/0002-container-of-the-static-edition.md`.
- `npm run test:realdata` must pass before each release. The owner runs it on their own computer with their own 5etools copy. It does not run on GitHub.
- `shared/engine/evaluate.js` stays as it is until 0.4.0. After that, each larger change of a rule takes out the part that it touches. There is no large rewrite.
- The game evening does not have to come before release 0.4.0. Until then, both editions keep the name "prototype".
- A restore keeps the newer party, as it does for characters.

## Next

1. Fix bugs only, until the release.
2. Done on 2026-12-25 for 0.4.0: at the request of the owner, an agent ran `npm run test:realdata` with a temporary copy of 5etools 2.42.0. All 60 tests passed. The three editions also opened with this data.
3. The version and `CHANGELOG.md` are ready. On the day of the release, check the date there. The owner says yes to the merge and to the tag `v0.4.0`. The tag starts `release.yml`.
4. After 0.4.0: the game evening, the Dockerfile for a build at home, and smaller parts of `shared/engine/evaluate.js`.
