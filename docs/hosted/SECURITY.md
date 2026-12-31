# Security of the hosted edition

The hosted edition is a page of its own on a static web server. It has no accounts and no Ledger server. The characters and
the parties are in the browser of each person. The browsers at a table talk directly to each other.

## Report a vulnerability

Do not open a public issue for a security problem. Use the private "Report a vulnerability" function of
the repository (GitHub Security Advisories) or contact the maintainers directly. Include the version, the
steps to reproduce, and the effect.

## Threat model

The design assumes these actors:

| Actor | Trust | Examples of what the app must stop |
|---|---|---|
| Broker of the connection | none | Reading or changing the talk between two browsers, joining a party |
| Player at the table | low | Access to other characters, secret rolls or hidden monsters, access to other parties of the DM |
| DM of another browser | low | Changing the build of a character, reading the journal, access to other characters |
| Source of the data: an address or a ZIP file | trusted content | You choose it. The data is still parsed with limits. |
| Host of the page | trusted | It serves the code of the app. |
| Homebrew files | untrusted | Prototype pollution, regular expressions with exponential run time, memory exhaustion |

## Protections

**Direct connection**

- The API of the server edition runs in the browser of the DM. A player is a normal user for it, so the same checks count. The table answers only requests for its own party and for characters in it.
- An invite has a random address and a random secret of 128 bits each. Every player gets an own key on the first join. A new invite link locks the old one out, also for a browser that is already connected and has not joined yet. Removing a player deletes the key and ends the connection.
- Both sides prove that they know the secret before any other data goes over the line. The secret itself never does. The proof covers the fingerprints of the encryption on both sides, so a broker that puts itself in between fails.
- Before the proof, a stranger can send at most 4 KB in all and has 15 seconds, and only 20 strangers can wait at the same time. The oldest one makes room for a new one. After the proof, the size, the number of values and the nesting of the messages have limits, and so does the amount in a period. The table also limits the requests of each player.
- The browser of a player sends the character without the journal and the level plan. It takes from the table only changes of the play state, the inventory and the coins, and it validates them.
- The browser of a player builds every view and every live event again from the fields that it knows, with a limit for each. Other fields do not reach the pages.
- A new player with a valid invite can read the address of the rules data and the homebrew files of the DM. The DM can switch this off for each party. Addresses that lead only to the computer of the DM stay out.
- The browser of a new player shows the address of the DM and uses it only after a click. It goes through the same checks as a typed address, and the homebrew files go through the same validator as an upload.
- The settings in an invite link are untrusted. The app checks each field, and it loads homebrew only after a click of the player. A link cannot give a player rights: when the table opens, its settings count.
- A player can always leave a party, also while the table is closed. The table learns it at the next connection.
- An uploaded picture has the hash of its content as its name. The browser of a player drops a picture with another hash.

**Party**

- Players never receive secret rolls, hidden combatants, or monster hit points and armor class. The table removes them before it sends party data.
- Prepared loot, encounters, hidden party notes, hidden clocks, NPCs and roll tables are for the DM only. The browser of the DM does not answer a player who asks for an NPC or a roll table. A sidekick is different: the players with whom the DM shares it get its name for them, its picture, its values and its texts, and they change its hit points. They do not get the private note. Without a name for the players, they get the real name.
- The party treasury changes only through the table. A player claims for their own characters only. The table checks and applies a claim in one step, so two claims for the last item cannot both win.
- With a rule for levels, the table refuses class levels that the DM did not open, and experience points that a player sets.

**Data and homebrew**

