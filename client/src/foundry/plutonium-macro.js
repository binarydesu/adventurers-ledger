// Adventurer's Ledger: complete an imported character with Plutonium.
//
// This is a script macro for Foundry VTT, not a part of the app. The app shows it as text to copy.
// It asks Plutonium for each class, feature, spell and item of the character, the same way as an import by hand.
// The picture, the text, the links, the activities and the effects then come from Plutonium.
// The numbers of the character stay: levels, uses, prepared spells, quantities, and what is worn or attuned.

const LEDGER = "adventurers-ledger";
const TITLE = "Adventurer's Ledger";
const STUFF = ["weapon", "equipment", "consumable", "tool", "loot"];
/** The fields of each kind of item that stay as they are. */
const OWN = {
	class: ["identifier", "levels", "hd"],
	subclass: ["identifier", "classIdentifier"],
	race: ["movement"],
	spell: ["method", "prepared", "sourceItem", "ability"],
	container: ["quantity", "equipped", "attuned", "container", "currency", "capacity", "properties"],
	stuff: ["quantity", "equipped", "attuned", "container", "proficient"],
};
/** The numbers that the file has as totals. An effect that changes one of them would count twice. Advantage is no number. */
const TOTALS = [
	/^system\.abilities\.\w+\.(?:value|bonuses\.\w+|(?:save|check)\.roll\.bonus)$/,
	/^system\.skills\.\w+\.(?:value|bonuses\.check|roll\.bonus)$/,
	/^system\.(?:bonuses\.abilities\.\w+|rolls\.ability\.\w+\.bonus)$/,
	/^system\.attributes\.(?:ac|hp|movement|senses|attunement|prof)(?:\.|$)/,
	/^system\.attributes\.init\.(?:bonus|total|roll\.bonus)$/,
	/^system\.spells\./,
	/^flags\.dnd5e\.(?:initiativeAlert|initiativeHalfProf|jackOfAllTrades)$/,
	...(game.settings.get("dnd5e", "rulesVersion") === "legacy" ? [/^flags\.dnd5e\.remarkableAthlete$/] : []),
];

