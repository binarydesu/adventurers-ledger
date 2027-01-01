# Parts of the hosted edition

This page explains each part of the hosted edition: what the part does, where its code is, and what depends on it. It is
for a person who reads or changes the code. If you only want to use or host the page, read
[hosted/README.md](hosted/README.md).

The hosted edition is a folder of static files. A web server only delivers these files. All other work happens in the
browser of the user:

- The browser reads the 5etools data and builds the rules data.
- The browser stores the characters and the parties.
- The browser of the DM is the server of the party.

```mermaid
flowchart TB
    pages["Pages<br/>client/src/pages"] --> backend["Backend<br/>backend/static.js"]
    backend --> app["Requests<br/>static/app.js"]
    backend --> worker["Data build in a worker<br/>static/data-worker.js"]
    worker --> source["5etools copy<br/>address or ZIP file"]
    app --> ledger["API of the server<br/>static/ledger.js + server/api.js"]
    app --> tables["Tables of other DMs<br/>static/tables.js"]
    ledger --> store["Documents<br/>static/store.js + static/db.js"]
    ledger --> host["Own table as the DM<br/>static/table-host.js"]
    host <--> |"WebRTC, static/channel.js"| tables2["Browsers of the players"]
    tables <--> |"WebRTC, static/channel.js"| host2["Browser of another DM"]
```

In this page, `static/` stands for the folder `client/src/backend/static/`.

## 1. The files of the page

`npm run build:hosted` writes the folder `client/dist-hosted`. You can copy this folder to any web server.

| File | What it is | Where it comes from |
|---|---|---|
| `index.html` | The page | `client/hosted.html` |
| `assets/hosted-<hash>.js`, `.css` | The app with the roster and the sheet, and the styles | `client/src/main.jsx` and all that it imports |
| `assets/<name>-<hash>.js` | The other pages and the rare dialogs (see below) | The places that call `part()` of `client/src/lib/parts.jsx` |
| `assets/data-worker-<hash>.js` | The data build | `static/data-worker.js` |
| `demo/` | The free rules and the start of the demo (see part 5). Only there when the build gets `WITH_DEMO=1` | `client/demo` |
| `sw.js` | The service worker | `client/hosted-sw.js`, completed by `scripts/hosted-sw.mjs` |
| `lib/peerjs.js` | The library for direct connections | The package `peerjs` |
| `lib/LICENSES.txt`, `LICENSE`, `NOTICE.md` | Licenses of the shipped code | `client/vite.config.js` collects them |
| `manifest.webmanifest`, `icons/` | Name and icons of the installed app | `client/public-hosted`, `client/public/icons` |
| `legal.html` | Legal notice and privacy notice. Only there when the build gets the three `LEGAL_…` values | `client/legal-page.html`, `scripts/legal-page.mjs` |

The browser loads a page or a rare dialog only when somebody opens it. When the page has nothing to do, it gets the
other parts one after the other. Thus a page that is open during an update has all parts already. If a part does not
load, the page says so and has the button "Try again". The second try loads the whole page again. The service worker
keeps all parts for a start without a connection.

All addresses in the page are relative. Thus the page works in each folder of a web server.

A static web server does not send security headers. Therefore, `client/hosted.html` has a content security policy in the
page:

- Scripts, styles and workers come only from the own web server.
- Connections can go to each `https:`, `http:` and `wss:` address, because the user chooses the data source.
- Pictures can come from each address for the same reason.

## 2. How the build makes three editions

`client/vite.config.js` builds all editions from the same source files. The mode `hosted` replaces some names:

| Name in the code | File in the hosted edition | Why |
|---|---|---|
| `@backend` | `client/src/backend/static.js` | There is no Ledger server |
| `@edition` | `client/src/edition/own.jsx` | The filter and the texts are the ones of the Ledger |
| `@source` | `static/hosted-source.js` | The user chooses the data source |
| `node:…` | `static/node-shims.js` | A browser has no modules of Node.js |
| `./http.js` | `static/http.js` | A request has no stream and no headers |
| `./backup-api.js` | `static/no-backup.js` | The app writes its backup as a file |

`client/src/lib/edition.js` has the switches for the pages. In the hosted edition, `HOSTED` and `STATIC` are true and
`IN_SITE` is false. The build removes the code behind a switch that is false.

## 3. The start of the page

