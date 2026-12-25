// The file of one character. "Import" on the page "New character" reads it again.
import {get} from "./api.js";
import {downloadJson} from "./download.js";

/** The browser can drop a download that starts right after another one. */
const PAUSE_MS = 400;

/** Save one character. The DM gets it without the private notes of the player. */
export async function saveCharacterFile (id, name) {
	const {data} = (await get(`/api/characters/${id}`)).character;
	downloadJson(`${(name || data.name || "character").replace(/[^\p{L}\p{N}_\- ]+/gu, "_")}.json`, {app: "adventurers-ledger", data});
}

/** Save the characters of a party, one file each, so that the DM can give each player the own one. */
export async function savePartyFiles (members) {
	for (const [i, m] of members.entries()) {
		if (i) await new Promise(done => setTimeout(done, PAUSE_MS));
		await saveCharacterFile(m.characterId, m.name);
	}
}
