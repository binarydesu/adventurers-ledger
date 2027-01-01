# Parts of the static edition

This page explains each part of the static edition: what it does, where its code is, how the parts work together, and
where they touch the 5etools site. It is for a person who reads or changes the code. To install the page in a site, read
[static/README.md](static/README.md). To change the code, read [DEVELOPING.md](DEVELOPING.md).

The static edition is one more page in a 5etools site, `ledger.html`. It has the header and the menu of the site. There
is no Ledger server. The web server of the site delivers files, and the browser does all other work.

The statements about 5etools are from the source code of version 2.42.1. In this page, `static/` stands for the folder
`client/src/backend/static/`.

## 1. The big picture

```mermaid
flowchart TB
    subgraph site["5etools site"]
        frame["Header, menu, search, night mode"]
        brew["Homebrew, prerelease content, blocklist"]
        files["data/ and img/"]
        sw["Service worker"]
        peerlib["lib/peerjs.js"]
    end
    subgraph ledger["Adventurer's Ledger in ledger.html"]
        pages["Pages<br/>client/src/pages"]
        engine["Rules engine<br/>shared/engine"]
        backend["Backend<br/>backend/static.js"]
        worker["Data build in a worker<br/>static/data-worker.js"]
        api["API of the server<br/>static/ledger.js + server/api.js"]
        db["IndexedDB<br/>static/db.js"]
        party["Party connection<br/>static/table-host.js, tables.js"]
    end
    frame --- pages
    pages --> engine
    pages --> backend
    backend --> worker
    backend --> api
    backend --> party
    api --> db
    files --> worker
    brew -->|"static/site-content.js"| worker
    peerlib --> party
    sw -.->|"keeps the files"| ledger
```

The Ledger changes no file of the site and no setting of the user there. It writes to the storage of the site at two
places:

- a copy of the content of the Ledger, below the key `adventurers-ledger` (see part 8)
- the homebrew of an invite link, with the functions of the site, only after a click of the player (see part 9)

## 2. All points of contact with the site

This table is the complete list. If 5etools changes one of these points, the static edition can break.