1. The browser loads `index.html`. If the service worker is active, the worker asks the web server first (see part 10).
2. `client/src/main.jsx` starts. Its first import is `lib/test-page.js`, which must run before all code that stores
   data.
3. `backend/static.js` reads the stored choice of the data source. It starts `LedgerApp`, which opens the own tables and
   connects to the others.
4. `startKeeping()` in `lib/keep-data.js` looks how safe the stored data is.
5. `lib/app.jsx` asks for `/api/session`. The answer comes from `static/app.js`, not from a server.
6. If no data source is chosen, `App.jsx` shows the page "Game data" (`pages/GameData.jsx`).
7. If a data source is chosen, `loadBundle()` gives the rules data, and the page "Roster" shows.
8. One second later, the app looks for new rules data in the background, at most once a day.

The router (`lib/router.js`) uses the part of the address after `#`. A web server never gets this part, so each page
works without rules for the web server.

## 4. The source of the rules data

`static/hosted-source.js` knows where the rules data is. The page "Game data" calls it.

| Choice | What happens |
|---|---|
| Address | The app reads `data/class/index.json` as a test. Only if this file is good, the app stores the address. |
| ZIP file | The app takes the data files out of the ZIP file and stores them. It does not need the ZIP file again. |

- The choice is in `localStorage` under `ledger.source`.
- A link to a GitHub repository becomes an address on `raw.githubusercontent.com`, because `github.com` does not allow
  other pages to read its files.
- A page with HTTPS cannot read an address with HTTP. The only exception is the same computer.
- The host must allow the read access (CORS). The browser does not tell the app the reason when a host refuses.
- An address can have a login for Basic Auth. The app sends the login only to the host of the data source.

After each change of the choice, the page loads again. Thus no part of the app can keep old rules data.

### ZIP file

`static/zip.js` reads the list at the end of the file and then only the wanted files. The size of the ZIP file has no
effect on the memory. A file can have 80 MB unpacked. `static/data-files.js` stores the files, still packed, in the
database `adventurers-ledger-data`. The limit for all packed files is 200 MB.

### Homebrew

The user adds homebrew as a file, from an address or from a repository. `addBrew` checks each file with the code that
checks an upload in the server edition. The limits are 100 files and 50 MB for each file. The app stores only the parts
that it uses.

## 5. The data build

The data build changes the 5etools files into one object, the *bundle*. The code is `server/data/compendium.js`, the
same as in the server edition. `static/data-worker.js` runs it in a worker, so the page can react during the build.

There are two builds:

| Part | Content | When it runs |
|---|---|---|
| `bundle` | Classes, species, spells, items and so on | At the start |
| `monsters` | The monsters, the tables for encounters and for loot | When a page asks for them |

`static/fetch-loader.js` reads the files, at most eight at the same time. `BIG` names the files that only the second
build reads.

If a homebrew file breaks the build, or if the build takes more than 90 seconds, the app builds the data again without
homebrew. The characters thus stay available, and the page shows a message.

### Finished data

A build takes some seconds. `static/built-data.js` stores the result for the next start, beside the data files. The app
uses a stored result only when these three values are the same:

- the name of the worker file, which has a hash of its code
- the data source
- the numbers of the homebrew files

For an address, the app looks for new files at most once in 24 hours. After a look that failed, it waits one hour. It
asks for the state of each file with `HEAD`, and compares `ETag`, `Last-Modified` and the length. If a file is
different, the worker builds the data again. If the result is different, the user gets a message. The open page keeps
its data until the next start.

### The demo

The demo is the same page with `?demo` in its address. The button "Try the demo" on the first page leads to it.

- Only a build with `WITH_DEMO=1` has the demo, for example the public page of this project. `HAS_DEMO` in
  `lib/edition.js` is then true. Without it, the page has no button and ignores `?demo`.
- `client/demo/srd` has the free rules (SRD 5.1 and SRD 5.2, license CC BY 4.0) in the format of 5etools. Do not put other
  content of a rulebook there. A script writes these files, see below.
- `client/demo/extras.mjs` has what the free rules do not have: names, reasons for an adventure and treasure tables. All of
  it is invented. `client/demo/rules.mjs` puts everything together.
- `client/demo/start.mjs` makes the two characters and the party with the code of the app. It runs during the build.
- `DEMO` in `lib/edition.js` is true in the demo. `static/hosted-source.js` then reads the folder `demo/data/`, and
  `DemoDb` in `static/db.js` holds the documents in memory. A reload starts the demo again.
