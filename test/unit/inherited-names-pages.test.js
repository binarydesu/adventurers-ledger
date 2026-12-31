// A name such as "constructor" that every object has, as a code of homebrew: in the Foundry export, in the PDFs and on the pages.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {createServer} from "vite";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {buildMonsterStat} from "../../server/data/monster-stat.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {FIELDS, templateFields} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {newCharacter} from "../../shared/character.js";
import {activePills, cycleValue} from "../../client/src/lib/filter-logic.js";
import {t} from "../../client/src/i18n/index.js";

const NAMES = ["constructor", "toString", "valueOf", "__proto__", "hasOwnProperty"];
/** What a text looks like when it has a function or a plain object in the place of a word. */
const NO_WORD = /native code|function|\[object/;

const oddSpell = code => ({name: `Odd ${code}`, source: "TST", level: 1, school: code, time: [{number: 1, unit: code}], range: {type: "point", distance: {type: "feet", amount: 30}}, components: {v: true}, duration: [{type: "timed", duration: {type: code, amount: 2}}], entries: ["Test."]});
const oddItem = (code, more) => ({name: `Odd ${code}`, source: "TST", type: code, rarity: "none", property: [code], entries: ["Test."], ...more});

let bundle, vite, page;
before(async () => {
	bundle = (await fixtureIndex()).res.json;
	// The pages are JSX, so Vite reads them. The app around them is a stand-in with the data and a 5etools site.
	const app = {name: "test-app", enforce: "pre", load: id => (id.endsWith("/src/lib/app.jsx") ? "export const useApp = () => globalThis.testApp;" : null)};
	const root = path.resolve(import.meta.dirname, "../../client");
	vite = await createServer({root, configFile: path.join(root, "vite.config.js"), plugins: [app], server: {middlewareMode: true, watch: null, hmr: false, ws: false}, optimizeDeps: {noDiscovery: true, include: []}, appType: "custom", logLevel: "error"});
	page = file => vite.ssrLoadModule(`/src/${file}`);
});
after(async () => {
	delete globalThis.testApp;
	await vite?.close();
});

/** A wizard with odd spells, odd items and an odd size, and what the sheet makes of it. */
function odd (code) {
	const data = JSON.parse(bundle);
	data.race.push({name: "Oddling", source: "TST", size: [code], speed: 30, entries: []});
	data.spell.push(oddSpell(code));
	data.item.push(oddItem(code, {name: "Odd Ring", charges: 3}));
	data.baseitem.push(oddItem(code, {name: "Odd Blade", weapon: true, weaponCategory: "simple", dmg1: "1d6", dmgType: code}));
	const idx = createIndex(data);
	const char = {...newCharacter({ruleset: "2024", name: "A"}), species: {key: "oddling|tst"}, levels: [{class: "fighter|tst", hp: null}], inventory: ["odd ring", "odd blade"].map((name, i) => ({id: `i${i}`, ref: `${name}|tst`, qty: 1, equipped: true, attuned: true}))};
	const result = evaluate(char, idx);
	const key = `odd ${code}|tst`.toLowerCase();
	result.sheet.spellcasting.other.push({key, kind: "known", origin: {name: "Test"}});
	result.sheet.proficiencies.armor.push(code);
	return {char, result, idx, key};
}

test("the Foundry export has only words of Foundry for them", () => {
	for (const code of NAMES) {
		const {char, result, idx} = odd(code);
		const actor = exportFoundryActor(char, result, idx);
		// A function would be missing in the JSON, so the check looks at the object itself.
		const walk = (node, at) => {
			assert.notEqual(typeof node, "function", `${code}: ${at}`);
			if (node && typeof node === "object") {
				assert.ok(Array.isArray(node) || Object.getPrototypeOf(node) === Object.prototype, `${code}: ${at}`);
				for (const [k, v] of Object.entries(node)) walk(v, `${at}.${k}`);
			}
		};
		walk(actor, "actor");
		const system = name => actor.items.find(i => i.name === name).system;
		const spell = system(`Odd ${code}`);
		assert.deepEqual([spell.school, spell.activation.type, spell.duration.units], ["evo", "special", "spec"], code);
		assert.deepEqual([system("Odd Ring").type.value, system("Odd Blade").properties, actor.system.traits.size], ["trinket", [], "med"], code);
	}
});

test("the PDFs have the code itself, or nothing", async () => {
	const form = await readPdfForm(makeFieldsPdf(templateFields()));
	for (const code of NAMES) {
		const parts = {...odd(code), t};
		assert.doesNotMatch(Buffer.from(buildSheetPdf(parts)).toString("latin1"), NO_WORD, code);
		const {values} = officialSheetValues({...parts, form});
		for (const [field, value] of Object.entries(values)) assert.doesNotMatch(String(value?.text ?? value), NO_WORD, `${code}: ${field}`);
		assert.equal(values[FIELDS.size].text, code.length > 10 ? `${code.slice(0, 9)}…` : code);
	}
});

test("a stat block names an unknown size by its code", () => {
	for (const code of NAMES) assert.equal(buildMonsterStat({name: "Odd", source: "TST", size: [code, "S"]}, "odd|tst").size, `${code} or Small`);
});

test("the lists and the details show the code itself", async () => {
	const [list, view, format] = await Promise.all(["components/FilterList.jsx", "components/EntityView.jsx", "lib/format.js"].map(page));
	const text = row => JSON.stringify([row.values, row.sort, Object.values(row.cells).map(c => (typeof c === "object" ? renderToStaticMarkup(c) : String(c)))]);
	for (const code of NAMES) {
		const spell = oddSpell(code);
		const item = oddItem(code);
		const feat = {name: "Odd", source: "TST", category: code, prerequisite: [{ability: [{[code === "__proto__" ? "str" : code]: 13}]}], entries: []};
		const option = {name: "Odd", source: "TST", featureType: [code], entries: []};
		for (const row of [list.spellRow(spell, "a"), list.itemRow(item, "a"), list.featRow(feat, "a"), list.optionalFeatureRow(option, "a")]) assert.doesNotMatch(text(row), NO_WORD, code);
		assert.equal(list.spellRow(spell, "a").sort.time, 1e8, code);
		assert.deepEqual([list.itemTypeLabel(item), list.featRow(feat, "a").cells.category, list.optionalFeatureRow(option, "a").cells.type], [code, code, code]);
		assert.equal(format.spellLevelSchool(spell), `1st-level ${code.toLowerCase()}`);
		const background = {feats: [{anyFromCategory: {category: [code], count: 1}}]};
		for (const [kind, entity] of [["spell", spell], ["item", item], ["feat", feat], ["background", background]]) assert.doesNotMatch(JSON.stringify(view.entityFacts(kind, entity, key => key)), NO_WORD, `${code}: ${kind}`);
	}
});

test("an unknown tag in a text is only its text", async () => {
	const {RenderString} = await page("components/Entries.jsx");
	globalThis.testApp = {idx: createIndex(JSON.parse(bundle)), session: {fivetoolsUrl: "https://tools.example/"}, setPopover: () => {}};
	const html = str => renderToStaticMarkup(createElement(RenderString, {str}));
	assert.match(html("{@creature Goblin}"), /^<a href="https:\/\/tools\.example\/bestiary\.html#goblin_mm"/);
	for (const code of NAMES) assert.equal(html(`{@${code} Goblin}`), "<span>Goblin</span>", code);
});

test("a filter for a value with such a name is off until the player picks it", () => {
	const filters = [{id: "school", label: "School", options: NAMES.map(value => ({value, label: value}))}];
	assert.deepEqual(activePills(filters, {}), []);
	const state = cycleValue({}, "school", "constructor");
	assert.deepEqual(activePills(filters, state).map(p => [p.value, p.state]), [["constructor", "in"]]);
	assert.deepEqual(activePills(filters, cycleValue(state, "school", "constructor")).map(p => p.state), ["out"]);
});
