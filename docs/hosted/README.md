# Adventurer's Ledger: hosted edition

A character builder, character sheet and party tracker for Dungeons & Dragons 5th edition, as a page of its own.
It supports the 2014 rules and the 2024 rules. It needs no Ledger server, no account and no 5etools site around it. Plain web space such as GitHub Pages is enough.

The page brings no game content. Each person selects a 5etools copy on the first page, and is responsible for using data they are allowed to use.

## First start

| Data source | What you need | Pictures of the books |
|---|---|---|
| ZIP from this device | The ZIP file of a 5etools copy, as it is | No |
| Address of a 5etools copy | A copy with HTTPS and without a login. Its server must send the header `Access-Control-Allow-Origin` (CORS). | Yes |

The app takes only the data files out of the ZIP and keeps them in the browser, still packed. After that, it loads no game data from outside. To update the data, select a new ZIP on the page "Backup & data".

With an address, the app loads the data from there at each start. The server of the copy sees the internet address of each person who uses it.

The ZIP also works on a phone, because the app reads only the parts that it needs. The browser must be from 2023 or newer.

## Characters and backup

The characters are only in your browser. If you clear its data, they are gone.

- "Save all to a file" on the pages "Roster" and "Backup & data" saves all characters. The box changes its color when you have never saved a file, or when the last one is older than a week and a character changed since then. Parties and homebrew are not in the file.
- "Load from a file" reads this file, the file of one character and an actor file of Foundry VTT.
- To use another device, save the file on the first one and load it on the second one.
- Safari can delete the data of a page that you do not open for seven days. On an iPhone or iPad, add the page to the Home Screen and use it there. The page on the Home Screen has its own storage, so load your file there.

## Homebrew

"Add homebrew files" on the page "Backup & data" takes 5etools homebrew files (JSON) from your device. They stay in this browser. The page names a file that it cannot use, and why.

## Parties

**Not ready yet:** the page does not bring the PeerJS library, so no table opens until it is added.

1. The DM creates a party and checks the allowed books. A new party allows only the core books.
2. The DM selects "Open the table" and sends the invite link to the players.
3. Each player opens the link, selects a data source at the first visit, selects a character and joins.

The party is in the browser of the DM, so the table is open only while the Ledger is open there. Without the table, a player plays on with the character. The app brings both copies together later. Coins and quantities that changed on both sides add up. For any other value, the newer change counts, and the sheet names a value of the player that got lost.

The browsers find each other through the public broker of PeerJS and then talk directly. They learn the internet address of each other. Some networks do not allow such connections. On an iPhone, an invite link opens in Safari. If you use the page on the Home Screen, copy the link into the field "Invite link" on the page "Parties" there. See [SECURITY.md](SECURITY.md).

## What this edition cannot do

- It has no accounts and no copy of your characters on a server. A new device starts empty.
- A party has no life of its own: without the browser of the DM, the table is closed. A party is not in the backup file.
- With a ZIP, there are no pictures of the books and no links to the pages of 5etools.
- It cannot sign in to a 5etools copy, and it cannot read one with HTTP or without CORS.
- It has no list of the public homebrew repository. Homebrew comes only from files.
- It has no blocklist for the whole app. The DM still selects the allowed books of a party.
- It does not work without a connection, because the page itself comes from the web. The data of a ZIP does not load again.

## Put it on a web space

1. Run `npm ci` and `npm run build:hosted`. The page is then in `client/dist-hosted`.
2. Copy the content of this folder to any folder of a web space with HTTPS.

On GitHub, the workflow `pages.yml` does this at each push to `master`. In the settings of the repository, set the source of Pages to "GitHub Actions" once.

## License

MIT, see the file `LICENSE`. The file `NOTICE.md` lists third-party code.

Adventurer's Ledger is unofficial fan software. It is not affiliated with Wizards of the Coast or the 5etools project.
