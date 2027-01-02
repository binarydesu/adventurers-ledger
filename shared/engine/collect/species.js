// The species of a character: which entry of the data it is, and what it gives.
import {entKey, lc, SIZE_NAMES, slug} from "../../util.js";
import {settleVariant, speciesTraits, speciesVariants, variantOfOptions, withoutVariantOptions} from "../species.js";
import {addTraitPool} from "./species-traits.js";
import {chooseTraitOptions} from "./trait-choices.js";
import {ruleFor} from "../rule-differences.js";

const keyOf = ent => entKey(ent.name, ent.source);

/** Entries in the text of a species that are no trait. */
const NO_TRAITS = ["age", "alignment", "size", "languages", "speed", "creature type", "ability score increase", "ability score increases"];

/** The subrace that the player picks, or the base while it is open. */
function chooseSubrace (base, {rules, decisions}) {
	if (!base._hasSubraces) return base;
	const {idx, allowsSource} = rules;
	const id = "species:subrace";
	const subraces = (idx.subracesByBase.get(keyOf(base)) || []).filter(sub => allowsSource(sub.source));
	// The same subrace can be printed in several books (Eladrin: DMG and MTF): offer the newest print, or the stored one.
	const published = sub => idx.sourceById.get(lc(sub.source))?.published || "";
	const nameOf = sub => lc(sub._subraceName || "standard");
	const byName = new Map();
	for (const sub of subraces) {
		const other = byName.get(nameOf(sub));
		if (!other || published(sub) > published(other)) byName.set(nameOf(sub), sub);
	}
	const stored = decisions.stored(id);
	for (const sub of subraces) if (keyOf(sub) === stored) byName.set(nameOf(sub), sub);

	const options = [...byName.values()].map(sub => ({value: keyOf(sub), label: sub._subraceName || "Standard", source: sub.source}));
	const origin = {type: "species", name: base.name};
	const key = decisions.choose({id, type: "entity", kind: "subrace", labelKey: "choice.subrace", origin, options});
	return (key && idx.subraces.get(key)) || base;
}

function variantLabel ({group, required}) {
	if (group) return "choice.speciesGroup";
	return required ? "choice.speciesKind" : "choice.speciesVariant";
}

/**
 * What the versions belong to, and the versions: the ones of the subrace that the player picked, else the ones of the
 * species. A subrace without a name has the key of its species, so its versions count while the subrace is open.
 */
function versionsOf (base, race, idx) {
	const all = ent => idx.versionsByBase.get(keyOf(ent)) || [];
	const ofSubrace = all(race).filter(version => version._isOfSubrace);
	return ofSubrace.length ? {parent: race, listed: ofSubrace} : {parent: base, listed: all(base).filter(version => !version._isOfSubrace)};
}

/**
 * The variant that the player picks, as {race, versions}. Without one, `race` is the given species. While the player must
 * still pick one, it is a copy without the options that the variant decides.
 */
function chooseVariant (species, race, {rules, decisions}) {
	const {parent: base, listed} = versionsOf(species, race, rules.idx);
	const versions = listed.map(version => settleVariant(base, version));
	const variants = speciesVariants(base, versions, keyOf);
	if (!variants) return {race, versions};
	const {group, required, level, options} = variants;
	let picked = null;
	if (rules.level >= level) {
		const old = required ? variantOfOptions(base, versions, id => decisions.stored(id)) : null;
		const key = decisions.choose({
			id: "species:version", type: "entity", kind: "race", labelKey: variantLabel(variants), params: group ? {name: group} : undefined,
			origin: {type: "species", name: base.name}, options, optional: !required, fallback: old ? keyOf(old) : undefined,
		});
		picked = versions.find(version => keyOf(version) === key) || null;
	}
	const isOpen = required && !picked && race === base;
	return {race: isOpen ? withoutVariantOptions(base, versions) : picked || race, versions};
}