| Point of contact | What the Ledger uses | Where in the Ledger |
|---|---|---|
| Address of the page | `ledger.html` is in the main folder, beside `data/`, `img/`, `js/`, `css/` and `lib/` | `static/site-source.js` |
| Frame of the page | The elements `#navigation` and `#navbar`, the classes `page__header`, `viewport-wrapper`, `container` | `client/ledger.html` |
| Styles | `css/bootstrap.css`, `css/main.css`, the layer `vetools` | `client/public-static/css/ledger/site.css` |
| Colors of the books | The rules `.ve-source__…` in `css/main.css`. Without them, each book has a color from its name. | `shared/source-colors.js`, `static/fetch-loader.js` |
| Night mode | The class `ve-night-mode` on the element `html` | `client/vite.config.js` |
| Data | `data/**/*.json` | `static/fetch-loader.js` |
| Pictures | `img/` | `imageUrl` in `backend/static.js` |
| Homebrew | `BrewUtil2.pGetBrew()` | `static/site-content.js` |
| Prerelease content | `PrereleaseUtil.pGetBrew()` | `static/site-content.js` |
| Homebrew of an invite link | `pGetSourceUrl()` and `pAddBrewFromUrl()` of `BrewUtil2` and `PrereleaseUtil` | `addSiteBrews` in `static/site-content.js` |
| Blocklist | `ExcludeUtil.pInitialise()` and `ExcludeUtil.getList()` | `static/site-content.js` |
| State file | `StorageUtil.pGet()` and `StorageUtil.pSet()` | `siteStorage` in `static/site-source.js`, `static/state-copy.js` |
| Wide mode | The class `style-switch__wide` on the element `html` | `client/public-static/css/ledger/site.css` |
| Direct connection | `lib/peerjs.js`, which gives the object `Peer` | `static/peer.js` |
| Links to entries | Pages such as `spells.html`, the form of the part after `#`, and the source of a tag that names none | `shared/tags.js` |
| Dice roller | `Renderer.dice.addRoll()` and `Renderer.dice.getRoller()`, and the elements with the classes `rollbox-min`, `head-roll`, `out-roll`, `out-roll-wrp`, `out-roll-id`, `out-roll-item` and `ipt-roll`. Without one of them, the app shows its own dice log. | `static/site-roller.js`, `components/SiteDiceLog.jsx`, `client/public-static/css/ledger/site.css` |
| Hover windows | `Renderer.utils.getTagMeta()`, and `pHandleLinkMouseOver()`, `handleLinkMouseMove()` and `handleLinkMouseLeave()` of `Renderer.hover`. Without one of them, the texts are as in the other editions. | `static/site-hover.js`, `components/SiteRefs.jsx` |
| Filter of the lists | `js/filter-common.js` and the scripts `js/filter-spells.js`, `-items`, `-feats`, `-optionalfeatures` and `-bestiary`, with the classes `PageFilterSpells` and so on. The Ledger uses `mutateForFilters()`, `addToFilters()`, `pInitFilterBox()`, `_pPopulateBoxOptions()`, `trimState()` and `toDisplay()` of these classes, the classes `FilterBox` and `Filter`, `DataLoader.pCacheAndGetAllSite()`, `-Prerelease()` and `-Brew()`, `veE()`, and the groups "Type", "Speed Type", "Miscellaneous" and "Challenge Rating" for Wild Shape and familiars. It clears `_selFn` and `_deselFn` of each group, because the site hides entries with a newer print. If one of these fails, the click opens the filter of the Ledger. | `static/site-filter.js`, `client/src/edition/site.jsx` |
| Texts of the entries | `UrlUtil.URL_TO_HASH_BUILDER`, `DataLoader.pCacheAndGet()` and `Renderer.hover.getHoverContent_stats()`, and the attributes `data-packed-dice`, `data-vet-page` and `data-vet-hash`. Without one of them, or without the entry, the text is the one of the Ledger. | `static/site-text.js`, `client/src/edition/site.jsx` |
| Keys in a window of the site | `UiUtil.isAnyModalOpen()`. While it is true, a dialog of the Ledger below does not take the keys. | `client/src/edition/site.jsx`, `components/ui.jsx` |
| Windows for the content | `ManageBrewUi.pDoManageBrew()` in `js/utils-brew/utils-brew-ui-manage.js`, with `BrewUtil2` or `PrereleaseUtil`. If that fails, the button opens the page `managebrew.html` or `manageprerelease.html`. The blocklist is always a link to `blocklist.html`. On a phone, the Ledger puts the buttons of the window on more lines, with the classes `ve-ui-modal__inner` and `ve-mobile-sm__flex-col`. | `static/site-manager.js`, `components/sources/SiteContent.jsx`, `client/public-static/css/ledger/site.css` |
| Lists of the Bestiary | `StorageUtil.pGet()` for the keys `sublist_bestiary.html` and `listSaveManager_bestiary.html`. The Ledger only reads them. | `static/site-encounters.js`, `components/party/BestiaryLists.jsx` |
| DM Screen | The address `dmscreen.html` of the page around the frame. There, the Ledger hides the header and the menu. | `client/src/lib/dm-screen.js`, `client/public-static/css/ledger/site.css` |
| Service worker | It keeps `*.html`, `js/**/*.js`, `lib/**/*.js` and `css/**/*.css` | Names of the files in `client/vite.config.js` |
| Menu | One line in `js/navigation.js`, below the line of the Stat Generator. A person adds it by hand, or the build of an own image adds it | [static/README.md](static/README.md), `deploy/5etools-image/add-to-site.mjs` |
| Link in the menu | A link to `ledger.html` in `#navigation`. With it, Safari shows the steps for the home screen. | `components/storage/KeepDataDialog.jsx` |

## 3. The files of the edition

`npm run build:static` writes the folder `client/dist-static`:

| File | Content | Source |
|---|---|---|
| `ledger.html` | The page | `client/ledger.html` |
| `js/ledger/ledger.js` | The app. The other editions load some pages later. Here, all is in one file: the names have no hash, so a browser could mix the parts of two versions. | `client/src/main.jsx` and all that it imports |
| `js/ledger/data-worker.js` | The data build | `static/data-worker.js` |
| `css/ledger/ledger.css` | The styles of the app | `client/src/styles.css` |
| `css/ledger/site.css` | The border between the styles of the site and of the app | `client/public-static` |

`node scripts/package-site.mjs` makes the ZIP file for the release. It adds the license, the README and the security
page to `js/ledger`. The script stops if a file is outside of `ledger.html`, `js/ledger` and `css/ledger`. Thus the ZIP
file cannot replace a file of the site.

The names have no hash, unlike the names in the other editions. The reasons:

- An update replaces the old files. Files with a hash would collect in the folder.
- The page generator of 5etools can name them.