- `lib/test-page.js` puts `demo:` before each name in the storage. Thus the demo never changes the data of the user.
  `endDemo()` in `lib/demo.js` removes these names.
- The browser loads the folder `demo/` only in the demo. It is not in the list of the service worker.
- `components/DemoLine.jsx` has the button "Sources" with the two notices of the license. Do not change their words.

The entries have the same names and the same sources as in 5etools (`PHB`, `XPHB`, `DMG`, `XDMG`, `MM`, `XMM`), so a
character of the demo works with the full data. A few entries have another name in the free rules, such as "Acid Arrow".
The 5etools data names it in the fields `srd` and `srd52`. When a user loads a character, `shared/engine/srd-names.js` puts
the names of the books there. `test/realdata/demo-export.test.js` compares the sheets of all classes in both.

To make the files again, get a copy of https://github.com/open5e/open5e-api and run:

```sh
node scripts/srd/build.mjs /path/to/open5e-api
```

The script names the commit that it was made for. The files `…-corrections.mjs` have the mistakes of the source, and the
files `…-texts.mjs` have sentences of the free rules that the source does not have. After a change, run
`node --test test/unit/demo.test.js` and `npm run test:realdata`.

## 6. The API without a server

The pages send requests such as `GET /api/characters`. In the hosted edition, these requests never leave the browser.

`request()` in `backend/static.js` makes a copy of the body and calls `LedgerApp` in `static/app.js`. This class decides
who answers:

| Request | Who answers |
|---|---|
| `/api/session` | `app.js` itself. The user is always signed in. |
| `/api/local/…` | `app.js` itself: backup, name of the player, state of the tables, data of an invite |
| A party of another DM | `static/tables.js`, which asks the browser of the DM |
| All other requests | `static/ledger.js`, which runs the API of the server |

`static/ledger.js` gives `server/api.js` a store, the rules data and one user. This user has the id `localuser` and the
role `admin`, because the browser has only one user. `ROUTES_RE` lists the paths that this edition has. Accounts,
uploads and settings of the server are not among them.

The rules for access, the checks of the input and the limits are thus the same as in the server edition.

## 7. The store of the documents

| File | What it does |
|---|---|
| `static/db.js` | Reads and writes the rows of the database `adventurers-ledger` in IndexedDB |
| `static/store.js` | Looks like the store of the server. It runs one step at a time. |
| `static/live.js` | Sends events to the pages, to other tabs and to the players |

Each row has a key such as `characters/<id>`, the document and a revision number. A step works as follows:

1. The store reads the rows that are newer than the revision that it knows.
2. The API changes the documents in memory.
3. The store writes all changes in one transaction, but only if the revision in the database is still the same.
4. If another tab was faster, the store forgets the changes, and the step runs again. It tries this eight times.
5. After the write, `live.js` sends the events of the step.

Thus two tabs cannot overwrite the changes of each other. A step that fails changes nothing.

### All places where the browser stores data

| Place | Name | Content |
|---|---|---|
| IndexedDB | `adventurers-ledger` | Characters, parties, NPCs, roll tables, trash, tables of other DMs, name of the player |
| IndexedDB | `adventurers-ledger-data` | Files of the ZIP file, homebrew, finished rules data |
| IndexedDB | `ledger-folder` | The folder for the automatic file, and which homebrew is in it |
| IndexedDB | `ledger-sheet-template` | The copy of the official character sheet that the user gave to the app |
| localStorage | `ledger.…` | Choice of the data source, language, night mode, day of the last file, time of the first change after it, and small settings |
| sessionStorage | `ledger.…` | Things of one tab: dice log, open changes of the initiative |
| Cache storage | `ledger <folder> \| …` | Files of the app and at most 400 pictures |

## 8. How the characters stay safe

A browser can delete the data of a page. `lib/keep-data.js` has three ways against this.
`components/storage/KeepDataDialog.jsx` shows them.

| Way | What the app does | Browsers |
|---|---|---|
| Promise of the browser | After the first change, the app calls `navigator.storage.persist()` | All. The browser or the user decides. |
| Installed app | The app shows its own button for the installation | Chrome and Edge. On other devices, the dialog has the steps. |
| File in a folder | The app writes all data to a file after each change | Chrome and Edge, on a computer and on Android |

For the file in a folder, the app waits 5 seconds after a change, and at least 60 seconds between two files. It never
writes a file without content. If the browser loses its data, the last good file thus stays.