const escape = text => String(text ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const refOf = item => item.flags?.[LEDGER]?.entity;

const plutonium = game.modules.get("plutonium");
const tools = plutonium?.api?.importer;
if (!plutonium?.active || !tools?.pGetImporter || !tools.ImportOpts || typeof DataLoader === "undefined" || typeof UrlUtil === "undefined") {
	return ui.notifications.error(`${TITLE}: this macro needs the module Plutonium. Install it, turn it on in this world, and run the macro again.`);
}

// Which character?
const actors = game.actors.filter(a => a.type === "character" && a.isOwner && a.items.some(refOf));
if (!actors.length) {
	return ui.notifications.error(`${TITLE}: no character here comes from a new file of the app. `
		+ `Export the character again, and import that file with "Import Data".`);
}
let chosen = actors.find(a => a === actor) ?? actors[0];
if (actors.length > 1) {
	const options = actors.map(a => `<option value="${escape(a.id)}"${a === chosen ? " selected" : ""}>${escape(a.name)}</option>`).join("");
	const id = await foundry.applications.api.DialogV2.prompt({
		window: {title: TITLE},
		content: `<label>Character <select name="actor">${options}</select></label>`,
		ok: {label: "Complete with Plutonium", callback: (event, button) => button.form.elements.actor.value},
	});
	if (!id) return;
	chosen = game.actors.get(id);
}

const importers = new Map();
async function entryOf (ref) {
	const hash = UrlUtil.URL_TO_HASH_BUILDER[ref.prop]?.(ref);
	return hash ? await DataLoader.pCacheAndGet(ref.prop, ref.source, hash, {isCopy: true, isSilent: true}) : null;
}

/** A version of an entry has the name "Entry; Version". Plutonium has it only in the entry itself. */
async function versionOf (ref) {
	const short = name => name?.split(";")[0].trim();
	if (short(ref.name) === ref.name && short(ref.raceName) === ref.raceName) return null;
	const entry = await entryOf({...ref, name: short(ref.name), ...(ref.raceName ? {raceName: short(ref.raceName)} : {})});
	if (!entry?._versions?.length || typeof DataUtil === "undefined") return entry;
	return DataUtil.proxy.getVersions(ref.prop, entry).find(version => version.name === ref.name) ?? entry;
}

/** The item that Plutonium makes of an entry, or null when it does not know the entry. */
async function fromPlutonium (ref) {
	const entry = await entryOf(ref) ?? await versionOf(ref);
	if (!entry) return null;
	if (!importers.has(ref.prop)) importers.set(ref.prop, await tools.pGetImporter({prop: ref.prop}));
	// A temporary import makes the item, but saves it nowhere.
	const summary = await importers.get(ref.prop)?.pImportEntry(entry, new tools.ImportOpts({isTemp: true}));
	return summary?.getPrimaryDocument?.()?.toObject?.() ?? null;
}

/** Whether an effect is a state for a time, such as a rage. It has a duration, or an activity of the item starts it. */
function isState (effect, activities) {
	const {value, seconds, rounds, turns} = effect.duration ?? {};
	return [value, seconds, rounds, turns].some(n => Number(n) > 0) || Object.values(activities ?? {}).some(a => a.effects?.some(e => e._id === effect._id));
}

/** The effects of an item without the changes that the numbers of the character have already. */
function effectsOf (effects, activities) {
	return (effects ?? []).map(effect => {
		if (effect.transfer === false || effect.type === "enchantment") return effect;
		// The player turns it on.
		if (isState(effect, activities)) return {...effect, disabled: true};
		// Foundry 14 has the changes in "system".
		const holder = Array.isArray(effect.system?.changes) ? effect.system : effect;
		const all = holder.changes ?? [];
		const left = all.filter(change => !TOTALS.some(total => total.test(change.key)));
		if (left.length === all.length) return effect;
		// Without the other changes, the effect stays in the list, turned off.
		if (!left.length) return {...effect, disabled: true};
		return holder === effect ? {...effect, changes: left} : {...effect, system: {...effect.system, changes: left}};
	});
}

/** Put the item of Plutonium and the values of the character together. */
function combine (mine, theirs) {
	const stuff = STUFF.includes(mine.type);
	const out = {
		...mine, img: theirs.img || mine.img, effects: effectsOf(theirs.effects, theirs.system.activities),
		flags: {...theirs.flags, ...mine.flags},
		_stats: {...mine._stats, compendiumSource: theirs._stats?.compendiumSource ?? null},
	};
	const uses = mine.system.uses?.max ? mine.system.uses : null;
	const sameKind = mine.type === theirs.type || (stuff && STUFF.includes(theirs.type) && !(uses && theirs.type === "loot"));
	if (sameKind) {
		out.type = theirs.type;
		out.system = {...theirs.system};
		for (const field of OWN[stuff ? "stuff" : mine.type] ?? []) if (mine.system[field] !== undefined) out.system[field] = mine.system[field];
		if (uses) out.system.uses = uses;
		// Plutonium wears each thing that it knows as gear, such as a tinderbox.
		if (stuff && mine.system.equipped === undefined && "equipped" in out.system) out.system.equipped = false;
	} else {
		// Such as a bag that Plutonium has as gear: its contents must stay in it.
		out.system = {...mine.system, description: theirs.system.description, source: theirs.system.source};
		out.effects = mine.effects;
	}
	const {notes, weight} = mine.flags[LEDGER];
	if (weight !== undefined) out.system.weight = mine.system.weight;
	if (notes) {
		const ownText = String(notes).split("\n").map(line => `<p>${escape(line)}</p>`).join("");
		out.system.description = {...out.system.description, value: `${ownText}${out.system.description?.value ?? ""}`};
	}
	return out;
}

const data = chosen.toObject();
const missing = [];
const bar = ui.notifications.info(`${TITLE}: Plutonium completes ${escape(chosen.name)}.`, {progress: true});
let done = 0;
for (const [i, item] of data.items.entries()) {
	const ref = refOf(item);
	if (ref) {
		let theirs = null;
		try {
			theirs = await fromPlutonium(ref);
		} catch (error) {
			console.error(`${TITLE}: ${item.name}`, error);
		}
		if (theirs) {
			data.items[i] = combine(item, theirs);
			++done;
		} else missing.push(item.name);
	}
	bar?.update?.({pct: (i + 1) / data.items.length});
}
if (!done) return ui.notifications.error(`${TITLE}: Plutonium found none of the entries. The character did not change.`);

// One step for all items. When it fails, the character stays as it was.
await chosen.importFromJSON(JSON.stringify(data));
if (missing.length) {
	console.warn(`${TITLE}: not found in Plutonium:`, missing);
	const names = `${escape(missing.slice(0, 10).join(", "))}${missing.length > 10 ? ", ..." : ""}`;
	ui.notifications.warn(`${TITLE}: ${done} entries are complete. These stay as they were: ${names}`, {permanent: true});
} else ui.notifications.info(`${TITLE}: all ${done} entries are complete.`);
