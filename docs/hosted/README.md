# Adventurer's Ledger: hosted edition

A character builder, character sheet and party tracker for Dungeons & Dragons 5th edition, as a web page of its own.
It supports the 2014 rules and the 2024 rules. It needs no Ledger server and has no accounts. This edition is a prototype.

The page contains no content of the rulebooks. Each person chooses the source of the rules data in the app.

## Demo

The public page of this project has a demo. To look at the app without your own data, select "Try the demo" on the first
page. The demo has two characters, a party with a fight, and the free rules (SRD) of 2014 and 2024. "Sources" at the top
names the license of these rules. The free rules have only one subclass for each class, and only a part of the spells, the
items and the monsters. They have no table for the difficulty of a fight with the 2014 rules.

You can save a character of the demo to a file and load it in the app with your own data. The demo itself keeps nothing that you change, and it starts again after a reload. It does not touch your own characters. Nobody
else can join its party. The button "End the demo" at the top brings you back. The demo needs a connection.

## First start

Open the page and choose the rules data. You do this once in each browser.

| Source | What you need | What to know |
|---|---|---|
| Address | A 5etools copy on a web server, with the folder `data/` | The app reads the files from there at the first start, and again when they have changed. |
| ZIP file | A ZIP file of a 5etools copy, or of its folder `data` | The app keeps only the rules data, in your browser. You do not need the ZIP file again. |

**Address.** The host of the 5etools copy must allow requests from other pages (CORS). To allow them, let the web server send this header for `data/`:

`Access-Control-Allow-Origin: *`

If the page has an `https://` address, the 5etools copy needs one too. The browser blocks other addresses, except on the same computer. For a copy in your home network, some browsers ask for a permission first.

**Address with a login.** The app supports Basic Auth. Enter the user name and the password in their fields, or in the address as `https://user:password@host/`. The app keeps them in this browser, so use a login that is only for the 5etools copy. Use an `https://` address, because others in the network can read the password without it.

Before each file, the browser asks the host for permission with an `OPTIONS` request, and this request has no login. So the host must answer it without a login, and it must allow the header `Authorization`. The answer 401 needs the CORS header too, or the app cannot say that the password is wrong. An example for nginx:

```nginx
location / {
    add_header Access-Control-Allow-Origin "*" always;
    add_header Access-Control-Allow-Headers "Authorization" always;
    add_header Access-Control-Max-Age 86400 always;
    if ($request_method = OPTIONS) { return 204; }
    auth_basic "5etools";
    auth_basic_user_file /etc/nginx/5etools.htpasswd;
}
```

The pictures use the same login when they are on the same host. For homebrew on this host, the app uses it too.

**New data.** The app stores the finished rules data in the browser and uses it at the next start. Once a day, it asks the address in the background whether the files have changed. So new data can come one day later. If so, a message shows the button "Load again". The page that is open keeps its data until then. When the address does not answer or has too many requests, the app goes on with the stored data and tries again after one hour at the earliest. A host that says only the size of a file can hide a small change. To read all files at once, select "Use this data" on the page "Game data".

**GitHub.** The link of a public GitHub repository works as the address too, for example `https://github.com/<user>/<repository>`. The app then reads the files from `raw.githubusercontent.com`. A link without a branch means the default branch. If the pictures are in a second repository, enter its link in the field "Address of the pictures".

**ZIP file.** The app reads only the parts of the file that it needs, so a large file is no problem for a phone. The browser needs `DecompressionStream`: Chrome 103, Safari 16.4 or Firefox 113, or a newer version. To get newer data later, pick a new ZIP file on the page "Game data".

**Browsers.** The oldest tested versions are Chromium 161 (Chrome and Edge), Firefox 162 and WebKit 27.2 (Safari, and all browsers of an iPhone). Older versions can work too.

**Pictures.** They come from the folder `img/` of the address, or from the address in the field "Address of the pictures". Without one, data from a ZIP file has no pictures.

You are responsible for the data that you connect.

## Characters

The characters and the parties of the DM are only in your browser. If you clear its data, they are gone. Safari can also delete them when you do not open the page for 7 days.