`lib/folder-files.js` names the files in the folder:

| File | When the app writes it |
|---|---|
| `adventurers-ledger-<mark>.json` | After each change |
| `adventurers-ledger-<mark>-friday.json` | Before the first save of a new day. It gets the last file of the day before, under the name of its day. |
| `adventurers-ledger-<mark>-homebrew.json` | When the homebrew files are different |

The app never deletes a file in the folder.

### The file

`lib/backup-file.js` puts the parts of the file together and takes them again:

| Part | Content | Code |
|---|---|---|
| `characters`, `parties`, `npcs`, `rollTables` | The documents. A party has no keys and no members. | `backup()` and `restore()` in `static/ledger.js` |
| `settings` | The settings of the list in `lib/settings.js`, and the name of the player | `lib/settings.js` |
| `gameData` | The homebrew and the address of the rules data, without the login. Only in this edition. | `static/game-data-file.js` |

If you add a setting that a user would miss in a new browser, add it to the list in `lib/settings.js`. Homebrew with more
than 80 MB of text stays out of the file, and the app says so. An older version of the app takes the documents and ignores
the other parts.

### The reminder

`lib/save-due.js` decides when the page "Roster" shows the button that saves at once: without any file, or 7 days after the
first change that no file has. In Safari without an app icon, it is one day, because Safari can delete the data after 7
days. Each write to the database sends the event `ledger:saved` with the kinds of documents.
`keep-data.js` counts only the kinds that a file has.

## 9. Parties over a direct connection

There is no server that all players can reach. Therefore, the browser of the DM is the server of the party. The code
calls an open party a *table*. The table is open only while the browser of the DM has the app open.

### Find each other

`static/peer.js` uses the library PeerJS. The DM registers the address `ledger-<code>` at the public broker of PeerJS.
The players ask the broker for this address. After that, WebRTC connects the two browsers. If a direct way is not
possible, the two browsers cannot play at one table, and the player reads this. The app has no relay: the settings of
PeerJS name two relay servers, but on 2026-12-31 their names had no address.

An invite link is `<code>.<secret>?p=<settings>`. The code is the address. The secret never goes over the connection.

