# Say in the README how the project uses AI (S)

**Status:** needs-info
**Category:** enhancement
**Blocked by:** None

**Value:** A reader learns it from the project and not from the list of contributors.

**Problem:** GitHub shows `claude` with 282 commits and the owner with 122. No commit hides it, but `README.md` and
`CONTRIBUTING.md` do not name it. That looks like a secret.

## What

- Add a short section to `README.md`: what Claude writes, what the owner decides, and what the owner checks by hand.
- Say where the pictures come from: the icon, the pixel avatars and the crests. The parts are code in this repository.
- Add a rule for contributions to `CONTRIBUTING.md`: AI is allowed, the contributor says so, understands the change and
  tested it.
- Add the same short text to the README files in `docs/server`, `docs/static` and `docs/hosted`, because the packages
  ship them.

## Acceptance criteria

- [ ] The section has only facts that the owner confirmed.
- [ ] `README.md`, `CONTRIBUTING.md` and the three README files of the editions say the same.

## Draft

The owner changes or confirms each sentence. The parts in brackets are open.

> ## How this project uses AI
>
> Claude, an AI model from Anthropic, writes most of the code, the tests and the documents. The commits name it. The
> owner says what the app does, decides on the design and on each release, and [what the owner checks].
> [Whether a group plays with the app.]
>
> The icon, the pixel avatars and the crests are code in this repository. No image generator made them.

For `CONTRIBUTING.md`:

> You can use AI for a contribution. Say so, understand each line, and test it.

## Questions for the owner

1. Which parts do you check yourself: the app by hand, the rules, the code?
2. Did your group play with the app already? If not, the text says so.
3. Do you want to write the section yourself? Your own words are better here than a text from an agent.
