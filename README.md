# Adventurer's Ledger

A self-hosted character builder, character sheet and party tracker for Dungeons & Dragons 5th edition.
It supports the 2014 rules and the 2024 rules. It reads all game data from a 5etools copy that you
choose. The app itself contains no game content.

One server holds the characters of a whole group. Players build and play their characters in the browser.
The Dungeon Master sees the party live and runs initiative. The app installs like a desktop or phone app
(PWA) and looks like the 5etools site.

## Features

**Characters**

- Four ways to start: guided steps, quick build, random character, or import of an exported character.
- Guided builder: class, background, species, ability scores, equipment, spells and options, details, review.
  After you pick a class, species or background, the list folds away and its decisions show right below.
  Open decisions have an orange mark. The bottom bar jumps to them, and "Next" shows them before it goes on.
  Each decision says what it is for, with a short text for each option. A live preview shows the result.
- "Compare" shows species, variants, classes, subclasses, feats and other options side by side, and hides what is the same.
- A dice button on every decision picks a random valid option. One click fills all open decisions.
- Foundry VTT: "Export for Foundry" on the roster card and on the sheet saves the character as an actor file for
  the `dnd5e` game system. "Import JSON" also reads such an actor file and matches class, species, background,
  feats, spells and items by name. It lists what it cannot match. See [docs/FOUNDRY.md](docs/FOUNDRY.md).
- Spells, feats, invocations and items use lists like the 5etools list pages: search with a result count,
  a filter window, sortable columns and the full text beside the list. In the filter window, one click
  includes a value, a second click excludes it, and a third click resets it. Each group has All, Clear and
  None, a mode for included and for excluded values (OR, AND, XOR) and a Hide button. A switch combines the
  groups with AND or OR. A row of pills under the search box shows the active filters.
- Ability scores: standard array, point buy, manual, or dice with your own formula (for example `4d6kh3`,
  `3d6` or `2d6+6`).
- Custom background: the 2024 rules from the Dungeon Master's Guide, or the 2014 rules from the
  Player's Handbook. In the 2024 rules, species from older books give no ability score increases.
- Level up from 1 to 20, with multiclassing, subclasses, feats, ability score increases, invocations,
  metamagic, maneuvers and weapon mastery. A plan holds the choices for later levels until you reach them.