- "Save all to a file" is on the pages "Roster" and "Game data". It saves all characters, the parties that you run as the DM, your NPCs, your roll tables, your homebrew, your settings and the address of the rules data. The rules data itself is not in the file, and a login of the address is not in it either. The page "Roster" has a button that saves at once when there is no file yet, or when a change is not in a file for 7 days. In Safari without an app icon, it comes after one day, because Safari can delete the data after 7 days. Do not give the file to your players: it has your secrets as the DM.
- "Load from a file" reads this file. In a new browser, it is on the first page. The page then shows the address of the rules data from the file, and you decide whether the app uses it. If your rules data is from a ZIP file, choose the ZIP file again. On the page "Roster", it also reads the file of one character and an actor file of Foundry VTT.
- "How to keep them safe" shows the ways to make a loss less likely:
  - The app asks the browser to keep the data, also when the storage of the device is nearly full. The window shows the answer. Chrome and Safari decide on their own, and Firefox asks you.
  - You can install the app. In Chrome and Edge, the window has a button for this, and the app has the same characters as the browser. On an iPhone or iPad, add the page to the home screen. On a Mac, Safari can add it to the Dock. The 7 days of Safari do not count for such an app. It has its own storage, so take your characters with you in a file, and then use only the app. An invite link still opens in the browser. Copy it and paste it in the app on the page "Parties".
  - Chrome and Edge can save your changes automatically to a file in a folder that you choose. If a cloud program copies this folder, you have your characters also when the device breaks. The app writes at most one file a minute, and one more when you leave the page. Each browser has a file of its own in the folder. Beside it, the folder keeps the last file of each day of the week, for example `...-friday.json`. To get an older state of a character back, delete the character and load the older file. The homebrew is in a file of its own, `...-homebrew.json`. In a new browser, load both files. After a new start, the browser can ask for your permission again. Until you give it, the app does not save to the folder, and the page "Roster" says so.

No browser gives a guarantee. Only a file on another device is safe when you clear the data of the browser or lose the device.

