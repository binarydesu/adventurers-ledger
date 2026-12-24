# T13: Game master: group rest and level progress (M)

**Status:** done

**Category:** enhancement

**Blocked by:** None

**Value:** The game master starts a rest for the group and tells the players when they level up.

**Build:** First slice: a rest request and a "level up" signal from the party page. Add XP in a second slice.

**Accept when:**
- The game master sends a short or long rest request. Each open sheet shows it.
- The sheet changes only after its player confirms in the rest dialog (T3).
- The server accepts a request only from the game master of that party.
- After the "level up" signal, each member sheet shows a link to the level-up page.

**Start:** `client/src/pages/Party.jsx` (`MemberCard`, `PartyPage`), `server/api.js`, `server/live.js`,
`shared/character.js`.

**Data:** No data for rests and milestones. For XP, a "Character Advancement" table is in `data/book/book-phb.json`
and `data/book/book-xphb.json`. Ledger does not load these files now (`server/data/loader.js`).

**Open questions:** Does your group use XP or milestones? May the game master apply a rest without a confirmation?

## Comments

2026-12-23:

- Fixed: `POST /api/parties/:id/signal`. The party stores the last signal, so a sheet that opens later shows it too.
- Decision: the DM cannot apply a rest without the player. XP is not part of this slice.

2026-12-24:

- Second slice done: a party levels up freely, by milestone or by experience points (`shared/leveling.js`). The game
  master releases levels and gives points on the party page, also from an encounter.
