# What a skeptical stranger sees first

**Goal:** A person who does not know the project, and who distrusts projects made with AI, finds honest answers to
three questions: who made this, does it work, and will it be there next year.

## Where the tickets come from

A look at the repository from the outside on 2026-12-29, at version 0.10.1. The numbers in the tickets are from this
day.

1. The README says nothing about the use of AI, but the list of contributors shows it.
2. The pace of commits and releases is much higher than one person can read.
3. The app shows nothing to a visitor who has no 5etools data.
4. The documents and the tickets are long, and all have the same voice.
5. Some functions are far from the core of the app.
6. Some functions and one test file are very long.
7. The code has no linter and no type check, and the browser loads the whole app at once.

## Decisions

- The project says openly how it uses AI. It does not hide it, and the history of the commits stays as it is.
- The missing proof of use at a real table is ticket 06 in `.scratch/release-1-0`. It has no second ticket here.
- `shared/engine/evaluate.js` is long too. `.scratch/evaluate-audit` covered it, so it has no ticket here.

## Tickets

| No. | Ticket | Point | Who |
|---|---|---|---|
| 01 | Say in the README how the project uses AI | 1 | Needs facts from the owner |
| 02 | A fixed pace for releases, and no new functions before 1.0 | 2 | Owner decides |
| 03 | A demo with invented data | 3 | Agent |
| 04 | Move the open tickets to GitHub Issues | 4 | Owner decides |
| 05 | A shorter README with a personal voice | 4 | Needs text from the owner |
| 06 | Decide about the functions far from the core | 5 | Owner decides |
| 07 | Split `registerApi` by subject | 6 | Agent |
| 08 | Split `flows.spec.js` into independent files | 6 | Agent |
| 09 | A linter in the CI | 7 | Owner approves the packages |
| 10 | Load rare pages only when somebody opens them | 7 | Agent |
| 11 | A type check for the rules engine | 7 | Owner decides |
| 12 | Prepare the first public post | 1, 2 | Owner |

## Order

01 and 03 first, because each visitor sees them. Then 02, because it gives time for the rest. 09 comes before 07 and
08, because a linter makes these moves safer. 12 is the last one.