The settings let a player make a character before the table opens. [STATIC.md](STATIC.md#before-the-table-opens)
describes them. In this edition, the link can have two more values:

- The address of the rules data, if the DM shares it. The link never has the login, a ZIP file or an address that leads
  only to the computer of the DM.
- The address of the homebrew repository that the DM used last. `static/brew-repo.js` loads the homebrew from there after
  a click. It finds a file by the name of its source in the index files of the repository.

The app first asks the table. For the party, it makes only one try of 6 seconds if the link has settings. For the rules
data, it makes a second try, because only the table can send the homebrew files.

### Prove the identity

The broker could try to sit between the two browsers. `static/channel.js` prevents this:

```mermaid
sequenceDiagram
    participant P as Player
    participant D as DM
    P->>D: hello (mode, user, random number)
    D->>P: challenge (random number, proof of the DM)
    Note over P: Checks the proof
    P->>D: proof of the player
    Note over D: Checks the proof
    D->>P: ready
```

A proof is an HMAC with the secret. It covers the fingerprints of the encryption on both sides. A third party in between
has other fingerprints, so its proof is wrong. A new player uses the secret of the invite. When the player has joined,
the DM gives the player an own key, and later connections use this key.

### Limits

The channel cuts a message into parts of 12,000 characters. Before the proof, a message can have 4,096 characters, and
after it 4 MB. Each side also has a budget of characters and requests that fills again over time. Without this budget,
one player could block the browser of the DM.

### The side of the DM

`static/table-host.js` receives the requests of a player and gives them to the same API as the pages of the DM. The API
sees the player as a normal user with the role `user`. The player can use:

- the paths of this party
- the characters of this party, to read them or to change the own ones
- `/table/join`, `/table/name` and `/table/party` for the membership
- `/table/source` and `/table/homebrew`, which tell a new player where the rules data is and send the homebrew files

The DM can switch off the last two. The login of a data source never goes to a player. The homebrew files go in parts,
with at most 8 million characters in each connection.

### The side of the player

`static/tables.js` holds the connection. It tries again after 2, 5, 10, 20 and then each 30 seconds.

The document in the browser of the player stays the original. The table gets a copy without the private journal and the
private fields. A sync (`static/table-sync.js`) brings both copies together:

- The changes of the player go to the table.
- From the table, the player takes only the play state, the inventory and the coins.
- If both sides changed a number of coins or items, `static/counts.js` adds both changes.
- For all other fields, the newest change wins. The player gets a message about a value that got lost.

Without a connection, the player can still use the sheet. The next connection starts a sync. `VIEWS` lists the parts of
a party that the player can also read without the table, for example the notes and the treasury.

### Untrusted answers

The browser of a DM can send wrong or harmful data. `static/answers.js` therefore builds each answer and each event
again, field by field, with a type and a limit. A field that this file does not know does not get to the pages.

**If you add a field to an answer of the party API, add it to `answers.js` too.** Without this step, the field works in
the server edition only.

## 10. The service worker

`client/hosted-sw.js` keeps the files of the app, so the app starts without a connection.

- With a connection, the worker always asks the web server for the page first. It uses the stored page after 4 seconds
  without an answer.
- Each version has its own cache. The build writes the list of the files and their hashes into `sw.js`. A version counts
  only when all files are there and correct.
- A new version waits until the user closes all pages of the old version.
- The worker keeps at most 400 pictures. It keeps only pictures that it can read (CORS), because Chrome counts about 7
  MB of storage for each other picture.
- The name of a cache has the folder of the page, because the test page is in a folder of the real page.
- If the web server has no `sw.js` any more, the worker deletes its caches and removes itself.

The rules data is not in these caches. It is in IndexedDB (see part 5).

## 11. The pages

The pages are the same files as in the other editions. These are the ones with parts for the hosted edition:

| File | What is different |
|---|---|
| `pages/GameData.jsx` | Only in this edition: data source, homebrew, backup, and the button of the demo |
| `components/DemoLine.jsx` | The line at the top of the demo |
| `pages/Roster.jsx` | Reminder for the backup, and "How to keep them safe" |
| `pages/Party.jsx` | Name of the player, invite link, and the state of the table (`components/party/TableBox.jsx`) |
| `components/AppFoot.jsx` | Links to the version, the forms on GitHub and the legal notice |
| `components/DataFormatNotice.jsx` | Message about new rules data |

The edition has no pages for accounts, users and administration.

## 12. The way to the web

| Workflow | What it does |
|---|---|
| `.github/workflows/ci.yml` | Runs the tests. For the branch `main`, it then gives the tested folder to `pages.yml`. |
| `.github/workflows/pages.yml` | Puts the folder on GitHub Pages |
| `.github/workflows/test-page.yml` | Puts a branch into the folder `test/` beside the real page |

The test page and the real page have the same origin, so they would share one storage. `lib/test-page.js` puts
`test-page:` before each name in the storage of the test page. A test thus never changes real characters.

## 13. The tests

`WITH_DEMO=1 npm run build:hosted && npm run test:hosted` runs the browser tests of this edition.

| File | What it tests |
|---|---|
| `test/hosted/hosted.spec.js` | Data source, homebrew, pages, parties between two browsers |
| `test/hosted/demo.spec.js` | The demo, and that it leaves the data of the user alone |
| `test/hosted/parts.spec.js` | The pages and dialogs that load later, also when they do not load |
| `test/hosted/closed-table.spec.js` | The invite link while the table is closed: rules data, homebrew, and the later join |
| `test/hosted/no-connection.spec.js` | What the DM and the player read when the broker is silent, or when no direct way opens |
| `test/hosted/keep.spec.js` | The ways to keep the characters |
| `test/hosted/offline.spec.js` | The service worker, with two versions of the page |
| `test/hosted/phone.spec.js` | All pages and dialogs in the size of a phone |
| `test/hosted/broker.mjs` | A local broker, so no test uses the public one |
| `test/hosted/hosted-server.mjs` | The page on port 8096, and synthetic 5etools data on port 8097 |

`test/helpers/table-pair.mjs` connects several apps in one Node.js process. The unit tests of the parties use it without
a browser.

## 14. What the edition needs from outside

| What | What for | Without it |
|---|---|---|
| Web server | Files of the app | The installed app still starts from the cache |
| 5etools copy | Rules data and pictures | The app starts with the finished data. Pictures that the cache does not have are missing. |
| Public broker of PeerJS | The start of a connection at a table | No new connection. Characters still work. |
| GitHub | List of homebrew, links for feedback | Only these functions are missing |