### What the build replaces

`client/vite.config.js` builds the edition with `--mode static`. It replaces these names in the code:

| Name | File | Why |
|---|---|---|
| `@backend` | `client/src/backend/static.js` | There is no server for the requests |
| `@edition` | `client/src/edition/site.jsx` | The filter and the texts come from the 5etools site |
| `@source` | `static/site-source.js` | The data comes from the site |
| `node:…` | `static/node-shims.js` | A browser has no modules of Node.js |
| `./http.js` | `static/http.js` | A request in the browser has no stream |
| `./backup-api.js` | `static/no-backup.js` | The backup is a file that the app writes itself |

In `client/src/lib/edition.js`, the switches `IN_SITE` and `STATIC` are true, and `HOSTED` is false. The build removes
code behind a false switch.

## 4. The start, step by step

```mermaid
sequenceDiagram
    participant S as Site
    participant L as Ledger page
    participant W as Worker
    participant D as IndexedDB
    S->>L: ledger.html, styles of the site, styles of the Ledger
    S->>L: Menu and night mode start
    L->>D: Open the own characters and parties
    L->>L: Wait until the scripts of the site have run
    L->>S: Homebrew, prerelease content, blocklist
    L->>W: Start with these files and the address of data/
    W->>S: Load the data files
    W->>L: Rules data
    L->>L: Show the page "Roster"
```

1. The browser loads `ledger.html`. The page has the scripts of the site that the menu, the search and the homebrew
   need.
2. The build puts the script of the Ledger into the head of the page. Thus it starts before some scripts of the site are
   ready.
3. `client/src/main.jsx` draws the app into `#root`, which is in `#ledger-app`.
4. `backend/static.js` opens the database and starts `LedgerApp` (`static/app.js`).
5. `readContent()` in `static/site-source.js` waits for the event `DOMContentLoaded` or `load`. After it, `BrewUtil2`,
   `PrereleaseUtil` and `ExcludeUtil` exist.
6. A worker builds the rules data (see part 6).
7. `lib/app.jsx` makes the index for the rules engine, and the page shows.

The app does not register a service worker, because the one of the site is in charge of the whole folder.

## 5. The page inside of the site

### The frame

`client/ledger.html` copies the frame of a normal 5etools page: the header, the menu and the box `viewport-wrapper`.
`js/navigation.js` of the site fills the menu. The app itself leaves out what the site already has:

| The site has | So the Ledger leaves out | Where |
|---|---|---|
| Header with the title | Its own header | `App.jsx` |
| Switch for the night mode | Its own switch | `App.jsx`, `lib/app.jsx` |
| Lists of spells, items and monsters | The page "Tools" | `App.jsx` |
| Pages for homebrew and blocklist | The page "Homebrew" | `App.jsx` |
| Dice roller in the lower corner | The panel of its dice log. The rolls of the app stand in the dice roller, with who sees them and the switch "Secret". In a party, the others see dice that you type into its field. What only the site can roll, such as `4d6dl1`, stays with you. | `DiceLog.jsx`, `SiteDiceLog.jsx` |
| "Add as App" in its menu | The button to install the app | `KeepDataDialog.jsx`. The page has no own manifest. |

### Styles

Two applications share one page, so their styles must not mix. Three rules do this:

1. **Styles of the Ledger do not reach the site.** The build puts `#ledger-app` before each selector of the app.
   `scopedStyles` in `client/vite.config.js` does this. For example, `.btn` becomes `#ledger-app .btn`.
2. **Styles of the site do not reach the Ledger.** `site.css` sets `all: revert` for all elements in `#ledger-app`.
   Pictures and drawings are not included, because they would lose their size.
3. **Rules with `!important` need an own answer.** The site marks some classes, such as `.small`, with `!important` in
   the layer `vetools`. `site.css` corrects them in the same layer.

The order of the files is important: styles of the site, then `site.css`, then `ledger.css`.

A dialog can leave its place in the page, for example to lie above all other parts. It must stay inside of
`#ledger-app`, or it has no styles. `portalRoot()` in `client/src/lib/page.js` gives the correct element.

### Night mode

The user changes the night mode in the menu of the site. The script `js/styleswitch.js` sets the class `ve-night-mode`
on the element `html`. In the source, the styles of the app use `html.night`. The build changes this into
`html.ve-night-mode #ledger-app`. The app needs no code for it.

### Wide mode

