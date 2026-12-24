# Security

Adventurer's Ledger stores accounts and characters of a play group. Treat a server like any other
service that holds passwords: keep it updated, use HTTPS outside a trusted home network, and make backups.

## Report a vulnerability

Do not open a public issue for a security problem. Use the private "Report a vulnerability" function of
the repository (GitHub Security Advisories) or contact the maintainers directly. Include the version, the
steps to reproduce, and the effect.

## Threat model

The design assumes these actors:

| Actor | Trust | Examples of what the app must stop |
|---|---|---|
| Internet or network stranger | none | Sign-in guessing, session theft, cross-site requests, reading files from the server |
| Signed-in player | low | Access to other characters, secret rolls or hidden monsters, uploads that harm the server |
| Dungeon Master (DM) of a party | medium | Changing characters outside the party, acting in other parties |
| Admin | high | Admins manage accounts and the data source. The app does not defend against a malicious admin. |
| 5etools data source | trusted content | The admin selects it. The data is still parsed with limits, in the static edition too. |
| Homebrew files | untrusted | Prototype pollution, regular expressions with exponential run time, memory exhaustion |
| Static edition: broker of the connection | none | Reading or changing the talk between two browsers, joining a party |
| Static edition: player at the table | low | Everything that a signed-in player must not do, access to other parties of the DM |
| Static edition: DM of another browser | low | Changing the build of a character, reading the journal, access to other characters |

## Protections

**Accounts and sessions**

- The server hashes passwords with scrypt (N=2^15, r=8, p=3, 32-byte key, 16-byte random salt). Unknown user names take the same time as wrong passwords.
- Session tokens have 256 bits of randomness. The server stores only their SHA-256 hash. Sessions expire after inactivity and after a maximum age.
- The session cookie is `HttpOnly` and `SameSite=Strict`. With HTTPS it is also `Secure` and uses the `__Host-` prefix.
- A password change or a disabled account ends all sessions of that account. Open live connections (party updates) of these sessions end at the same time.
- Accounts that an admin creates get a one-time password. The user must set a new password before anything else works.
- The server limits sign-in attempts per address and per account. Failed attempts count per account and address. A browser that signed in to the account before has a signed "device" cookie (only sent to the sign-in address). Its failed attempts count against that cookie only. So strangers who guess passwords, from one address or from many, cannot lock the owner out of the browsers that the owner already uses.
- To create the first admin account from another computer, you need the setup token from the server log.

**Requests**

- All changes need the `X-Requested-With` header, a JSON content type, and a matching `Origin` or `Sec-Fetch-Site`. This blocks cross-site request forgery.
- With a rule for levels, the server refuses class levels that the DM did not open, and experience points that a player sets. Only the DM of the party releases levels and gives points.
- Every object access checks ownership or party membership. Other users' objects answer "not found".
- A save of a character names each field. The server accepts only names from a fixed list. The DM of the party can change only fields of the play state, and gets the answer without the journal and the plan.
- The party treasury changes only through the server. Only the DM edits it. A player claims for their own characters only. The server checks and applies a claim in one step, so two claims for the last item cannot both win. A claim that would break a character limit changes nothing.
- Prepared loot and encounters are for the DM only. No other route and no live event sends them to a player.
- Request bodies have size limits and a nesting limit. The server removes `__proto__`, `constructor` and `prototype` keys and validates every field.
- `Object.prototype` is frozen at start-up. This stops prototype pollution even if a future bug allows a write.
- Rate limits apply to the whole API, to sign-in, dice rolls, image requests and uploads.

**Responses**

