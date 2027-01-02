// How often a character can use a feature, when only the text of the feature says it. The sentences are in the folder
// `uses`: wording.js brings them into the words of the books, and read-part.js puts their rules together. A feature gets
// nothing when another sentence of its text also limits the uses: no counter is better than a wrong one. A use can also
// cost something, such as a Focus Point. The limit counts all the same.
import {blocksOf, READING} from "./feature-text.js";
import {PICKS_SOME} from "./pick-words.js";
import {addsUses} from "./more-uses.js";
import {aboutOthers, changesOthers} from "./uses/other-features.js";
import {rechargeOf} from "./uses/phrases.js";
import {itemCharges} from "./uses/item-charges.js";
import {readPart} from "./uses/read-part.js";
import {tablePool} from "./uses/table-pools.js";
import {lc} from "../util.js";

/** "Your ancestor gives you a special trait:" says that a creature has one of the blocks below. */
const GIVES_ONE = /\b(?:an?|one) (?:[a-z]+ ){0,3}(?:trait|benefit|ability|power|feature):$/i;

/** Such a block says something about all options. */
const IS_NO_OPTION = /^(?:(?:[a-z]+ )?techniques|options|tricks|using .*|.*\b(?:dc|saving throws?))$/i;
/** The names in a box with all of them: "You learn each of the following techniques." */
function namesInBox (entries) {
	const boxes = entries.filter(entry => entry?.type === "inset" && /\beach of the following\b/i.test(entry.entries?.[0]));
	return boxes.flatMap(box => box.entries.map(entry => entry?.name)).filter(name => typeof name === "string");
}
/** "You can use each trick once": every named block has the limit `own` for itself. Null when no two of them have a name. */
function usesOfEach ({found, name: ofAll}, parts, more = []) {
	const names = [...new Set([...parts.map(({name}) => name), ...more])].filter(name => name && name !== ofAll && !IS_NO_OPTION.test(name));
	return names.length > 1 ? {parts: names.map(part => ({...found.times, recharge: rechargeOf(found.rest), part}))} : false;
}

/** The limit of a feature from its parts, as `own` of `readUses`. Two parts with a limit are clear only when each has a name. */
function ownUses (parts, named = []) {
	const all = parts.map(({name, lines}) => ({name, lines, found: readPart(lines)})).filter(p => p.found !== null);
	if (!all.length) return null;
	if (all.length === 1 && all[0].found?.isEach) return usesOfEach(all[0], parts, named);
	const ofFirst = all.filter(isOfFirstPick);
	const own = ofFirst.length ? ofFirst : all;
	// "Level 3: you regain the use of this feature when you finish a short rest" adds to the limit of the text around it.
	const isWhole = own.some(({name, found}) => !name && found && !found.isRestAlone);
	const limited = isWhole ? own.filter(({found}) => !found?.isRestAlone) : own;
	const uses = limited.map(({name: part, found}) => found && {
		...found.times,
		recharge: rechargeOf(found.rest),
		...(found.steps ? {steps: found.steps} : {}),
		...(found.isCast ? {isCast: true} : {}),
		...(found.isShared ? {isShared: true} : {}),
		...(found.isAnySpell ? {isAnySpell: true} : {}),
		...(found.minLevel ? {minLevel: found.minLevel} : {}),
		...(found.label ? {label: found.label} : {}),
		...(part && !found.isWhole ? {part} : {}),
	});
	if (limited.length === 1) return uses[0];
	// The player can have only some of several blocks: "You gain one of the following benefits of your choice."
	const isChoice = parts.some(({name, lines}) => !name && lines.some(line => PICKS_SOME.test(line) || GIVES_ONE.test(line)));
	const names = uses.map(one => one && one.part);
	return !isChoice && names.every(Boolean) && new Set(names).size === names.length ? {parts: uses} : false;
}

