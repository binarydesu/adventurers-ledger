# Move the open tickets to GitHub Issues (M)

**Status:** needs-triage
**Category:** enhancement
**Blocked by:** None

**Value:** Strangers see what is open, and can answer. The repository gets smaller.

**Problem:** `.scratch` has 230 files with 9,262 lines, and nearly all of them are finished. They read like instructions
for agents.
At the same time, the list of issues on GitHub is empty, so the project looks as if nobody uses it.

## What

- Decide first: open tickets in GitHub Issues, or as now in `.scratch`.
- If GitHub: create one issue for each open ticket, and add labels for the roles of `docs/agents/triage-labels.md`.
- Delete the finished tickets. They stay in the history. Before that, move each decision that still counts into an ADR
  in `docs/adr` or into the document of its subject.
- Change the links to `.scratch` in `CLAUDE.md`, `docs/agents/issue-tracker.md`, `docs/STATIC.md`,
  `docs/MAINTENANCE.md`, `docs/VERSIONS.md`, `docs/DEVELOPING.md` and `docs/FOUNDRY.md`.

## Acceptance criteria

- [ ] Each open ticket is in exactly one place.
- [ ] No document links to a file that does not exist.
- [ ] `docs/agents/issue-tracker.md` describes the new way, so that the skills find the tickets.

## Notes

- An issue is public at once and sends messages. The owner agrees to the list before an agent creates the issues.
- The rules in "What a ticket must not contain" count for the issues too.
- If the owner keeps `.scratch`, deleting the finished tickets is still useful.
