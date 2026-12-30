// The file "Save all to a file": the documents of this browser, its settings, and in the hosted edition also the homebrew
// and the address of the rules data. An older version of the app takes the documents and does not look at the rest.
import {gameData} from "@backend";
import {get, post, put, storage} from "./api.js";
import {readSettings, takeSettings} from "./settings.js";

/** The settings of this browser, with the name of the player. */
export const allSettings = {
	async read () {
		const {user} = await get("/api/session");
		return {...readSettings(storage), ...(user.named ? {player: user.username} : {})};
	},
	/** The name of a file counts only when this browser has none. */
	async take (settings) {
		takeSettings(storage, settings);
		if (typeof settings?.player !== "string") return;
		const {user} = await get("/api/session");
		if (!user.named) await put("/api/local/name", {name: settings.player});
	},
};

const readDocuments = async () => ({...await get("/api/local/backup"), settings: await allSettings.read()});
const withGameData = (file, part) => (part && Object.keys(part).length ? {...file, gameData: part} : file);

/** Everything in one file. */
export const readBackup = async () => withGameData(await readDocuments(), await gameData?.read());

/** The file for a folder. The homebrew is not in it, because `readHomebrewFile` gives it a file of its own. */
export const readFolderBackup = async () => withGameData(await readDocuments(), gameData?.readAddress());

/** A file with only the homebrew. "Load from a file" takes it too. */
export const readHomebrewFile = async () => withGameData({app: "adventurers-ledger", kind: "backup", characters: []}, await gameData.readHomebrew());

export const hasDocuments = file => Object.values(file).some(part => Array.isArray(part) && part.length > 0);
export const lacksHomebrew = file => file.gameData?.homebrewTooLarge === true;

/** Gives {documents, homebrew}: what the restore did, and what `take` of game-data-file.js gives. `homebrew` is null in a 5etools site. */
export async function restoreBackup (file) {
	const documents = await post("/api/local/restore", file);
	await allSettings.take(file.settings);
	return {documents, homebrew: gameData ? await gameData.take(file.gameData) : null};
}