- The client shows rule text from the data as plain text, never as HTML.
- A ZIP file is read with limits for the number of files and for each size. A file that unpacks to more than the ZIP file says stops the import. The app takes only the names of files that the data build reads.
- The browser sends no cookies to the address of the data on another host, and a login only when you enter one. A new address counts only after the app has read data from it.
- A user name and a password for the address of the data are in the storage of this browser, without encryption. The app sends them only to the host of this address. They are not in the file "Save all to a file", and a player who takes over the data of the DM does not get them.
- A file can come from anybody. The app checks each document and each homebrew file in it, and it takes only settings that it knows. The app never uses the address of the rules data from a file without your answer. Enter a login only for an address that you know.
- The rules data and the homebrew files are in another database than the characters.
- Homebrew from an address loads only when you ask for it, without cookies and without the address of this page. The list of a repository is plain text on the page.
- Homebrew goes through the same validator as an upload in the server edition, in a worker with a time limit. When homebrew breaks the data build, the build runs again without it.
- `_mod` property paths cannot reach prototypes. Homebrew regular expressions run only without quantifiers and with few alternatives, so their run time stays small. The app matches other patterns as plain text. A replacement in homebrew cannot make a text longer than 50,000 characters.
- The browser re-encodes a character picture as a small WebP or JPEG file. This removes metadata such as the GPS position of a photo.

**Page**

- A Content Security Policy in the page allows only the scripts and styles of the page itself. Connections and pictures can go to any host, because you choose the address of the data.
- The page sends no referrer.

**What the browser keeps for a start without a connection**

- A service worker keeps the files of the app and at most 400 pictures that the user saw. It keeps nothing else: no characters and no answer of a table.
- The worker asks for a picture without cookies and without a login, and keeps only the answer to this request. So a picture that needs a login is never in this store. The address of a picture has no user name and no password.
- The worker takes a new version only when each file has the hash that the build wrote into the worker. A start with a connection always asks the web server for the page.
- The names of the stores have the folder of the page in them. The worker changes only the stores of its own folder, and it does not answer for other pages in this folder.
- The app itself stores the finished rules data in the database of the data files. The user name and the password of the address are not in it. A new choice of the source deletes it. The app reads it with the same limits as the data of the source and checks its form. Data of another form does not count, and the app builds it again.
- To delete all of it, delete the data of this page in the browser. This also deletes the characters. [README.md](README.md) says how to delete only a part.

**File in a folder**

- The app writes to a folder only after you choose it in the window of the browser. It writes only files with the name `adventurers-ledger-` and four characters there. After them, the name can have a day of the week or `homebrew`. It reads no other file and deletes none. You can take the permission back in the settings of the browser.
- Together, the file and the homebrew file have the same content as "Save all to a file". It is not encrypted, so everybody who can open the folder can read it. It has no keys of players and no login for the address of the data.

**Official character sheet**

- A player can choose their own copy of the official sheet as a PDF. The browser reads and fills it. The file never leaves the browser, which keeps it in IndexedDB until the player removes it.
- The PDF reader treats the file as untrusted. It limits the file size, the unpacked size, the number of objects, pages and fields, and the nesting depth. It stops at loops between objects. It accepts no encrypted file.
- The export fills only a file that has the expected fields. Text from the character goes into the PDF as escaped strings.

## Known limits

- The characters, the parties and the keys of the players are in the browser storage of the host. Every page of the same host can read them. On GitHub Pages, all pages of one account share the host `<user>.github.io`, so put only pages there that you trust.
- A static web server sends no header against framing, so another page can show this one in a frame.
- The host of the page and the host of the data learn the internet address of each visitor.
- A browser without rules data connects to the table as soon as it opens an invite link. Both sides then learn the internet address of each other.
- The invite link has the name of the party, the name of the DM, the allowed books and the names of the allowed homebrew in readable form. It also has the address of the rules data and of the homebrew repository, if the DM shares them. It has no login. Whoever has the link can read this, also while the table is closed.
- Whoever has the invite link can join. Send it only to your players, and make a new link when it got into other hands.
- The browsers at a table learn the internet address of each other. The broker of PeerJS learns the addresses and the time, but not the content. PeerJS also asks a server of Google for the internet address of each browser. This server learns the address and the time. The settings of PeerJS also name two relay servers of PeerJS, but on 2026-12-31 they had no address. If they come back, they learn the same as the broker, and the content stays encrypted.
- The file of "Save all to a file" is not encrypted. It holds the journals of your characters, and the hidden notes, the hidden clocks, the encounters, the running fight with its hidden monsters and the prepared loot of your parties, your NPCs and your roll tables. Do not give it to your players. It has no invite link and no keys of players.
