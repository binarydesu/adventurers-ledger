# The three editions

One repository builds all editions from the same code. Most new features of the rules, the sheet and the party page
come to all of them. The first part of this page helps you to choose an edition. The other parts are for a person who reads or
changes the code: they show what the editions share, and what each one does in its own way.

## Which edition to take

The first edition in this list is the most important one. The other two are extras, and they get what comes with the same
code ([ADR 0006](adr/0006-other-editions-are-extras.md)).

- Take the **static edition** if you have a 5etools site and do not want to run a Ledger server.
- Take the **hosted edition** if you want to start at once, or if you want one page for everybody.
- Take the **server edition** if your group wants accounts and one place for all characters.

| | Static edition (prototype) | Hosted edition (prototype) | Server edition |
|---|---|---|---|
| What it is | A page of a 5etools site, without a Ledger server | A page of its own on any web server, for example GitHub Pages | An own server with accounts |
| Characters | In the browser of each person | In the browser of each person | On the server |
| Parties | Over a direct connection between the browsers | Over a direct connection between the browsers | Over the server |
| Homebrew and blocklist | The ones that you set on the 5etools site | Each person adds homebrew files. There is no blocklist. | Upload and content list of the server |
| Install and use | [static/README.md](static/README.md) | [hosted/README.md](hosted/README.md) | [server/README.md](server/README.md) |
| Security | [static/SECURITY.md](static/SECURITY.md) | [hosted/SECURITY.md](hosted/SECURITY.md) | [server/SECURITY.md](server/SECURITY.md) |
| Build | `npm run build:static` | `npm run build:hosted` | `npm run build` |
| Package | `node scripts/package-site.mjs` | The folder `client/dist-hosted` | `node scripts/package-portable.mjs` |

![All editions share the pages, the rules engine, the API and the data build. The server edition has a server with files. The other two run in the browser and connect the browsers of a party directly.](overview.svg)

[STATIC.md](STATIC.md) and [HOSTED.md](HOSTED.md) have the details of the two editions without a server.

## What they share

```mermaid
flowchart LR
    data["5etools data"] --> build["Data build<br/>server/data"]
    build --> bundle["Bundle"]
    bundle --> engine["Rules engine<br/>shared/engine"]
    engine --> pages["Pages<br/>client/src"]
    pages --> api["API<br/>server/api.js"]
    api --> docs["Characters and parties"]
```

All three editions have these five parts and use the same source files for them. An edition decides only where a part
runs:

| Part | Server edition | Static edition | Hosted edition |
|---|---|---|---|
| Data build | Own process on the server | Worker in the browser | Worker in the browser |
| Rules engine | Browser | Browser | Browser |
| API | Server | Browser | Browser |
| Characters | JSON files on the server | IndexedDB of the browser | IndexedDB of the browser |
| Party | Server | Browser of the DM | Browser of the DM |
| Live events | Server-sent events | Direct connection (WebRTC) | Direct connection (WebRTC) |
| Pictures | The server gets and stores them | From the 5etools site | From the data source |
| Source of the data | Folder or address, set by the admin | The 5etools site around the page | Address or ZIP file, set by each user |
| Homebrew | Upload by users | From the 5etools site | Files in the browser of each user |
| Accounts | Yes | No, one user for each browser | No, one user for each browser |

The server itself does not run the rules engine. The browser computes the sheet and sends a short summary for the party
page.

## How the build separates them

`client/vite.config.js` replaces names in the code:

| Name | Server edition | Static edition | Hosted edition |
|---|---|---|---|
| `@backend` | `client/src/backend/server.js` | `client/src/backend/static.js` | `client/src/backend/static.js` |
| `@edition` | `client/src/edition/own.jsx` | `client/src/edition/site.jsx` | `client/src/edition/own.jsx` |
| `@source` | Not used | `static/site-source.js` | `static/hosted-source.js` |
| Page | `client/index.html` | `client/ledger.html` | `client/hosted.html` |
| Result | `client/dist` | `client/dist-static` | `client/dist-hosted` |

`static/` stands for `client/src/backend/static/`. The two files behind one name have the same exports.

The pages use three switches from `client/src/lib/edition.js`:

| Switch | Meaning | True in |
|---|---|---|
| `STATIC` | No Ledger server | Static, hosted |
| `IN_SITE` | A page of a 5etools site | Static |
| `HOSTED` | A page of its own | Hosted |