The user can switch on "Wide Mode" in the preferences of the site. `js/styleswitch.js` then sets the class
`style-switch__wide` on the element `html`, and the menu gets the full width of the window. The last rules of `site.css`
give the app the same width. Paragraphs and list items keep a maximum width of 1140 pixels.

### Scrolling

A 5etools page scrolls the box `viewport-wrapper` and not the window. On a screen of at most 991 pixels, it scrolls the
window. `pageScroller()` in `client/src/lib/page.js` finds the correct element. Use this function for each change of the
scroll position. `site.css` sets `overflow: visible` on small screens, so the bars of the app stay in view.

### Address

The router (`client/src/lib/router.js`) uses the part after `#`, for example `ledger.html#/c/<id>/sheet`. The other
pages of 5etools also use this part, but each one only for itself.

## 6. The rules data

### Which files the build reads

`static/fetch-loader.js` reads the files from `data/`, at most eight at the same time. The browser asks the web server
each time if its copy is still current (`cache: "no-cache"`).

There are two builds:

| Part | Content | When |
|---|---|---|
| `bundle` | Classes, species, backgrounds, feats, spells, items | At each start |
| `monsters` | Bestiary, tables for encounters and loot | When a page needs them, for example for a companion or the initiative |

`BIG` in `fetch-loader.js` lists the files of the second part. With 5etools 2.42.1, the first part reads about 100
files.

The edition does not store the finished rules data, because the files are near and the service worker of the site can
keep them. `openBuilt()` in `site-source.js` returns null for this reason. The hosted edition is different in this
point.

### What the build does

`static/data-worker.js` calls `buildCompendium` in `server/data/compendium.js`. This is the code of the server edition.
It resolves copies between entries, checks each field, and makes one object, the *bundle*.

The worker runs beside the page, so the page can react during the build.

### Homebrew, prerelease content and blocklist

The user adds these on the pages of the site: `managebrew.html`, `manageprerelease.html` and `blocklist.html`. The
Ledger has no page for them.

1. `readSiteContent()` in `static/site-content.js` asks the scripts of the site.
   - `pGetBrew()` also gives the files that the operator of the site put into the folders `homebrew/` and `prerelease/`.
   - The function does not read the storage of the site directly, because 5etools can change its form.
2. A file with only adventures or books has nothing for a character. The app lists it, but does not use it.
3. In the worker, `checkBrews()` checks each file with the code that checks an upload in the server edition. The limit
   is 100 files with 50 MB each.
4. `blocklistPolicy()` changes the blocklist into the content settings of the data build. A blocked entry is then in no
   list.
5. If the homebrew breaks the build, or if the build takes more than 90 seconds, the build runs again without homebrew.
   The characters stay available.

`SiteContent.jsx` shows the numbers and the problems on the page "Roster".

The app reads all this once at the start. If the user changes the homebrew in another tab, they must load `ledger.html`
again.

If a site does not have one of these scripts, the app works without this content.

### Pictures and links

- `imageUrl()` makes the address of a picture from `img/` of the site. For homebrew, only pictures from
  `raw.githubusercontent.com` are possible.
- A name in a rules text, such as a spell, opens a window of the app. If the app does not have the entry, `siteLink()`
  in `shared/tags.js` makes a link to the page of the site, for example `spells.html#fireball_phb`.
- `tagEntry()` in the same file says which entry a tag names. An item without a source is from the DMG, as in 5etools. A
  skill, a sense and a mastery property have no page in 5etools, so they are only text.

## 7. The API without a server

The pages send requests such as `GET /api/characters`. No request leaves the browser:

| Request | Who answers |
|---|---|
| `/api/session` | `static/app.js`. The user is always signed in. |
| `/api/local/…` | `static/app.js`: backup, name of the player, state of the tables |
| A party of another DM | `static/tables.js`, over the direct connection |
| All other requests | `static/ledger.js`, which runs `server/api.js` |

`static/ledger.js` gives the API a store, the rules data and one user with the id `localuser`. `ROUTES_RE` lists the
paths that exist here: `/api/data`, `/api/characters`, `/api/parties`, `/api/trash`, `/api/npcs` and `/api/roll-tables`.

Because it is the same API, all checks and limits of the server edition also count here.

## 8. The characters in the browser

### The database

`static/db.js` uses the database `adventurers-ledger` in IndexedDB. Each document is one row with a key, for example
`characters/<id>`, and a revision number.

`static/store.js` runs one step at a time:

