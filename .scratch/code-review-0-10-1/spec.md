# Findings of the code review of 0.10.1

The review of 2026-12-28 looked at the whole code of release 0.10.1 (commit `bc63e63`) with two questions. Does the
code follow the standards of the repository? Does it do what the tickets ask for? The line numbers in the tickets are
for this commit. The reviewers proved the findings with a script or by reading. A ticket says so when a point is not
proved yet.

## Order

1. Loss of data: 02, 03, 09, 01, 32, 33.
2. Wrong rules: 35, 36, 31, 37.
3. The other tickets of the category "bug".
4. The tickets of the category "enhancement".

## Server and documents

- 01: The data cache ignores the address of the source
- 02: A write error of the server does not reach the user
- 03: A damaged users.json looks like a new installation
- 04: Two registrations at the same time get the same name
- 05: A late save brings a deleted party back
- 06: Names such as "constructor" on plain objects
- 07: More than four requests to the source at the same time
- 08: The server does not ask the source once a day
- 09: A backup with valid data cannot be restored
- 10: A restore loses data of members that are not in the file
- 11: The test page can bring back an older main page
- 12: Three places in the documents do not match the code
- 13: Copies of the same check in the server

## Pages

- 14: The quick build keeps choices of the other rules
- 15: The pages guess when the new rules data is ready
- 16: A roll for hit points stays after a change of the class
- 17: A failed load shows no message
- 18: Small faults of the party page
- 19: The details show other prerequisites than the list
- 20: A reader of a sheet gets an empty tab
- 21: Texts of the app outside of en.js
- 22: Rules of the game in pages and components
- 23: Dialogs that no phone test opens
- 24: Structure of two parts of the client

## Editions without a server

- 25: The old connection to the table stays open after an error
- 26: Pictures at the table are missing until a reload
- 27: "Not saved" stays after a short error
- 28: Two faults in the service worker of the server edition
- 29: Two tabs and the database of the browser
- 30: Copies of the same code in the client

## Rules, Foundry export and sheets

- 31: The data check does not see a wrong hit die
- 32: The Foundry export loses the XP and the active effects
- 33: The Foundry export loses a feature that two classes have
- 34: XP, item spells and areas on the printed sheets
- 35: Free uses by proficiency bonus or ability count as one
- 36: Wrong hit points after a long rest with an own effect
- 37: The 2024 fighter cannot replace a rune
- 38: Different checks for names
- 39: Copies and unused code in the rules engine

## At the table

- 40: The report of a fight gets lost
- 41: A roll in the preview of a monster is not secret
- 42: The planner of encounters misses its tables after an error
- 43: "Undo" changes the order of two equal values
- 44: An effect does not end with the concentration