function chooseSize (race, origin, decisions) {
	const sizes = (race.size || ["M"]).map(String);
	if (sizes.length < 2) return sizes[0];
	const options = sizes.map(size => ({value: size, label: SIZE_NAMES[size] || size, labelKey: `size.${size}`}));
	const [size] = decisions.choose({
		id: "species:size", type: "pick", count: 1, params: {count: 1}, labelKey: "choice.size", origin, options,
	});
	return size || sizes[sizes.length - 1];
}

/**
 * A lineage picked as a spell alternative (e.g. 2024 elf "Drow") also has the other effects of the matching version entity
 * ("Elf; Drow Lineage": darkvision 120, Wood Elf speed 35).
 */
function addLineage (race, versions, {decisions, values}) {
	const picked = decisions.answered("species:spells:alt");
	const name = picked && Array.isArray(race.additionalSpells) ? race.additionalSpells[picked.value]?.name : null;
	const version = name ? versions.find(v => lc(v.name).includes(lc(name))) : null;
	if (!version) return;
	if (version.darkvision) values.addSense("darkvision", Number(version.darkvision) || 0);
	const walk = typeof version.speed === "number" ? version.speed : version.speed?.walk;
	if (typeof walk === "number") values.setWalk(Math.max(values.speed.walk, walk));
}

/**
 * Adds the species with its Decisions, and returns {species, size}. Without a species, the step of the builder is open.
 * The arguments are the collectors that it fills, see collectors.js.
 */
export function addSpecies (collectors) {
	const {rules, notes, decisions, features, values, increases, grants, spells, featQueue, optionPools, options} = collectors;
	const {char, idx, level} = rules;
	const base = char.species?.key ? idx.races.get(lc(char.species.key)) : null;
	if (!base) {
		decisions.addOpen("species");
		return {species: null, size: null};
	}
	const {race, versions} = chooseVariant(base, chooseSubrace(base, {rules, decisions}), {rules, decisions});
	const origin = {type: "species", name: race.name};
	const idPrefix = "species";
	const size = chooseSize(race, origin, decisions);
	values.setSpeeds(race.speed);
	// With the 2024 rules, species from older books lose their increases (PHB 2024, "Backgrounds and Species from Older Books").
	if (ruleFor(rules.ruleset, "abilityIncreasesFrom") === "species") increases.add(race.ability, idPrefix, origin);
	notes.addChecked(race);
	grants.add(race, idPrefix, origin);
	featQueue.addGranted(race.feats, idPrefix, origin, 1);
	spells.add(race.additionalSpells, idPrefix, origin, {level, entries: race.entries});
	// The text names the spells of all versions, and the player has not picked one yet.
	const hasOwnVersions = !race._versionOf && (race.name === base.name || versions.some(version => version._isOfSubrace));
	if (hasOwnVersions && versions.some(version => version.additionalSpells?.length)) spells.leaveTextsOf(origin);

	const traits = speciesTraits(race, idx);
	if (traits) addTraitPool({name: race.name, size, traits}, origin, {decisions, values, options});
	optionPools.open(race, idPrefix, level, origin);
	for (const ent of race.entries || []) {
		// The list of the usual traits is no trait: the ones that the player chose stand on their own.
		if (traits && /\{@optfeature |\|optionalfeatures\|/.test(JSON.stringify(ent))) continue;
		if (!ent?.name || NO_TRAITS.includes(lc(ent.name))) continue;
		const ref = {prop: "raceFeature", raceName: race.name, raceSource: race.source};
		features.add({name: ent.name, source: race.source, entries: ent.entries}, origin, {speciesTrait: true, ref});
		values.addTraitText(ent, race);
		// The data of homebrew can leave the fields for proficiencies empty.
		grants.addFromText({name: ent.name, entries: ent.entries}, `species:text:${slug(ent.name)}`, origin, null, race);
		const about = {idPrefix: "species", source: race.source, flags: {speciesTrait: true}};
		chooseTraitOptions(ent, origin, about, {rules, decisions, features, values});
	}
	if (race === base) addLineage(race, versions, {decisions, values});
	return {species: race, size};
}
