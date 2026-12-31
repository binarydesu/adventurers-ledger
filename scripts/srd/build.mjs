// Writes the free rules (SRD 5.1 and SRD 5.2, CC BY 4.0) to client/demo/srd, in the 5etools format. The demo of the
// hosted edition uses them. The rules come from the data of Open5e, so this script needs a copy of its repository:
//   git clone https://github.com/open5e/open5e-api
//   node scripts/srd/build.mjs open5e-api
// See docs/DEVELOPING.md. The result is in the repository, so nobody needs this script to build the app.
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readEdition} from "./open5e.mjs";
import {makeMarks} from "./marks.mjs";
import {spellsOf} from "./spells.mjs";
import {gearOfEdition} from "./gear.mjs";
import {magicOfEdition} from "./magic-items.mjs";
import {monstersOf} from "./monsters.mjs";
import {classesOf} from "./classes.mjs";
import {optionsOf} from "./class-options.mjs";
import {gearTools} from "./starting-equipment.mjs";
import {speciesOf} from "./species.mjs";
import {backgroundsOf, featsOf} from "./origins.mjs";
import {glossaryOf} from "./glossary.mjs";
import {tableBooks} from "./tables.mjs";

/** The state of github.com/open5e/open5e-api that the files in the repository come from. */
const COMMIT = "50dbe59810ddfeed79b74ee8b434f57202f09ef5";
const TARGET = fileURLToPath(new URL("../../client/demo/srd/", import.meta.url));

/** Everything of one version, by the name of the list in the 5etools data. `older` is the version before it. */
function convert (edition, older) {
	const mark = makeMarks(edition, edition.rows("Spell").map(row => row.name));
	const gear = gearOfEdition(edition, mark);
	const tools = gearTools(edition, [...gear.baseitem, ...gear.item, ...gear.itemGroup]);
	const magic = magicOfEdition(edition, mark, gear.baseitem);
	const optionalfeature = optionsOf(edition, mark);
	return {
		classes: classesOf(edition, mark, tools, optionalfeature), optionalfeature, spell: spellsOf(edition, mark), monster: monstersOf(edition, mark, older),
		...speciesOf(edition, mark), background: backgroundsOf(edition, mark, tools), feat: featsOf(edition, mark), ...glossaryOf(edition, mark),
		baseitem: gear.baseitem, item: [...gear.item, ...magic.item], itemGroup: [...gear.itemGroup, ...magic.itemGroup], magicvariant: magic.magicvariant,
	};
}

/** The lists where the app shows an entry only for its version of the rules. */
const OF_ONE_VERSION = [
	"optionalfeature", "spell", "monster", "race", "subrace", "background", "feat", "baseitem", "item", "itemGroup", "magicvariant", "language",
	"condition", "status", "disease", "action", "sense", "skill",
];
/** Lists where the older entry names the newer one with the same name. */
const WITH_REPRINTS = ["spell", "monster", "race", "background", "feat", "item"];

/** Marks the entries with their version, and the older ones with their new print. */
function linkVersions (old, now, [oldEdition, newEdition]) {
	const marked = (list, {edition}) => list.map(({name, source, ...entry}) => ({...(name ? {name} : {}), source, edition, ...entry}));
	for (const prop of OF_ONE_VERSION) {
		old[prop] = marked(old[prop], oldEdition);
		now[prop] = marked(now[prop], newEdition);
	}
	for (const prop of WITH_REPRINTS) {
		const newer = new Map(now[prop].map(entry => [entry.name, `${entry.name}|${entry.source}`]));
		old[prop] = old[prop].map(entry => (newer.has(entry.name) ? {...entry, reprintedAs: [newer.get(entry.name)]} : entry));
	}
}

/** The files of the folder "data" of a 5etools copy: {"races.json": {race, subrace}, ...}. */
function filesOf (old, now, oldEdition) {
	const both = (...props) => Object.fromEntries(props.map(prop => [prop, [...old[prop], ...now[prop]]]));
	const files = {
		"races.json": both("race", "subrace"), "backgrounds.json": both("background"), "feats.json": both("feat"),
		"optionalfeatures.json": both("optionalfeature"),
		"spells/index.json": {PHB: "spells-phb.json", XPHB: "spells-xphb.json"}, "spells/spells-phb.json": {spell: old.spell},
		"spells/spells-xphb.json": {spell: now.spell},
		"items-base.json": both("baseitem", "itemProperty", "itemType", "itemMastery"), "items.json": both("item", "itemGroup"),
		"magicvariants.json": both("magicvariant"),
		"languages.json": both("language"), "conditionsdiseases.json": both("condition", "status", "disease"), "actions.json": both("action"),
		"skills.json": both("skill"), "senses.json": both("sense"),
		"bestiary/index.json": {MM: "bestiary-mm.json", XMM: "bestiary-xmm.json"}, "bestiary/bestiary-mm.json": {monster: old.monster},
		"bestiary/bestiary-xmm.json": {monster: now.monster},
		"class/index.json": Object.fromEntries(Object.keys(now.classes).map(id => [id, `class-${id}.json`])),
	};
	for (const [id, lists] of Object.entries(now.classes)) files[`class/class-${id}.json`] = Object.fromEntries(Object.entries(lists).map(
		([prop, list]) => [prop, [...old.classes[id][prop], ...list]]
	));
	for (const [name, book] of Object.entries(tableBooks(oldEdition))) files[`book/${name}.json`] = book;
	return files;
}

/** One entry in each line, so that a change is easy to see. */
function textOf (data) {
	const lists = Object.entries(data).map(
		([prop, value]) => `${JSON.stringify(prop)}: ${Array.isArray(value) ? `[\n${value.map(entry => JSON.stringify(entry)).join(",\n")}\n]` : JSON.stringify(value)}`
	);
	return `{\n${lists.join(",\n")}\n}\n`;
}

async function main (root) {
	if (!root) throw new Error("Usage: node scripts/srd/build.mjs <copy of github.com/open5e/open5e-api>");
	const commit = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {encoding: "utf8"}).trim();
	if (commit !== COMMIT) console.warn(
		`This copy is at ${commit}. The files in the repository come from ${COMMIT}. Check the changes, and then change COMMIT in this script.`
	);
	const [oldEdition, newEdition] = [await readEdition(root, "2014"), await readEdition(root, "2024")];
	const old = convert(oldEdition);
	const now = convert(newEdition, oldEdition);
	linkVersions(old, now, [oldEdition, newEdition]);
	const files = filesOf(old, now, oldEdition);
	for (const [name, data] of Object.entries(files)) {
		await fs.mkdir(path.dirname(path.join(TARGET, name)), {recursive: true});
		await fs.writeFile(path.join(TARGET, name), textOf(data));
	}
	console.log(`${Object.keys(files).length} files in ${path.relative(process.cwd(), TARGET)}`);
}

await main(process.argv[2]);
