// The monster lists of the Bestiary of the 5etools site: the open one and the saved ones. The Ledger only reads them. All
// that this file expects of the site is in the table of docs/STATIC.md.

const PAGE = "bestiary.html";
const OPEN = `sublist_${PAGE}`;
const SAVED = `listSaveManager_${PAGE}`;

const listOf = v => (Array.isArray(v) ? v : []);

/** The key of a monster from the address that the site keeps: "test%20wolf_tst" is "test wolf|tst". Null for anything else. */
function keyOf (hash) {
	const at = typeof hash === "string" ? hash.lastIndexOf("_") : -1;
	if (at < 1) return null;
	try {
		return [hash.slice(0, at), hash.slice(at + 1)].map(decodeURIComponent).join("|").toLowerCase();
	} catch {
		return null;
	}
}

/** One monster: {key, count, changed}. `changed` says that the site shows it with another challenge rating. */
function monsterOf (item) {
	const key = keyOf(item?.h);
	return key && {key, count: Math.max(1, Math.trunc(Number(item.c)) || 1), changed: Boolean(item.customHashId)};
}

const readList = entity => ({
	name: typeof entity?.name === "string" && entity.name.trim() ? entity.name.trim() : null,
	monsters: listOf(entity?.items).map(monsterOf).filter(Boolean),
});

/** The lists with monsters: [{name, monsters}]. The open one is first, and its name is null while nobody has saved it. */
export async function readSiteEncounters (storage) {
	const [open, manager] = [await storage.pGet(OPEN), await storage.pGet(SAVED)];
	const saved = listOf(manager?.state?.saves).map(save => save?.entity)
		// The open list can have newer changes than the saved one.
		.filter(entity => entity?.manager_isSaved && !(open?.saveId && entity.saveId === open.saveId));
	return [open, ...saved].map(readList).filter(list => list.monsters.length);
}