1. Read the rows that are newer than the known revision.
2. Let the API change the documents in memory.
3. Write all changes in one transaction, if the revision is still the same.
4. If another tab was faster, forget the changes and run the step again.

`static/live.js` then tells the pages, the other tabs (through a `BroadcastChannel`) and the players about the change.

### Shared storage with the site

A browser stores data for each origin, for example `https://5e.example.org`. The site and the Ledger have the same
origin. Know these effects:

- The names are different, so nothing overwrites the other. The site has its own database for homebrew and settings.
- "Clear data of this website" in the browser deletes both.
- "Save State to File" in the menu of the site also has the characters, the parties of the DM, the NPCs, the roll
  tables and the settings of the Ledger, because the Ledger keeps a copy of them in the storage of the site. The copy has the form of the backup file
  "Save all to a file".
- If the site moves to another address, the characters stay at the old one. The user must save them to a file first.
- Each script on this origin can read the characters. The operator of the site must trust all files there.

### The copy for the state file of the site

`static/state-copy.js` writes the copy with `StorageUtil` of the site, two seconds after a change. `lib/state-copy.js`
starts it. The database of the Ledger stays the main store.

"Load State from File" replaces everything in `StorageUtil`, and it removes the keys that the file does not have. The
file can come from any person. For these reasons:

- Each copy has a random mark. The browser remembers the mark of its last copy. With the same mark, there is nothing to
  ask, and the next copy replaces this one.
- With another mark, `previewRestore()` in `static/ledger.js` checks each entry as in a backup file. If entries are
  new or newer, the page "Roster" asks the user (`StateOffer.jsx`). Until the answer, the copy stays as it is.
- The app does not use a damaged entry. The page says how many there are.
- After an offer, the browser forgets its mark. Thus the offer comes back until the user answers, also after a new start.
- If another state file came before the answer, it is the next offer.
- If the copy does not fit, the app writes it without the pictures and says so.

### Ways to keep the characters

`client/src/lib/keep-data.js` does this:

- It asks the browser once to keep the data (`navigator.storage.persist()`).
- In Chrome and Edge, on a computer or on Android, it can write all data to a file in a folder of the user after each change.
- The folder also keeps the last file of each day of the week.
- The page "Roster" shows a button that saves at once: without any file, or when a change is not in a file for 7 days.
  In Safari without an app icon, it is one day (`lib/save-due.js`).