## Server edition

One Node.js process does all the work, without packages from npm.

### Start of the server

1. `server/index.js` freezes `Object.prototype` and reads the settings (`server/config.js`).
2. `server/store.js` loads all documents into memory.
3. Without an account, the server writes a setup token to its output.
4. `server/datasvc.js` starts the data build.
5. The server answers requests. Until the rules data is ready, the pages show that the data loads.

### Rules data

- `server/data/build-process.js` runs the build in a process with a limit of memory and time. A bad file thus cannot
  stop the server.
- `server/data/loader.js` reads the folder or the address. For an address, it stores the files and asks once a day for
  changes.
- If a new homebrew file breaks the build, the server puts this file into quarantine and builds without it.
- If the new data has much fewer entries than before, the server keeps the old data.

### A request

1. The page calls `get` or `post`. `client/src/backend/server.js` sends the request with `fetch`.
2. `server/index.js` limits the rate, checks the origin and finds the session.
3. The route in the file of its subject, such as `server/characters.js`, checks the access and the input.
4. `server/store.js` writes a new file and then renames it. The answer goes out after that.
5. `server/live.js` sends an event to all open pages of the party.

### Files on the disk

Everything is in `STORAGE_DIR`. Each document is one JSON file. The folder `cache` has the 5etools files and the
pictures, and you can delete it.

### Special parts

- Accounts, roles and sessions: `server/auth.js`
- Pages "Admin", "Users" and "Homebrew"
- Backup of all users: `server/backup.js`
- Pictures through the server (`server/images.js`), so a player needs no access to the data source
- Outgoing requests only through `safeFetch` in `server/data/net-guard.js`

## Static edition

The edition is one page, `ledger.html`, in a 5etools site. The web server of the site only delivers files.

### Start in the site

1. The browser loads `ledger.html` with the scripts and styles of the site: header, menu and night mode.
2. The app starts inside of the element `#ledger-app`.
3. `static/site-source.js` says that the data is in the folder `data/` of the site.
4. `static/site-content.js` asks the scripts of the site for the homebrew and the blocklist of the user.
5. A worker builds the rules data from these files. The monsters come in a second build when a page needs them.

The edition does not store the finished rules data. The service worker of the site keeps the files.

### Work with the styles of the site

- The build puts `#ledger-app` before each selector of the app, so its styles do not change the site (see [ADR
  0002](adr/0002-container-of-the-static-edition.md)).
- `client/public-static/css/ledger/site.css` takes the styles of the site back inside of `#ledger-app`.
- A dialog that leaves its place in the page goes to `portalRoot()`.

### Files in the site

All files are in `js/ledger` and `css/ledger`. The service worker of 5etools keeps these folders. The names have no
hash, so an update replaces the old files, and the page generator of 5etools can name them. `scripts/package-site.mjs`
stops if a file could replace a file of the site.

### API and store

The browser runs `server/api.js` and stores the documents in IndexedDB. A table does not send rules data to the players.
They open the same 5etools site, so they have the data.

[STATIC.md](STATIC.md) explains each part, and all points where the page touches the 5etools site.

## Hosted edition

The edition is a page of its own on any web server. It uses the browser parts of the static edition and adds four
things:

- A page to choose the data source and to add homebrew
- The finished rules data in IndexedDB, for a fast start
- An own service worker, for a start without a connection
- At a table, the DM can give the data source and the homebrew to a new player

[HOSTED.md](HOSTED.md) explains each part.

## What a change must do in all editions

| Change | Server edition | Static and hosted edition |
|---|---|---|
| New rule in `shared/engine` | Nothing more | Nothing more |
| New page or text | Nothing more | Nothing more. Hide it with a switch if it needs a server. |
| New route in a file that `server/api.js` registers | Nothing more | The path must match `ROUTES_RE` in `static/ledger.js` |
| New field in an answer about a party | Nothing more | An entry in `static/answers.js`, or the players do not get it |
| New kind of event | An entry in `EVENTS` in `client/src/backend/server.js` | An entry in `static/answers.js` |
| New function of Node.js in `server/api.js` or its imports | Nothing more | An entry in `static/node-shims.js` |
| New document of a DM | An entry in `shared/dm-docs.js` | The same entry |