- Feature choices such as Divine Order or Hunter's Prey are decisions in the builder. Optional class
  features (for example from Tasha's Cauldron of Everything) can be switched on per character. The builder
  says where they come from and which standard feature they replace (Favored Foe replaces Favored Enemy).
- Classes that reskin another class (for example in the World of Warcraft book) work like their base class.
- Starting equipment with item groups: pick your druidic focus, arcane focus or holy symbol.
- Character sheet with a play mode: hit points, temporary hit points, conditions, spell slots, resources,
  short and long rests, death saves and dice rolls. Click an ability, save, skill or initiative box to roll.
  On touch screens, a switch sets advantage or disadvantage.
- Companions (familiar, animal companion, summoned creature, mount) from the bestiary, with their own hit points
  and compact stat cards. Wild Shape with beast forms that follow the limits table of your class data, a separate
  hit point pool for the form, and a Revert button.
- Character picture: click the picture on the sheet to change it. The browser makes the image small and
  removes its metadata before the upload. A character without a picture gets its own crest,
  made of a shield, colors, a figure and ornaments. The first class sets the choice of figures. The same
  window rolls new crests and changes each part.
- Loot drops: the game master prepares coins, items and bags before the session, and drops them into the
  party treasury after the fight. Players open the bags and claim what is inside.
- Encounter planner: the game master puts monsters against the group and sees how hard the fight is. The app
  suggests monsters and loot from your data, and sends the fight to the initiative tracker.
- Levels: the game master lets the players level up freely, releases each level, or gives experience points. The
  level-up button lights up when a level is open.
- An equipment shop for the game master in the builder: buy items with the coins of the
  character, at the prices of your data. Players do not see the shop.
- Printable character sheet and a PDF download of the sheet (the browser builds the file).
- "Official sheet" fills the official D&D character sheet (2024, English, two pages). The app does not include
  that sheet. Each player chooses their own copy of the fillable PDF. It stays in the browser.
- Name generator and backstory generator. The tables come from your data (for example
  "This Is Your Life" from Xanathar's Guide to Everything, if your copy contains it).

**Groups**

- Parties with a Dungeon Master and players. Each party uses the 2014 or the 2024 rules.
- The Dungeon Master selects the allowed sources of a party (allow list or block list).
- Live party dashboard: hit points, conditions and rolls of all characters.
- Character journal with dated entries (only the owner can read it) and party notes: the Dungeon Master writes session recaps and handouts and shows them to the players.
- Shared dice log. The Dungeon Master can roll in secret.
- Party treasury with coins and loot. Players claim items and coins for their characters, and the Dungeon Master can split the coins evenly.
- Initiative tracker for dice on the table and for dice in the app. Type each value, or roll it with one click.
  It takes players without a character in the app, monsters from the bestiary and own entries. It goes on
  without a connection and sends the changes later.

**Server**

- Server-wide content list (like the 5etools block list): the admin blocks or allows whole sources and
  single entries. Blocked content does not go to the browsers. Party settings can only narrow this list.
  You can import a blocklist export of 5etools there. The source list of a party imports the whole sources of the file.
- Homebrew import in the 5etools format, from a file or a URL. You can switch a file off and on again
  without deleting it. A data check names what the app cannot read or apply in a file.
- Backup and restore in the admin page: one file with accounts, characters, parties and homebrew, without
  secrets. A restore shows a preview first and saves the current data before it writes.
- Homebrew browser, like the one on 5etools: search and filter the public 5etools homebrew repository,
  read the details, and load a file (and the files it needs) with one click.
- Accounts with roles: admin, Dungeon Master (per party) and player.
- English interface. You can add other languages (see [docs/TRANSLATING.md](docs/TRANSLATING.md)).
- Works on phones and tablets: the step navigation stays at the bottom of the window, and controls
  are large enough for touch (WCAG 2.2 target size).
- Security is a main design goal. See [SECURITY.md](SECURITY.md).

## Installation

Pick one of these ways:

| Way | Good for | You need |
|---|---|---|
| [Portable package](#portable-package-windows-macos-linux) | One computer of the group, for example the Dungeon Master's laptop | Nothing. The start script gets Node.js if necessary. |
| [Docker](#docker) | A NAS, a home server or a rented server | Docker with Compose |
| [From source](#from-source) | Development | Node.js 22 or newer |

After the first start, do these steps in the browser:

1. Create the admin account.
2. Open **Admin > Data source** and enter your 5etools source (see [Data source](#data-source)).
3. Create accounts for your players under **Admin**, or open the registration.

### Portable package (Windows, macOS, Linux)

1. Download `adventurers-ledger-<version>-portable.zip` from the releases page.
2. Extract the zip file into a folder where you have write access, for example your documents.
3. Start the app:
   - Windows: double-click `start.cmd`.
   - macOS and Linux: run `./start.sh` in a terminal.
4. Wait until the browser opens. The first start can take a minute.

The start script uses an installed Node.js 22 or newer. If there is none, it downloads the official portable
Node.js from nodejs.org into the `runtime` folder and checks its SHA-256 checksum. The script installs nothing
system-wide. To remove the app, delete the folder.

All accounts and characters are in the `storage` folder. Keep this folder when you update.

To let other devices in your network connect, use `start-lan.cmd` (Windows) or `./start.sh --lan`.
The script shows the address for the other devices. Read [Network use](#network-use) first.

Windows can show a warning for files from the internet. Confirm with **Run** or **More info > Run anyway**.
To prevent the warning, right-click the zip file before you extract it, select **Properties** and then **Unblock**.

### Docker

1. Get the files of this repository, for example with `git clone`.
2. Start the container:

   ```sh
   docker compose up -d
   ```

3. Open `http://<address-of-the-server>:8080`.

The image runs as an unprivileged user with a read-only file system. The data is in the volume `ledger-data`.
The file [docker-compose.yml](docker-compose.yml) shows the options for HTTPS, a fixed data source and
a local 5etools folder.

To build without Compose:

```sh
docker build -t adventurers-ledger .
docker run -d --name ledger -p 8080:8080 -v ledger-data:/data adventurers-ledger
```

If you create the admin account from a different computer than the server, the app asks for a setup token.
Get it from the log:

```sh
docker compose logs ledger | grep "setup token"
```

### From source

```sh
npm ci
npm run build
npm start
```

The server listens on port 8080. `npm run dev` starts a development server with hot reload on port 5173.

## Data source

The app needs the `data` folder of 5etools (and optionally the `img` folder). You can connect it in four ways:

| Source | Admin page | Environment variable |
|---|---|---|
| The 5etools mirror on GitHub | **Use GitHub** button | `FIVETOOLS_URL=https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/` and `FIVETOOLS_IMG_URL=https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/` |
| A local folder | Folder | `FIVETOOLS_DIR=/path/to/5etools` |
| A web address | URL | `FIVETOOLS_URL=https://5etools.example.org/` |
| A web address with a password (HTTP Basic Auth) | URL, user name and password | `FIVETOOLS_URL`, `FIVETOOLS_USER`, `FIVETOOLS_PASS_FILE` |

**GitHub.** The repositories of [5etools-mirror-3](https://github.com/5etools-mirror-3) contain the data
(`5etools-src`) and the images (`5etools-img`). The app reads the raw files directly. The first load gets about
215 files. After that, the daily check gets "not modified" answers, so nothing is downloaded again until the
data changes.

Use the folder or the address that contains `data/`, not the `data` folder itself.
When you set an environment variable, the admin page shows the source but cannot change it.

**Password protection.** Many people protect a self-hosted 5etools copy with Basic Auth.
Enter the user name and the password in the admin page. The page never shows the password again.
For Docker, prefer a secret file: `FIVETOOLS_PASS_FILE=/run/secrets/fivetools_pass`.
You can also write the credentials into the URL (`https://user:password@host/`). The app then moves them out of the URL.
For other schemes, put extra request headers into a JSON file and set `FIVETOOLS_HEADERS_FILE`.

**Own certificates.** If your 5etools server uses a certificate from your own certificate authority,
set `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`.

**Caching and load on the source.** A complete load reads about 215 files (about 25 MB without compression).
The server keeps a copy on disk. Once a day (`DATA_REFRESH_HOURS`) it asks the source for changes with
conditional requests. Files without changes are not downloaded again. It sends at most four requests at the
same time and waits when the source answers "too many requests". If the source is not available, the app works
with the cached copy. **Admin > Refresh data** loads changes immediately.

**Images.** The server loads images from the source only when someone opens them. It keeps them in its cache
(maximum `IMG_CACHE_MAX_MB`, default 1024 MB). Players never connect to the data source directly.
Pictures of homebrew come from the addresses in the homebrew file, if `HOMEBREW_HOSTS` allows them.

Public 5etools sites usually refuse requests from programs (HTTP 403). The app does not get around that.
Use the GitHub mirror, your own self-hosted 5etools site, or a local folder (a download or clone of
https://github.com/5etools-mirror-3/5etools-src).

## Network use

On a single computer, the app listens only on that computer (portable package). The Docker example and
`--lan` listen on all network interfaces, so other devices can connect.

Without HTTPS, passwords and session cookies travel through the network unencrypted. In a home network with
devices that you trust, many groups accept this. In all other cases, use HTTPS.

## HTTPS

Choose one of these options:

1. **Reverse proxy.** Put Caddy, nginx or Traefik in front of the app. [deploy/Caddyfile.example](deploy/Caddyfile.example)
   shows a complete Caddy setup. Set `PUBLIC_URL=https://your.domain` and `TRUST_PROXY=true`.
2. **Tailscale.** Install Tailscale on the server and on the devices of the group. Then run
   `tailscale serve --bg 8080` on the server. The group uses the `https://...ts.net` address. No port is open to the internet.
3. **Own certificate.** Set `TLS_CERT_FILE` and `TLS_KEY_FILE`. For a home network, `mkcert` creates a certificate
   that your devices trust.

With HTTPS the session cookie gets the `Secure` flag automatically. `HSTS=true` adds Strict-Transport-Security.

## Accounts

- The first account is the admin account.
- Registration is closed by default. The admin creates accounts with a one-time password. The user sets a new
  password at the first sign-in.
- `REGISTRATION=code` allows sign-up with a code. `REGISTRATION=open` allows sign-up for everyone who can reach the server.
- Each party has its own Dungeon Master. Any user can create a party and invite players with the invite code.
- By default only admins can upload homebrew. **Admin > Registration** can allow it for all users.

## Configuration

All settings are optional.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | Port of the web server |
| `HOST` | `0.0.0.0` | Network interface. `127.0.0.1` allows connections from this computer only. |
| `STORAGE_DIR` | `./storage` | Accounts, characters, parties, settings and caches. Docker: `/data` |
| `PUBLIC_URL` | | Public address, for example `https://ledger.example.org` |
| `TRUST_PROXY` | `false` | `true` behind exactly one reverse proxy |
| `COOKIE_SECURE` | `auto` | `auto` sets the Secure flag on HTTPS connections. `true` or `false` forces it. |
| `HSTS` | `false` | Send Strict-Transport-Security on HTTPS |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | | Serve HTTPS directly with this certificate |
| `REGISTRATION` | `closed` | `closed`, `code` or `open` |
| `REGISTRATION_CODE` | | Code for `REGISTRATION=code` (at least 8 characters) |
| `SESSION_IDLE_HOURS` | `168` | Sign-out after this many hours without activity |
| `SESSION_MAX_DAYS` | `30` | Maximum age of a session |
| `FIVETOOLS_DIR` | | Local 5etools folder |
| `FIVETOOLS_URL` | | Address of a 5etools site |
| `FIVETOOLS_USER`, `FIVETOOLS_PASS` | | Basic Auth for `FIVETOOLS_URL` |
| `FIVETOOLS_PASS_FILE` | | File that contains the password (Docker secret) |
| `FIVETOOLS_HEADERS_FILE` | | JSON file with extra request headers |
| `FIVETOOLS_IMG_URL` | `<FIVETOOLS_URL>/img/` | Other address for images |
| `FIVETOOLS_PUBLIC_URL` | | 5etools address for links that open in the browser. Without it, an admin can set the address in the app, or the app takes the web address of the data source |
| `DATA_REFRESH_HOURS` | `24` | How often the server checks the source for changes |
| `IMG_CACHE_MAX_MB` | `1024` | Size of the image cache |
| `MAX_HOMEBREW_MB` | `8` | Maximum size of one homebrew file |
| `HOMEBREW_HOSTS` | `https://raw.githubusercontent.com` | Addresses from which the browser may load homebrew, and the server the pictures of homebrew (comma-separated) |
| `BUILD_MEMORY_MB` | `512` | Memory limit of the data build process |
| `BUILD_PROCESS_TIMEOUT_SEC` | `120` | Time limit for processing the data |
| `BUILD_LOAD_TIMEOUT_MIN` | `15` | Time limit for loading the data |
| `LOG_REQUESTS` | `true` | Write one log line per request |

The portable package reads the same settings from the file `ledger.env` next to the start script
(see `ledger.env.example`).

## Backups

All data is in the storage folder (Docker: the volume `ledger-data`, mounted at `/data`).
The `cache` subfolder is not necessary in a backup.

Portable package or installation from source:

```sh
node scripts/backup.mjs --storage ./storage --out ../ledger-backups --keep 14
```

Docker:

```sh
docker compose exec ledger node scripts/backup.mjs --storage /data --out /tmp/backup
docker compose cp ledger:/tmp/backup ./ledger-backups
```

To restore a backup, stop the server. Then replace the contents of the storage folder with the backup and start
the server again. A backup contains password hashes and the data source password. Keep it private.

The admin page has a second way: "Backup and restore". It downloads one file. The file has no sessions, no data
source settings, no registration code and no invite codes. Password hashes are in it only if you switch them on.
You can restore the file on the same server or on a new one. See [SECURITY.md](SECURITY.md) for the details.

## Updates

- Docker: get the new files (`git pull`), then run `docker compose up -d --build`.
- Portable package: extract the new version into a new folder. Copy the `storage` folder and `ledger.env` from the old folder.

## Two editions

One repository builds both editions from the same code. A feature of the rules, the sheet or the party page comes to both.

![Both editions share the pages, the rules engine, the API and the data build. They differ in the backend, the storage, the parties and the source of the data.](docs/overview.svg)

| | Server edition | Static edition (prototype) |
|---|---|---|
| What it is | An own server with accounts | A page of a 5etools site, without a Ledger server |
| Build | `npm run build` | `npm run build:static` |
| Characters | On the server | In the browser of each person |
| Parties | Over the server | Over a direct connection between the browsers |
| Homebrew and blocklist | Upload and content list of the server | The ones that you set on the 5etools site |
| Package | `node scripts/package-portable.mjs` | `node scripts/package-site.mjs` |

## Static edition

The static edition has the header, the menu and the night mode of the 5etools site, and it reads the data files of that site. It has no accounts and no page "Tools". It does not work from a `file://` address.

**Install**

1. Run `npm run build:static && node scripts/package-site.mjs`.
2. Unpack the zip from `release/` in the folder of the 5etools site. It adds `ledger.html`, `js/ledger` and `css/ledger`, and it replaces no file of the site.
3. Add the page to the menu in `js/navigation.js` of that site, below "Stat Generator":
   `this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "ledger.html", aText: "Adventurer's Ledger"});`
4. If the site uses its service worker, build it again (`npm run build:sw` of 5etools). The page then also works without a connection.

**Characters**

The characters are only in the browser. The page "Roster" saves all of them to a file. "Load from a file" reads this file, the file of one character and an actor file of Foundry VTT. Parties are not in the file.

**Parties**

1. The game master creates a party and checks the allowed books. A new party allows only the core books.
2. The game master selects "Open the table" and sends the invite link to the players.
3. Each player opens the link, selects a character and joins. If the party does not allow a part of the character, the app names it.

The party is in the browser of the game master, so the table is open only while the Ledger is open there. Without the table, a player plays on with the character. The app brings both copies together later. Coins and quantities that changed on both sides add up. For any other value, the newer change counts, and the sheet names a value of the player that got lost.

"New link" makes a new invite link, and the old one stops working. If somebody else uses the address of the table, "New address" moves the table. Every player then opens the new link once.

The browsers find each other through the public broker of PeerJS and then talk directly. They learn the internet address of each other. Some networks do not allow such connections. See [SECURITY.md](SECURITY.md).

## Development

```sh
npm ci
npm run dev                  # API on :8080, client with hot reload on :5173
npm test                     # unit and server tests with synthetic data
npx playwright install chromium
npm run test:e2e             # browser tests
npm run build:static && npm run test:static   # the static edition
FIVETOOLS_DIR=/path/to/5etools npm run test:realdata   # checks against your own 5etools copy
npm run test:sheet                                     # loads the official character sheet and fills it
```

The tests use synthetic data. The repository never contains 5etools data.

| Folder | Content |
|---|---|
| `shared/engine` | Rules engine without framework: data index, character evaluation, randomizer, generators |
| `shared` | Character format, validation, dice |
| `server` | HTTP server, accounts, storage, live updates, data loader and build |
| `client` | React web app |
| `test` | Unit, server, browser and real-data tests |
| `portable`, `scripts` | Start scripts, packaging, backup |

[CONTRIBUTING.md](CONTRIBUTING.md) helps you with the first change. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the design.

## License

MIT, see [LICENSE](LICENSE). [NOTICE.md](NOTICE.md) lists third-party code.

Adventurer's Ledger is unofficial fan software. It is not affiliated with Wizards of the Coast or the 5etools project.
