# Adventurer's Ledger: static edition

A character builder, character sheet and party tracker for Dungeons & Dragons 5th edition, as a page of a 5etools site.
It supports the 2014 rules and the 2024 rules. It needs no server of its own and has no accounts. This edition is a prototype.

The page has the header, the menu and the night mode of the 5etools site, and it reads the data files of that site. The app itself contains no game content.

## Install

You need your own 5etools site with a web server. The page does not work from a `file://` address.

1. Get the zip `adventurers-ledger-<version>-5etools-page.zip`. To build it from the source code, run `npm ci`, `npm run build:static` and `node scripts/package-site.mjs`. The zip is then in `release/`.
2. Unpack the zip in the folder of the 5etools site. It adds `ledger.html`, `js/ledger` and `css/ledger`, and it replaces no file of the site. This text is then in `js/ledger/README.md`.
3. Add the page to the menu in `js/navigation.js` of that site, below "Stat Generator":
   `this._addElement_li({keyPath: [NavBar._CAT_PLAYER], page: "ledger.html", aText: "Adventurer's Ledger"});`
4. If the site uses its service worker, build it again (`npm run build:sw` of 5etools). The page then also works without a connection.

To update, delete the folders `js/ledger` and `css/ledger`, unpack the new zip and do step 4 again. The characters stay, because they are in the browser.

### The other way: build your own image

If your 5etools site runs as a Docker image, the build of an own image can do steps 2 to 4 for you. The source code of the Ledger has the folder `deploy/5etools-image` for this. You need Docker and the source code of the Ledger.

1. Put exactly one zip of this page into the folder `deploy/5etools-image`.
2. In this folder, run the build. For `<image of your site>`, type the name of the image that your site runs now:
   `docker build --build-arg SITE_IMAGE=<image of your site> -t 5etools-ledger .`
3. Start your site from the image `5etools-ledger`.

The build takes your image and adds the files of the Ledger, the line in the menu and the files of the Ledger in the list of the service worker. If your image has no service worker, the build does not make one. If 5etools changed the menu or the service worker, the build stops and says which file it cannot change. Then your old image stays as it is.

The folder of the site in the image is `/var/www/localhost/htdocs`. If your image has another folder, add `--build-arg SITE_DIR=<folder>`.

The new image has all book data of 5etools. Keep it private.

To update the Ledger or 5etools, build the image again from the image of your site without the Ledger.

## Characters

The characters and the parties of the DM are only in your browser. If you clear its data, they are gone. Safari can also delete them when you do not open the page for 7 days.

- "Save all to a file" on the page "Roster" saves all characters, the parties that you run as the DM, your NPCs, your roll tables and your settings. The homebrew belongs to the site and is not in this file. The page "Roster" has a button that saves at once when there is no file yet, or when a change is not in a file for 7 days. In Safari without an app icon, it comes after one day, because Safari can delete the data after 7 days.
- "Load from a file" reads this file, the file of one character and an actor file of Foundry VTT.
- "How to keep them safe" shows the ways to make a loss less likely:
  - The app asks the browser to keep the data, also when the storage of the device is nearly full. The window shows the answer. Chrome and Safari decide on their own, and Firefox asks you.
  - On an iPhone or iPad, add the site to the home screen. On a Mac, Safari can add it to the Dock. The 7 days of Safari do not count for such an app. It has its own storage, so take your data with you: use "Save State to File" before, and "Load State from File" in the app. The app starts with the first page of the site, so the menu of the site must have the entry for the Ledger. Without this entry, the window does not show these steps.
  - Chrome and Edge can save your changes automatically to a file in a folder that you choose. If a cloud program copies this folder, you have your characters also when the device breaks. The app writes at most one file a minute, and one more when you leave the page. Each browser has a file of its own in the folder. Beside it, the folder keeps the last file of each day of the week, for example `...-friday.json`. To get an older state of a character back, delete the character and load the older file. After a new start, the browser can ask for your permission again. Until you give it, the app does not save to the folder, and the page "Roster" says so.

"Save State to File" in the menu of the 5etools site also has your characters, the parties that you run as the DM, your NPCs, your roll tables and your settings of the Ledger, together with the homebrew and the settings of the site. After "Load State from File", the page "Roster" names what is new or newer in the file, and it asks before it takes it. When the pictures of the characters do not fit, the state file has the characters without them, and the page says so. Do not give this file to your players: it has your hidden notes and your prepared encounters.

No browser gives a guarantee. Only a file on another device is safe when you clear the data of the browser or lose the device.

## Homebrew and blocklist

The Ledger uses the homebrew and the blocklist that you set on the 5etools site. The page "Roster" says how many files and entries it found, and which files it does not use.