/** The sentence with "this feature" in the place of the name of the feature: "You can use Loud Song twice." */
function withoutName (name) {
	const plain = lc(name).replace(/ \(.*$/, "").replace(/[^a-z0-9' -]/g, ".");
	if (plain.length < 3) return line => line;
	const named = new RegExp(`\\b(us(?:e|ing)|uses? of) (?:your |the )?${plain}(?: (?:feature|ability|trait))?(?![a-z'])`, "g");
	return line => line.replace(named, "$1 this feature");
}

const SPELL = /\{@spell ([^|}]{1,80})/g;
/** A cantrip that the character knows needs no free use. */
const KNOWN_CANTRIP = /\bknow the \{@spell [^}]{1,120}\} cantrip/gi;
const spellsIn = text => [...text.replace(KNOWN_CANTRIP, "").matchAll(SPELL)].map(m => lc(m[1]));
/** The player picks an arcanum in the builder, and it has a counter there. */
const OWN_SPELL = /\byou can cast your (?!arcanum\b)[a-z]+ spell\b/;
/** What stands in this part counts only with a second pick. */
const TAKEN_AGAIN = /^if you take this trait (?:twice|multiple times)\b/;
const isOfFirstPick = ({lines}) => !lines.some(line => TAKEN_AGAIN.test(line));
const cache = new WeakMap();
const nothing = () => ({own: null, sooner: [], more: [], changes: [], each: [], spells: new Set()});
/**
 * What the text of a feature says about uses. `own` is null without a limit, false with one that is not clear, or an
 * object like in `textUses`. `sooner`, `more`, `changes` and `each` are about other features, and `spells` has the names
 * of the spells in the text.
 */
function readUses ({name: featureName, entries}) {
	if (!Array.isArray(entries)) return nothing();
	if (cache.has(entries)) return cache.get(entries);
	const found = nothing();
	const plain = withoutName(featureName);
	const parts = blocksOf(null, entries, READING.featureUses);
	const isAboutThis = line => {
		const other = aboutOthers(line);
		if (other) found[other.kind].push(other.value);
		else if (!addsUses(line) && changesOthers(line)) found.changes.push(line);
		return !other;
	};
	const uses = ownUses(parts.map(({name, lines}) => ({name, lines: lines.map(plain).filter(isAboutThis)})), namesInBox(entries));
	found.spells = new Set(parts.flatMap(part => part.raw).flatMap(spellsIn));
	// With more spells than uses, or with one that the player picks, the text does not say which spell has the free use.
	// "your surge spell" is one that the player picked before.
	const ofPart = uses?.part ? parts.filter(({name}) => name === uses.part) : parts;
	const spells = new Set(ofPart.flatMap(part => part.raw).flatMap(spellsIn)).size
		|| (parts.some(({lines}) => lines.some(line => OWN_SPELL.test(line))) ? 1 : 0);
	const isClear = spells === 1 || spells === uses?.count || (spells && uses?.isShared) || (!spells && uses?.isAnySpell);
	found.own = uses?.isCast && !isClear ? false : uses;
	cache.set(entries, found);
	return found;
}

/** Whether a line of the feature `owner` names another feature. "Metallic Breath Weapon" does not name "Breath Weapon". */
const isAbout = (line, name, owner) => (owner.includes(name) ? line.replaceAll(owner, "") : line).includes(name);

/** The recharge of the uses `one` of the feature `name`. Another feature of the class can give them back sooner. */
function soonestRest ({part, recharge}, name, all) {
	const sooner = all.flatMap(o => o.text.sooner).filter(s => s.name === name || (part && s.name === lc(part))).map(s => s.recharge);
	return [recharge, ...sooner].includes("short") ? "short" : sooner[0] || recharge;
}

const USES_IN_NAME = / \((?:\d+|(?:[a-z]+|\d+)(?: ?\/ ?| )(?:uses?|times|day|rest|short rest|long rest)\b[^)]*)\)$/i;
/** The name without a number of uses: "Loud Song (two uses)", "Loud Song (2/rest)" and "Loud Song (2)" are "Loud Song" again. */
export const withoutUses = name => name.replace(USES_IN_NAME, "");

/** The uses `one` of the feature `name`, with the higher number that another feature of the class gives. */
function grown (one, name, all) {
	const more = all.flatMap(o => o.text.more).filter(other => other.name === name);
	if (!one.count || one.steps || !more.length) return one;
	const recharge = more.at(-1).recharge || one.recharge;
	return {...one, count: Math.max(one.count, ...more.map(({count}) => count)), recharge};
}

/** Gives each option of a kind, such as every "… Rune", the number of uses that another feature names for all of them. */
function countEach (uses, byClass) {
	for (const {word, count} of [...byClass.values()].flat().flatMap(({text}) => text.each)) {
		for (const [f, one] of uses) {
			if (f.origin === "optionalfeature" && lc(f.name).endsWith(` ${word}`) && one.count < count) uses.set(f, {...one, count});
		}
	}
}

/**
 * The uses of features from their texts, as a Map from the feature to an object:
 * - The number is {count}, {pb}, {ability, min} or {levelOf}, with the name of a class or "character".
 * - `plus` and `factor` change this number. `roundUp` rounds a half up, and not down as usual. `steps` has the numbers of higher levels as [level, count].
 * - `minLevel` is the level with the first use, when the character has the feature before.
 * - `recharge` is the rest, and `spells` has the names of the spells in the text.
 * - `amount` is what a new day gives back, when it is not everything.
 * - `part` is the name of the block that has the limit, and `label` the name of the dice or the points.
 * - A feature with uses of their own in several named blocks has `parts`, with one of these objects for each.
 * - `isChanged` says that another feature changes the uses in a way that no rule reads.
 * `features` are {name, origin, classKey, entries} in the order in which the character gets them.
 */
export function textUses (features) {
	const out = new Map();
	const byClass = new Map();
	for (const f of features) {
		if (!byClass.has(f.classKey)) byClass.set(f.classKey, []);
		byClass.get(f.classKey).push({f, name: lc(f.name), text: readUses(f)});
	}
	for (const all of byClass.values()) {
		// The text of such a feature has no number, so nothing else could read it.
		for (const one of all.filter(({f, text}) => !text.own && Array.isArray(f.entries))) {
			const own = tablePool(one.f.entries, all.filter(o => o !== one).map(({f}) => f.entries)) || itemCharges(one.f.entries);
			if (own) one.text = {...one.text, own};
		}
		for (const {f, name} of all) {
			// The same feature again at a higher level: the last text counts.
			const same = all.filter(o => withoutUses(o.name) === withoutUses(name) && o.f.origin === f.origin);
			const isOfAnother = same[0].name !== name;
			const last = same.filter(o => o.text.own !== null).at(-1)?.text;
			if (!last?.own || isOfAnother) continue;
			const parts = last.own.parts || [last.own];
			const names = [name, ...parts.map(({part}) => lc(part)).filter(Boolean)];
			const isChanged = all.some(o => o.name !== name && o.text.changes.some(line => names.some(n => isAbout(line, n, o.name))));
			const withRest = parts.map(one => grown(one, name, all)).map(one => ({...one, recharge: soonestRest(one, name, all)}));
			out.set(f, {...(last.own.parts ? {parts: withRest} : withRest[0]), spells: last.spells, isChanged});
		}
	}
	countEach(out, byClass);
	return out;
}
