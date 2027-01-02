// Uses the rules engine without the app: it loads data in the 5etools format, makes a character and prints values of its
// sheet. docs/engine/README.md explains each step.
//
//   node scripts/engine-example.mjs [folder] [--class Fighter] [--level 5] [--ruleset 2024]
//
// Without a folder, it reads the free rules (SRD, CC BY 4.0) in client/demo.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {parseArgs} from "node:util";
import {demoRules} from "../client/demo/rules.mjs";
import en from "../client/src/i18n/en.js";
import {buildCompendium} from "../server/data/compendium.js";
import {DataLoader} from "../server/data/loader.js";
import {classKey, createIndex} from "../shared/engine/data-index.js";
import {handbookOf} from "../shared/engine/core-books.js";
import {randomCharacter} from "../shared/engine/random-character.js";
import {evaluate} from "../shared/engine/evaluate.js";

const {values, positionals} = parseArgs({
	allowPositionals: true,
	options: {class: {type: "string", default: "Fighter"}, level: {type: "string", default: "5"}, ruleset: {type: "string", default: "2024"}},
});

/** The free rules as a folder in the form of a 5etools copy. */
async function writeFreeRules () {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "engine-example-"));
	for (const [name, content] of Object.entries(demoRules())) {
		const file = path.join(root, "data", name);
		await fs.mkdir(path.dirname(file), {recursive: true});
		await fs.writeFile(file, JSON.stringify(content));
	}
	return root;
}

const dir = positionals[0] || await writeFreeRules();

// 1. Build the data bundle once. The second argument takes homebrew documents: {id, name, data}.
const built = await buildCompendium(new DataLoader({dir}), []);
if (!positionals[0]) await fs.rm(dir, {recursive: true});

// 2. Make the index. The bundle is plain JSON, so a program can also store `built.json` and load it later.
const idx = createIndex(JSON.parse(built.json));

// 3. Make a character. A document holds only decisions, here random ones.
const wanted = [...idx.classes.values()].filter(cls => cls.name.toLowerCase() === values.class.toLowerCase());
const cls = wanted.find(c => c.source === handbookOf(values.ruleset)) || wanted[0];
if (!cls) throw new Error(`No class "${values.class}" in ${dir}`);
const char = randomCharacter(idx, {ruleset: values.ruleset, classKey: classKey(cls), level: Number(values.level)});

// 4. Evaluate it. This gives every derived value.
const {sheet, pending, warnings} = evaluate(char, idx);

const text = (key, params = {}) => (en[key] || key).replace(/\{(\w+)\}/g, (all, name) => params[name] ?? all);
const signed = n => (n < 0 ? `${n}` : `+${n}`);
console.log(`${char.name}: ${sheet.species.name}, ${sheet.background.name}, level ${sheet.totalLevel} ${sheet.classes.map(c => c.name).join("/")}`);
console.log(Object.entries(sheet.scores).map(([ability, score]) => `${ability.toUpperCase()} ${score}`).join("  "));
console.log(`AC ${sheet.ac.value}  HP ${sheet.hp.max}  Initiative ${signed(sheet.initiative)}  Speed ${sheet.speed.walk} ft.`);
for (const attack of sheet.attacks) console.log(`Attack: ${attack.name} ${signed(attack.toHit)}, ${attack.damage} ${attack.damageType || ""}`);
for (const resource of sheet.resources) console.log(`Resource: ${resource.name}, ${resource.max} per ${resource.recharge || "-"}`);
console.log(`Open decisions: ${pending}`);
for (const {key, params} of warnings) console.log(`Warning: ${text(key, params)}`);