- A strict Content Security Policy allows only the app's own scripts and styles. The client shows rule text from the data as plain text, never as HTML.
- Other headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Permissions-Policy`. HSTS is available with `HSTS=true`.
- API responses are not cached. Errors show a reference number instead of internal details.
- A text from outside, such as the user name of a failed sign-in, goes into the log in quotes, on one line and without control characters.

**Data and homebrew**

- Players never receive secret rolls, hidden combatants, or monster hit points and armor class. The server removes them before it sends party data.
- The journal and the level plan of a character go only to its owner. Hidden party notes go only to the DM, also in live updates. Only the DM can write party notes. The server limits the number, the length and the characters of every entry, and the client shows the text as plain text.
- The homebrew browser runs in the browser. It loads the repository index and files straight from `raw.githubusercontent.com` (allowed by `HOMEBREW_HOSTS` in the Content Security Policy). The server receives only the chosen file, with the same checks, limits and quarantine as any upload.
- The image proxy accepts only image paths, never an address. A picture comes from the 5etools source. A picture of homebrew comes from the address in the homebrew file, and only when its host is in `HOMEBREW_HOSTS`. The proxy sends no credentials there, follows no redirect and accepts only WebP, PNG, JPEG and GIF up to 15 MB. It serves only pictures that the current data refers to, so the pictures of blocked content stay hidden too.
- The admin's server-wide content list applies when the server builds the data. Blocked sources and entries do not go to the browsers. A party can narrow the list, but it cannot show blocked content again.
- The browser re-encodes a character picture as a small WebP or JPEG file before the upload. This removes metadata such as the GPS position of a photo. The server accepts only PNG, JPEG and WebP data up to 350 KB.
- Homebrew uploads are admin-only by default. Admins can allow all signed-in users.
- Only the uploader or an admin can switch or delete a homebrew file. The route for several files checks each file with the same rule. It accepts at most 100 well-formed ids, has its own rate limit and writes an `[audit]` line for each file that changes.
- Only an admin can set the address of the 5etools website. It never holds a user name or password. The server sends an address that the app or an admin set only to signed-in users. It sends `FIVETOOLS_PUBLIC_URL` to every visitor.
- A homebrew file may use only its own sources. It cannot replace official entries.
- `_mod` property paths cannot reach prototypes. Homebrew regular expressions run only without quantifiers and with few alternatives, so their run time stays small. The server matches other patterns as plain text. A replacement in homebrew cannot make a text longer than 50,000 characters.
- The data build runs in a separate process with a memory limit and time limits. If homebrew breaks the build, the server keeps the previous data, quarantines the homebrew and builds again without it. An admin can release or delete a quarantined file.
- When several new files arrive together and the build fails, the server tests each file alone. A harmless file is not quarantined together with a bad one.
- The data source password is write-only in the admin page. Use `FIVETOOLS_PASS_FILE` with a Docker secret to keep it out of environment variables.
- Data source addresses cannot point to link-local, unspecified, multicast or cloud metadata addresses. The check runs on every connection after the DNS lookup, and again for every redirect. This also stops DNS rebinding. IPv4 addresses written in IPv6 form (for example `::ffff:a9fe:a9fe`) count as IPv4. The check allows private network addresses and the same machine, because a NAS in the home network is the main use case. On a redirect to another site, the server does not send the data source password.

**Backup and restore (admin only)**

- The admin page downloads one gzip file with accounts, characters, parties, homebrew and the content list.
- The file never holds these items:
  - sessions and the device key (a backup would give its holder the signed-in sessions)
  - caches (the server builds them again)
  - the data source settings, including the data source password (the file would leak a secret in plain text)
  - the registration code, the invite codes of parties and the setup token (each of them opens the server or a party)
  - the access settings (registration mode and homebrew upload mode), so a file cannot open the server
- Password hashes are off by default. Without hashes, the file holds no password data. After a restore on a new server, the admin resets the password of each restored account. The admin can switch hashes on. The file then lets users keep their passwords, but whoever holds it can try to guess the passwords offline. The scrypt setting makes this slow, but weak passwords still fall. Keep a file with hashes as private as the storage folder.
- The server checks every restore file. It limits the size of the upload (64 MB) and of the unpacked data (256 MB), the nesting depth and the number of documents. It refuses keys named `__proto__`, `constructor` and `prototype`, unknown fields, unknown versions and a wrong checksum. The checksum finds damage and edits by hand. It does not prove who made the file, because anyone can compute it. The real protection is the validation: every character goes through the character validator, every homebrew file through the homebrew validator, and the other documents through checks with fixed fields and limits.
- A restore has two steps. The preview changes nothing and returns counts, conflicts and the names of new accounts. The restore needs the confirmation code of that preview. The code covers the file and the result of the preview. If the file or the server data changes in between, the restore stops and the admin must run the preview again.
- A restore adds data and replaces documents with the same id. It deletes nothing. It never changes an existing account, its role, its password or its sessions. So the restore cannot sign out the admin or anyone else. An account in the file that matches a local account by name maps to the local account.
- New accounts from the file arrive with the role in the file. The preview lists new admin accounts in a warning, and the confirmation dialog repeats it. An account without a password hash cannot sign in until an admin resets its password.
- The restore sets the trust flag of homebrew files to "not verified", so the next build treats them like new uploads. Invite codes of new parties are random.
- Before the restore writes, the server saves its current data (with hashes) in the `pre-restore` folder of the storage. It keeps the 10 newest files. The restore stages all new files first. If this fails, nothing has changed. Then it swaps the data in memory and renames the staged files. If a rename fails, the server writes the old documents back. A marker file `restore-pending.json` exists during this step. If the server stops in the middle, it warns at the next start. The admin then restores the newest pre-restore file.
- The server writes an `[audit]` line for each download, preview, refusal and restore. The lines hold the admin name and counts, never file content.
- The download, the preview and the restore have rate limits.

**Official character sheet**

- A player can choose their own copy of the official sheet as a PDF. The browser reads and fills it. The file never goes to the server. The browser keeps it in IndexedDB until the player removes it.
- The PDF reader treats the file as untrusted. It limits the file size, the unpacked size, the number of objects, pages and fields, and the nesting depth. It stops at loops between objects. It accepts no encrypted file.
- The export fills only a file that has the expected fields. Text from the character goes into the PDF as escaped strings.

**Direct connection (static edition)**

- The API of the server also runs here. A player is a normal user for it, so the same checks count. The table answers only requests for its own party and for characters in it.
- An invite has a random address and a random secret of 128 bits each. Every player gets an own key on the first join. A new invite link locks the old one out, also for a browser that is already connected and has not joined yet. Removing a player deletes the key and ends the connection.
- Both sides prove that they know the secret before any other data goes over the line. The secret itself never does. The proof covers the fingerprints of the encryption on both sides, so a broker that puts itself in between fails.
- Before the proof, a stranger can send at most 4 KB in all and has 15 seconds, and only 20 strangers can wait at the same time. The oldest one makes room for a new one. After the proof, the size, the number of values and the nesting of the messages have limits, and so does the amount in a period. The table also limits the requests of each player.
- The browser of a player sends the character without the journal. It takes from the table only changes of the play state, the inventory and the coins, and it validates them.
- The browser of a player builds every view and every live event again from the fields that it knows, with a limit for each. Other fields do not reach the pages.
- A player can always leave a party, also while the table is closed. The table learns it at the next connection.
- An uploaded picture has the hash of its content as its name. The browser of a player drops a picture with another hash.
- Homebrew of the site goes through the homebrew validator of the server, in a worker with a time limit.

**Container**

- The image runs as an unprivileged user. Only `/data` is writable. The example Compose file adds a read-only root file system, drops all Linux capabilities and sets `no-new-privileges`.
- The server has no runtime dependencies outside Node.js. The image contains no npm.

## Recommendations for operators

1. Use HTTPS when people connect over the internet or over a network you do not control. See README.md.
2. Behind a reverse proxy, set `PUBLIC_URL` and `TRUST_PROXY=true`. Only one proxy may sit in front of the app, and it must add the client address to `X-Forwarded-For`.
3. Do not set `TRUST_PROXY=true` without a proxy. Clients could then forge their address.
4. Keep `REGISTRATION=closed` unless you need sign-up. Use `code` with a long code for a group.
5. Make regular backups of the storage folder. A backup contains password hashes and the data source password. Store it as carefully as the server itself. The backup file of the admin page is a second way: it has no secrets, and password hashes only if you switch them on.
6. Update Node.js and the app regularly. Dependabot keeps the dependencies of the repository current.

## Known limits

- The app has no two-factor authentication.
- The server stores accounts, characters and parties as JSON files without encryption at rest. Use disk encryption on the host if you need it.
- An admin can see all accounts and can change the data source. Choose admins carefully.
- Without HTTPS, passwords and session cookies travel unencrypted through the network.
- Static edition: the characters, the parties and the keys of the players are in the browser storage of the 5etools site. Every script of that site can read them.
- Static edition: whoever has the invite link can join. Send it only to your players, and make a new link when it got into other hands.
- Static edition: the browsers at a table learn the internet address of each other. The broker of PeerJS learns the addresses and the time, but not the content.
