# Domain docs

This repository has one context.

## Glossary

`GLOSSARY.md` in the repository root is the glossary. Where a skill says `CONTEXT.md`, use `GLOSSARY.md`.
Do not create `CONTEXT.md` or `CONTEXT-MAP.md`.

Each entry has the term in bold, a definition and an `_Avoid_` line.

## Decision records

Architecture decision records (ADRs) go into `docs/adr/`. Create the folder for the first ADR.

Smaller decisions of the owner are in `docs/DECISIONS.md`, one line for each.

## Before you explore the code

1. Read `GLOSSARY.md`.
2. Read the ADRs for the area that you will change.
3. Read `docs/ARCHITECTURE.md` for the layers.

If a file or folder does not exist, continue. Do not report it.

## Use the words of the glossary

When you name a domain concept in a ticket, a proposal or a test name, use the term from `GLOSSARY.md`.
Do not use a word from an `_Avoid_` line.

If the glossary does not have the concept, check your wording first. If the project needs a new term,
tell the owner or use the `domain-modeling` skill.

## Conflicts with an ADR

If your proposal contradicts an ADR, say so. Name the ADR and say why the owner can open it again.
