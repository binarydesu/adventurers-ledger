# Security of the static edition

The static edition is a page of a 5etools site. It has no accounts and no server of its own. The characters and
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
| 5etools site | trusted content | You select the site. The data is still parsed with limits. |
| Homebrew files | untrusted | Prototype pollution, regular expressions with exponential run time, memory exhaustion |

## Protections

**Direct connection**

- The API of the server edition runs in the browser of the DM. A player is a normal user for it, so the same checks count. The table answers only requests for its own party and for characters in it.
- An invite has a random address and a random secret of 128 bits each. Every player gets an own key on the first join. A new invite link locks the old one out, also for a browser that is already connected and has not joined yet. Removing a player deletes the key and ends the connection.
- Both sides prove that they know the secret before any other data goes over the line. The secret itself never does. The proof covers the fingerprints of the encryption on both sides, so a broker that puts itself in between fails.
- Before the proof, a stranger can send at most 4 KB in all and has 15 seconds, and only 20 strangers can wait at the same time. The oldest one makes room for a new one. After the proof, the size, the number of values and the nesting of the messages have limits, and so does the amount in a period. The table also limits the requests of each player.
- The browser of a player sends the character without the journal and the level plan. It takes from the table only changes of the play state, the inventory and the coins, and it validates them.
- The browser of a player builds every view and every live event again from the fields that it knows, with a limit for each. Other fields do not reach the pages.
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
- Homebrew of the site goes through the same validator as an upload in the server edition, in a worker with a time limit. When homebrew breaks the data build, the build runs again without it.
- `_mod` property paths cannot reach prototypes. Homebrew regular expressions run only without quantifiers and with few alternatives, so their run time stays small. The app matches other patterns as plain text. A replacement in homebrew cannot make a text longer than 50,000 characters.
- The browser re-encodes a character picture as a small WebP or JPEG file. This removes metadata such as the GPS position of a photo.

**File in a folder**

- The app writes to a folder only after you choose it in the window of the browser. It writes only files with the name `adventurers-ledger-` and four characters there. After them, the name can have a day of the week. It reads no other file and deletes none. You can take the permission back in the settings of the browser.
- The file has the same content as "Save all to a file". It is not encrypted, so everybody who can open the folder can read it. It has no keys of players.

**State file of the site**

- The app keeps a copy of your characters, your parties, your NPCs, your roll tables and your settings of the Ledger in the storage of the 5etools site, so that "Save State to File" has them. The copy has the same content as "Save all to a file". It has no invite link and no keys of players.
- A state file can come from anybody. The app checks each entry as in a backup file, and it takes nothing without your answer. It takes only settings that it knows. A damaged part of the file stops nothing.

**Official character sheet**

- A player can choose their own copy of the official sheet as a PDF. The browser reads and fills it. The file never leaves the browser, which keeps it in IndexedDB until the player removes it.
- The PDF reader treats the file as untrusted. It limits the file size, the unpacked size, the number of objects, pages and fields, and the nesting depth. It stops at loops between objects. It accepts no encrypted file.
- The export fills only a file that has the expected fields. Text from the character goes into the PDF as escaped strings.

## Known limits

- The characters, the parties and the keys of the players are in the browser storage of the 5etools site. Every script of that site can read them.
- The invite link has the name of the party, the name of the DM, the allowed books and the names of the allowed homebrew in readable form. Whoever has the link can read this, also while the table is closed.
- Whoever has the invite link can join. Send it only to your players, and make a new link when it got into other hands.
- The browsers at a table learn the internet address of each other. The broker of PeerJS learns the addresses and the time, but not the content. PeerJS also asks a server of Google for the internet address of each browser. This server learns the address and the time. The settings of PeerJS also name two relay servers of PeerJS, but on 2026-12-31 they had no address. If they come back, they learn the same as the broker, and the content stays encrypted.
- The file of "Save all to a file" is not encrypted. It holds the journals of your characters, and the hidden notes, the hidden clocks, the encounters, the running fight with its hidden monsters and the prepared loot of your parties, your NPCs and your roll tables. Do not give it to your players. It has no invite link and no keys of players.
- The file of "Save State to File" of the site has the same content, and it is not encrypted either. Before you give your homebrew or your settings to others with this file, know that they get your characters and the secrets of your parties too.