On the same page, the buttons "Homebrew" and "Prerelease content" open the windows of the site, so you can change the content without leaving the Ledger. After a change, the site loads the page again. "Blocklist" opens the page of the site.

## Rules texts

Put the mouse on the name of a spell, a condition, a creature or another entry in a text. The page then shows the window of the 5etools site for it. Hold the Shift key to keep the window open. A click works as in the other editions. Entries that only the site has, such as skills and senses, have a dotted line. A click or a tap on one of them opens the window of the site.

The lists of spells, items, feats, options and monsters use the filter of the 5etools site. It starts new for each list, and the filter that you set on a page of the site does not count here. The group "Rules" at its end has the rules version. The text of an entry is also the one of the site. Rolls in it go to the dice log and to your party.

If you roll dice in such a window, the party does not see the roll.

## In the DM Screen

The DM Screen of the site can show the Ledger in a panel, for example the initiative of your party.

1. Open the page of the Ledger that you want, and copy its address.
2. In the DM Screen, select the plus sign of an empty panel, and then the tab "Embed".
3. Paste the address into the field "Paste any URL" and select "Embed".

In the panel, the Ledger has no header and no menu of the site. Keep the table open in only one place: in the panel or in another tab.

## Parties

1. The DM creates a party and checks the allowed books. A new party allows only the core books.
2. The DM selects "Invite link" on the page of the party and sends the link to the players. The table can still be closed. "QR code" shows the link as a picture that a phone can scan. "Copy image" copies the picture, and "Save image" saves it as a file.
3. If the page names missing homebrew, the player selects "Load the homebrew".
4. A character that a player makes after opening the link belongs to the party right away.
5. The DM selects "Open the table" for the game.

### Prepare before the table opens

The link has the rules version, the allowed books, the variants and the names of the homebrew. So the players make their characters with the right settings.

- The DM allows the homebrew in the settings of the party first. The link has the settings of the moment when you copy it. A later change arrives when the table opens, or with a link that you copy again.
- A character that waits joins by itself. For this, the table and the app of the player must be open at the same time once. Before that, the DM does not see the character.
- "Load the homebrew" takes the files from the homebrew repository that is set on the site. The page names each file that is not there. The DM sends such a file to the players, or the operator puts it into the folder `homebrew/` of the site.
- A link from an older version works only while the table is open.

### At the table

- Each player opens the link, selects a character and joins. If the party does not allow a part of the character, the app names it.

The party is in the browser of the DM, so the table is open only while the Ledger is open there. Without the table, a player plays on with the character. The app brings both copies together later. Coins and quantities that changed on both sides add up. For any other value, the newer change counts, and the sheet names a value of the player that got lost.

"New link" makes a new invite link, and the old one stops working. If somebody else uses the address of the table, "New address" moves the table. Every player then opens the new link once.

The browsers find each other through the public broker of PeerJS and then talk directly. They learn the internet address of each other. Some networks do not allow such connections. See [SECURITY.md](SECURITY.md).

### Encounters from the Bestiary

On the page "Prepare" of a party, "From the Bestiary" makes an encounter from a monster list of the Bestiary of the site. It shows the open list and each saved list. The Ledger copies the list and changes nothing in the Bestiary. It does not take a changed challenge rating, and it names the monsters that this applies to. Players in the list of the Bestiary stay out, because the party has its own characters.

### Bring back a party from a file

Use these steps also when you, as the DM, move to another browser or device.

The file has the name, the allowed books, the rule for levels, the treasury, the prepared loot, the encounters, the notes, the clocks, the hit points of the sidekicks and the running fight of each party. It does not have the characters of the players, their keys and the rolls. If the party is still in the browser, the newer one stays. The file also has your roll tables, and your NPCs with their private notes.

1. The DM loads the file with "Load from a file". A character of the DM joins the party again by hand.
2. The DM opens the table and sends the new invite link to the players.
3. Each player selects "More" and then "Leave party" on the page of the party. The character stays.
4. Each player opens the new link and joins again. In a running fight, the character gets its place back if it has the same name as before.

Step 3 is necessary. The new table does not have the keys of the players, so the app refuses the join before it and says what to do. The app never leaves a party by itself, because another DM must not take the place of your DM.

## Use of AI

Everything in this project is made with AI. Claude, a model from Anthropic, writes the code, the tests and the documents, and it made the icon. The owner decides what the app does and when a version comes out. The owner checks by hand that the pages are easy to use and that the functions work as planned. No group has played with the app yet.

## License

MIT, see the file `LICENSE`. The file `NOTICE.md` lists third-party code.

Adventurer's Ledger is unofficial fan software. It is not affiliated with Wizards of the Coast or the 5etools project.