`lib/backup-file.js` puts the file together. [HOSTED.md](HOSTED.md#8-how-the-characters-stay-safe) has the parts of the file.
In this edition, the file has no homebrew, because the state file of the site has it.

## 9. Parties

The browser of the DM is the server of the party. The party is open while the DM has `ledger.html` open. The code calls
this a *table*.

### The parts

| File | Task |
|---|---|
| `static/peer.js` | Loads `lib/peerjs.js` of the site and opens a connection between two browsers |
| `static/channel.js` | Proves that both sides know the secret of the invite. Then it sends messages and counts their size. |
| `static/table-host.js` | At the DM: gives the requests of a player to the API, as a normal user |
| `static/tables.js` | At the player: joins and leaves tables, connects again and keeps what the pages show without the table |
| `static/table-line.js` | At the player: the questions over one connection, and the check of the answers |
| `static/table-sync.js` | At the player: calculates how both copies of a character come together. It asks and saves nothing. |
| `static/table-invite.js` | What a browser asks the table behind an invite before it is a player there |
| `static/invite.js` | Writes and reads the invite link with the settings of the party |
| `static/invite-sources.js` | The list of books that keeps the link short |
| `static/waiting.js` | At the player: how a party looks while its table was never open |
| `static/answers.js` | At the player: builds each answer of the DM again, field by field |
| `static/counts.js` | Adds coins and quantities that changed on both sides |

### What the site gives

5etools has `lib/peerjs.js` for its own initiative tracker. The Ledger loads this file only when somebody opens or joins
a table. If the file is missing, the app says so. The two browsers find each other through the public broker of PeerJS.

The invite link is `ledger.html#/join/<code>.<secret>?p=<settings>` on the same site. The players open the same site as the DM, so
they have the same data files. For this reason, the table does not send rules data, and `sharing` in `site-source.js` is
null.

The homebrew is different: each player has the homebrew of their own browser. If the DM uses a homebrew file, each
player must load it on the site too. The best way for a group is the folder `homebrew/` of the site.

### The QR code

"QR code" shows the invite link as a picture. `shared/qr.js` makes the code in the browser, so the link goes to no other service. "Copy image" needs HTTPS and a browser with `ClipboardItem`. Without it, the player copies the picture with the menu of the browser, or saves it.

### Before the table opens

The part `?p=` of the link has a copy of the settings: the name of the party, the name of the DM, the rules version, the
variants, the allowed books and the names of the homebrew that the party allows. `static/invite.js` packs them into a
short text. A link without this part still works, but only while the table is open.

- A link is untrusted text. `settingsOf` checks each field with the same functions as an answer of a table.
- Each book is one bit, at its place in `static/invite-sources.js`. **Add new books only at the end of this list.** Do not
  remove or move an entry, or old links name wrong books. A book that is not in the list goes into the link with its name.
- If nobody answers at the address, `tables.js` binds the character to the party and marks it as waiting. The character
  joins at the first connection.
- While a character waits, it can take each level. When it joins, the level counts as opened by the DM.
- If the settings changed in the meantime, the settings of the table count from the join on.
- A newer link of the same party replaces the older one, also for the characters that wait.
- The DM does not see a character that waits. Both apps must be open at the same time once.

The page of the invite names the homebrew that the player does not have. "Load the homebrew" asks the site for the address
of each file and adds the file to the homebrew of the site. This works for the homebrew repository that is set on the
site. The page names what this repository does not have.

### The way of one change

```mermaid
sequenceDiagram
    participant P as Page of the player
    participant T as tables.js (player)
    participant H as table-host.js (DM)
    participant A as API (DM)
    participant G as Page of the DM
    P->>T: New hit points
    T->>T: Save in the own database
    T->>H: Changed fields
    H->>A: PATCH, as the user of the player
    A->>G: Live event
    A->>H: Live event for the other players
```

The document in the browser of the player stays the original. The table can change only the play state, the inventory
and the coins. The private journal never goes to the table. Without a connection, the player continues, and the next
connection brings both copies together.

**If you add a field to an answer of the party API, add it to `answers.js` too.** Without this entry, the players do not
get the field.

## 10. The service worker of the site

5etools can keep its files for use without a connection. `npm run build:sw` of 5etools makes a list of all files with
their hashes and writes it into `sw.js`.

- `ledger.html`, `js/ledger` and `css/ledger` match the patterns of this list. If the operator builds the service worker
  after the installation, the Ledger also works without a connection.
- After each update of the Ledger, the operator must build the service worker again. Until then, the browsers can get
  the old files from the cache.
- The build of an own image ([static/README.md](static/README.md)) does not run `build:sw`, because the image of a site does not have what it needs. It adds the files of the Ledger to the list in `sw.js`, and it writes the new hash of `js/navigation.js` there. Without the new hash, a browser keeps the old menu.
- A file in the list can have at most 5 MB. `ledger.js` has about 1.7 MB.
- A site without a service worker works too, but only with a connection.

## 11. The parts and their tests

| Part | Test |
|---|---|
| Start, frame, styles, night mode, homebrew, backup, two tabs | `test/static/static.spec.js` |
| Party with two browsers | `test/static/table.spec.js` |
| Invite link while the table is closed, for both rules versions | `test/static/closed-table.spec.js` |
| Two evenings with the DM and three players, for the 2014 and the 2024 rules: a fight, a rest, loot, a lost connection, another browser of the DM | `test/static/evening.spec.js` |
| Update of the site between two evenings | `test/static/update.spec.js`, which needs a build of an older version |
| All pages and dialogs on a phone, in the frame of the site | `test/static/phone.spec.js` |
| API and store in the browser | `test/unit/static-edition.test.js` |
| Copy for the state file of the site | `test/unit/state-copy.test.js`, `test/static/static.spec.js` |
| Pages and addresses of the links | `test/unit/tags.test.js`, and `test/realdata/tags.test.js` with real data |
| Direct connection, proofs, limits | `test/unit/static-table.test.js`, `test/unit/static-table-trust.test.js` |

`test/static/site-server.mjs` is a small 5etools site for the tests. It has invented data and invented scripts with the
same names as in 5etools. It also has styles that would damage the app if they reached it.

The tests do not see a change in the real 5etools. After each new version of 5etools, look at the points of part 2 in a
real site. [DEVELOPING.md](DEVELOPING.md) shows how.

## 12. Known limits

| Limit | Issue |
|---|---|
| The entry in the menu is a change by hand, and an update of 5etools removes it | [#12](https://github.com/binarydesu/adventurers-ledger/issues/12) |