To move to another browser, save the file, open the page there and load the file. If you run a party as the DM, see [Bring back a party from a file](#bring-back-a-party-from-a-file).

## Without a connection

After one visit with a connection, the page starts without one. You can open, play and change your characters.

- The rules data must be in the browser. The app stores it at the first start with a connection. The monsters come later: open a page that needs them once, for example "Initiative" or "Companions".
- After you change the source or the homebrew, start the app once with a connection. This is also necessary after some updates of the app. Data from a ZIP file does not need this.
- A party needs a connection. Without one, you play on with your character, and the app brings both copies together later.
- Pictures show only when you saw them before. The browser keeps the last 400. It keeps no picture that needs a login, and none from a host that does not allow requests from other pages (CORS).

With a connection, each start asks the web server for the page, so you always get the newest version. The browser keeps a new version when all its files are there. Until then, it keeps the old one for a start without a connection.

**Delete what the browser keeps.** Delete the data of this page in the settings of the browser. **This also deletes your characters and parties**, so use "Save all to a file" before.

In Chrome and Edge, you can delete only the files of the app and the pictures:

1. Open the developer tools.
2. Select "Application", then "Storage".
3. Clear only "Unregister service workers" and "Cache storage".

## Homebrew

Add homebrew files in the 5etools format on the page "Game data". The list of your files has a search. You can select several files, or all that the list shows, and delete them together. There are three ways to add files:

- Choose files on your device.
- Enter the address of one `.json` file. The link of a file on GitHub works too.
- Enter the link of a public GitHub repository that has the format of the 5etools homebrew repository. The page shows a list of its files with search and filters. "Load" adds a file and the files it needs. A file that you add from your device or from an address comes alone, and the page names the sources that are missing. "Load all partner content" adds all partner files of the repository. The app keeps at most 100 files, and with many files the next start takes longer. Select "Start again now" when you have all files.

The app keeps the files in your browser. Everybody at a table needs the same files, because each browser builds its own rules data. A new player can take them over from the DM, see [Parties](#parties).

## Parties

1. The DM creates a party and checks the allowed books. A new party allows only the core books.
2. The DM selects "Invite link" on the page of the party and sends the link to the players. The table can still be closed. "QR code" shows the link as a picture that a phone can scan. "Copy image" copies the picture, and "Save image" saves it as a file.
3. Each player opens the link. A new player needs rules data first, and "Use the data of my DM" takes it over.
4. If the page names missing homebrew, the player selects "Load the homebrew".
5. The player makes a character, or selects one and joins.
6. The DM selects "Open the table" for the game.

### Prepare before the table opens

The link has the rules version, the allowed books, the variants and the names of the homebrew. It also has the address of the rules data and of the homebrew repository that the DM used last, if the DM shares them. So the players make their characters with the right settings.

- The DM allows the homebrew in the settings of the party first. The link has the settings of the moment when you copy it. A later change arrives when the table opens, or with a link that you copy again.
- A character that waits joins by itself. For this, the table and the app of the player must be open at the same time once. Before that, the DM does not see the character.
- "Load the homebrew" takes the files from the homebrew repository. The page names each file that is not there. The player gets such a file from the open table, or adds it on the page "Game data".
- A link from an older version works only while the table is open.

### Take over the data of the DM

A browser without rules data asks the table of the DM when it opens the invite link. The page shows the address of the data and the names of the homebrew files. Nothing changes before the player selects the button.

- If the table of the DM is closed, the page shows the address from the link. The homebrew then comes from the homebrew repository.
- The data itself still comes from the address, so the player must be able to reach it. At an open table, the homebrew files come from the browser of the DM.
- For an address with a login, the player also enters the user name and the password. The app does not send them, so the DM tells them to the players.
- Data from a ZIP file, or from an address on the computer of the DM, cannot go to the players. They take over only the homebrew, and choose their own rules data.
- The homebrew comes file by file, and the page shows the progress. A file with more than 8 MB stays out, and the page names it.
- The checkbox "New players can use my rules data and my homebrew" below the invite link switches this off. A link that you sent before still has the address.

The party is in the browser of the DM, so the table is open only while the Ledger is open there. Without the table, a player plays on with the character. The app brings both copies together later. Coins and quantities that changed on both sides add up. For any other value, the newer change counts, and the sheet names a value of the player that got lost.

The browsers find each other through the public broker of PeerJS and then talk directly. They learn the internet address of each other. Some networks do not allow such connections. See [SECURITY.md](SECURITY.md).

### Bring back a party from a file

Use these steps also when you, as the DM, move to another browser or device.

The file has the name, the allowed books, the rule for levels, the treasury, the prepared loot, the encounters, the notes, the clocks, the hit points of the sidekicks and the running fight of each party. It does not have the characters of the players, their keys and the rolls. If the party is still in the browser, the newer one stays. The file also has your roll tables, and your NPCs with their private notes.

1. The DM loads the file with "Load from a file". A character of the DM joins the party again by hand.
2. The DM opens the table and sends the new invite link to the players.
3. Each player selects "More" and then "Leave party" on the page of the party. The character stays.
4. Each player opens the new link and joins again. In a running fight, the character gets its place back if it has the same name as before.

Step 3 is necessary. The new table does not have the keys of the players, so the app refuses the join before it and says what to do. The app never leaves a party by itself, because another DM must not take the place of your DM.

## What this edition cannot do

- Read an address that needs a sign-in, or whose host does not allow requests from other pages.
- Import a 5etools blocklist. The DM can still choose the allowed books of a party, and each character without a party has its own choice.
- Keep characters or parties on a server, or show one character on two devices. Move a character with a file.

## Install

You can put the page on any static web server, also in a folder.

1. Run `npm ci` and `npm run build:hosted`.
2. Copy the content of `client/dist-hosted` to the web server.

This build has no demo. To add it, set `WITH_DEMO=1` in the environment of the build. The page then has about 3 MB more, and a browser loads them only after a click on "Try the demo". `NOTICE.md` has the notices that the license asks for.

For GitHub Pages, the workflow `.github/workflows/ci.yml` does this after each push to the branch `main`, when all tests are good. Before the first run, select **Settings > Pages > Source: GitHub Actions** in the repository. The address is then `https://<user>.github.io/<repository>/`.

To show a picture in the preview of a link in a chat, set `PAGE_ADDRESS` in the environment of the build, for example `https://example.org/ledger/`. The workflow sets it for GitHub Pages.

If the law in your country asks for a legal notice, set `LEGAL_NAME`, `LEGAL_ADDRESS` and `LEGAL_EMAIL` in the environment of the build. The build then adds the page `legal.html` with a legal notice and a privacy notice. Read `client/legal-page.html` first: the text describes a page on GitHub Pages.

The start without a connection needs an `https://` address. The web server must send the files without a change. For example, a service that adds a script to the page stops it. The app then works only with a connection.

Never put 5etools data beside the page on a public host.

## Use of AI

Everything in this project is made with AI. Claude, a model from Anthropic, writes the code, the tests and the documents, and it made the icon. The owner decides what the app does and when a version comes out. The owner checks by hand that the pages are easy to use and that the functions work as planned. No group has played with the app yet.

## License

MIT, see the file `LICENSE`. The file `NOTICE.md` lists third-party code.

Adventurer's Ledger is unofficial fan software. It is not affiliated with Wizards of the Coast or the 5etools project.
