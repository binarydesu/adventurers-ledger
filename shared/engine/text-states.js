// What a feature gives only for a time, or while something lasts: "While raging, you have resistance to bludgeoning
// damage." The sheet cannot know when that is, so the player switches such a state on and off. This module reads the
// states from the text, with the same sentences that sentence-values.js knows for lasting values. It also finds what the
// player picks for it, for example one damage type. A sentence with another form gives nothing.
import {isBrew} from "./fixed-values.js";
import {givesChosenType, tableOptions, typesToChoose} from "./state-picks.js";
import {inOneSentence, merge, readSentence} from "./state-sentence.js";
import {COUNT, NEXT_PART, OWN_STATE, SAME_TIME, plain, timeOf, usualWords, withYou, withoutLimits, withoutState} from "./state-words.js";
import {rollHint} from "./roll-hints.js";
import {rollsOf} from "./text-rolls.js";
import {canGoOn, durationIn, featureDuration} from "./durations.js";
import {MAX_DEPTH, MAX_SENTENCE, NOT_ABOUT_FEATURE, sentences} from "./feature-text.js";
import {lc, slug, stripTags} from "../util.js";

const BLOCKS = [undefined, "entries", "section", "options", "list", "item"];
const CHOICE = /\b(?:choose|chose|chosen|choice|one of the following|either|options?|based on|depend(?:s|ing) on|determined by)\b/i;
/** "You have proficiency in two skills of your choice": the builder asks for it, and the sentences behind it do not depend on it. */
const PICKS_SKILLS = /\bproficiency (?:in|with) (?:[a-z]+ ){1,4}(?:skills?|tools?|languages?|weapons?|instruments?)(?: proficienc(?:y|ies))? of your choice\b/i;
/** "You can select three of the following properties:" */
const SOME_OF = new RegExp("\\b(?:choose|select|pick|gain|have|(?:gives?|grants?) (?:the )?\\w+|up to) "
	+ `(?:up to )?(?:${COUNT}|four) of (?:the following|these)\\b`, "i");
/** "A creature of your choice gains the following benefits:": all of them count. */
const ALL_OF = /\b(?:gains?|have|has|gets?|receives?) the following (?:benefits|effects|properties)\b/i;
const ONE_OF = /\b(?:choose|gain|suffer|(?:gives?|grants?) \w+) (?:one of the following|the benefit from the following)\b/i;
/** The stages of a curse do not count together. */
const STAGE = /^stage \d/i;
const refOf = entry => [entry.classFeature, entry.subclassFeature].find(ref => typeof ref === "string") || null;
const nameOf = entry => stripTags(String(entry.name || refOf(entry)?.split("|")[0] || "")).replace(/[.:]\s*$/, "").trim();

export const BOLD_NAME = /^\{@b(?:old)? ([^{}]{2,60}?)[.:]?\}[.:]?\s+(?=\S)/;
/** Some texts write a named option as "{@b Celestial.} You have ...", or put it alone into a block without a name. */
function asBlock (entry, depth = 0) {
	const [start, name] = (typeof entry === "string" && BOLD_NAME.exec(entry)) || [];
	if (name) return {type: "entries", name, entries: [entry.slice(start.length)]};
	const isWrapper = entry && typeof entry === "object" && !entry.name && Array.isArray(entry.entries) && entry.entries.length === 1;
	return isWrapper && entry.entries[0] && typeof entry.entries[0] === "object" && depth < MAX_DEPTH ? asBlock(entry.entries[0], depth + 1) : entry;
}

/** "For each point you spend, you can gain one of the following benefits": each option has a switch of its own. */
const FOR_EACH = /\bfor each [^.]{3,60}, you (?:can )?(?:gain|choose) one of the following\b/i;
const MAX_LABEL = 60;
/**
 * The name of an option without a name, from its own words: "You gain a flying speed equal to your walking speed, and ..."
 * is "Flying speed equal to your walking speed".
 */
function labelFrom (text) {
	if (/^resistance to [^.]*\byour choice\b/i.test(text)) return "Resistance";
	const words = stripTags(text).replace(/\.$/, "").replace(/^you (?:gain|have|can) (?:an? )?/i, "").split(/\.(?:\s|$)|(?<=[^,;(]{12})[,;(]/)[0].trim();
	const short = words.length > MAX_LABEL ? `${words.slice(0, MAX_LABEL - 1).replace(/\s+\S*$/, "")}…` : words;
	return short.charAt(0).toUpperCase() + short.slice(1);
}
const withNames = items => items.map(text => ({type: "item", name: labelFrom(text), entries: [text]}));

/** "You have advantage on Stealth checks while you are in dim light": the player sees the condition at the roll. */
const WHILE_WORDS = /\b(?:while|as long as) [^.,]*/gi;
const isOnlyWhile = line => line.search(WHILE_WORDS) >= 0 && !timeOf(line.replace(WHILE_WORDS, ""));

const AT_REST = /\bwhen(?:ever)? you (?:finish|complete) an? ((?:short|long) (?:or (?:short|long) )?rest)\b/i;
/** The player can pick again after such a rest. */
const PICKS_AT_REST = /\b(?:choose|choice|gains?|chosen|pick)\b/i;

/** The words that can name the state of another feature: "while in your Starry Form", "when you assume your Form of Dread" */
const NAMES_STATE = /\b((?:while|during|until|as long as|duration of|if you are|when(?:ever)? you (?:use|activate|enter|assume|manifest|take on|transform)|transformed using)\b[^.;]{3,90})/i;

/** "Whenever you assume your Martial Form, you can expend an additional 3 Focus Points to gain": such values have a switch of their own. */
const PAYS_MORE = /\byou can (?:expend|spend) (?:an additional|another) [a-z0-9]+ [a-z ]{3,30}? to gain\b/i;

/** "While Bloodied, you have Advantage on attack rolls." */
const LEADING = /^((?:while|when|whenever|if|as long as|once|during|in|against) [^,]{3,120}), (?=your?\b)/i;
/** From such words on, the text is about something that the player starts or uses up. */
const STARTS_USE = /\b(?:as an? (?:[a-z]+ )?(?:action|reaction)|(?:use|take|using) (?:an?|your|this) (?:[a-z]+ )?(?:action|reaction)|expend(?:ing)?|spend(?:ing)?)\b|\b(?:while|when|if|until|unless|once|choose)\b/i;
/** Such words in front of a value say that it does not always count. */
const REPEATS = /\b(?:for each|each time|for the next)\b/i;
/** Behind such words, the time of an effect starts at once. */
const FOR_THE_NEXT = /\bfor the next (?:minute|hour|round)\b/i;
/** A paragraph that starts so goes on with the effect of the one before it. */
const GOES_ON = /^(?:additionally|in addition)\b/i;
/** Behind a list, for what is in the list. */
const EFFECT_LASTS = /^(?:this|the|these) (?:effects?|benefits?|bonus(?:es)?) lasts?\b/i;
/** Such a part of an item counts as long as the character has the item, whatever a use of it before that part gives. */
const ALWAYS_COUNTS = /^(?:curse|flaw|drawback|side effect)s?$/i;
const ACTS = /\b(?:as an? (?:bonus |magic )?action|(?:use|take) (?:an?|your|the) (?:bonus |magic )?action to)\b/i;
/** The next sentence says how often the one before it counts: "You have Advantage on Arcana checks. You can use this feature twice, ..." */
const COUNTS_USES = /^you can use this (?:feature|trait|benefit|ability) (?:a number of times|once|twice|\w+ times)\b/i;

/** The changes and the notes of a sentence that count only under a condition: all of them are notes. */
function onlyWhen ({changes, notes}, when) {
	const start = when.charAt(0).toLowerCase() + when.slice(1);
	const ofMode = kind => {
		const targets = changes.filter(({mode}) => mode === kind).map(({target}) => target);
		return targets.length ? [{targets, kind, condition: start}] : [];
	};
	const withStart = notes.map(note => ({...note, condition: [note.condition, start].filter(Boolean).join(", ")}));
	return {changes: [], notes: [...ofMode("advantage"), ...ofMode("disadvantage"), ...withStart]};
}

class Reader {
	constructor ({name, entries, names, inner, isClass, isActive, readMore}) {
		Object.assign(this, {name, entries, names, inner, isClass, isActive, readMore});
		this.found = new Map(); // name of the state -> {name, values, options, ends, rests, lasts}
		this.always = {changes: [], notes: []}; // the rolls that the text changes without a state
		this.isMany = false; // several options can count at the same time
		this.types = null; // the damage types of which the text lets the player choose one before it names the resistance
	}

	/** The state that a sentence names: the rage, or another feature of the character. null for the one of this feature. */
	#stateIn (sentence) {
		if (PAYS_MORE.test(sentence)) return null;
		if (/\brag(?:e|ing)\b/i.test(sentence) && this.names.includes("Rage")) return "Rage";
		const [, words] = NAMES_STATE.exec(withoutLimits(sentence)) || [];
		return (words && this.names.find(name => name !== this.name && !/^wild shape$/i.test(name) && name.length > 4 && words.includes(name))) || null;
	}

	#stateOf (name) {
		if (!this.found.has(name)) this.found.set(name, {name, values: {}, options: new Map(), ends: null, rests: null, lasts: null});
		return this.found.get(name);
	}

	#add ({values, options}, at) {
		const state = this.#stateOf(at.of || this.name);
		if (at.time === "long" || !state.ends) state.ends = at.time;
		if (at.rests) state.rests = at.rests;
		if (!at.of) state.lasts ??= at.lasts;
		const pick = ({value, label, values: more}) => {
			const option = state.options.get(value) || {value, label, values: {}};
			state.options.set(value, {...option, values: merge(option.values, more)});
		};
		if (options && at.option) {
			for (const option of options) pick({...option, value: `${at.option.value}-${option.value}`, label: `${at.option.label}: ${option.label}`});
		} else if (options) options.forEach(pick);
		else if (at.option) {
			// The player also sees the options that change nothing on the sheet.
			for (const {value, label} of at.option.all) pick({value, label, values: {}});
			pick({value: at.option.value, label: at.option.label, values});
		}
		else merge(state.values, values);
	}

	#readLine (line, at, next = "") {
		if (line.length > MAX_SENTENCE) return;
		const {text, isInState} = withoutState(usualWords(line, at));
		// "During that time" is the time that a sentence before it gave.
		const time = SAME_TIME.test(line) && at.time !== "turn" ? at.time || timeOf(line) : timeOf(line);
		if (/\bwild shape\b/i.test(line)) { // the sheet has its own values for a form
			if (ACTS.test(line)) at.isForm = true;
			return;
		}
		const named = this.#stateIn(line);
		this.#readRest(line, at);
		const now = {...at, time: time || at.time, of: named || at.of, lasts: durationIn(line)};
		const inTable = this.isClass ? tableOptions(text, this.entries) : [];
		if (inTable.length) {
			this.#add({values: null, options: inTable}, {...now, time: null});
			return;
		}
		const chosen = this.types && givesChosenType(text) ? {values: null, options: this.types} : null;
		const isCounted = isInState || SAME_TIME.test(line) || at.time || at.rests || (at.option && this.isClass) || chosen;
		const found = isCounted && now.time !== "turn" ? chosen || readSentence(text, this.readMore) : null;
		if (found) {
			this.#add(found, {...now, time: now.time || (isInState ? "short" : null)});
			if (/\bone of the following\b/i.test(line)) at.isChoice = true;
			return;
		}
		const isElsewhere = at.time || at.rests || at.option || at.acts || at.isForm || at.isBrew || named;
		const known = this.always.changes.length + this.always.notes.length;
		if (!isElsewhere && !isInState && !time) this.#readRolls(line, {isCounted: COUNTS_USES.test(next)});
		else if (!isElsewhere && isOnlyWhile(line)) this.#readRolls(line, {onlyNotes: true});
		// "If you fail a saving throw while you're raging, you can reroll it": no value of the rage, so the player has to know it.
		else if (named) this.#readRolls(line, {onlyNotes: true, onlyWithCondition: true});
		if (known === this.always.changes.length + this.always.notes.length) this.#readHint(line, at);
		if (ACTS.test(line)) at.acts = true;
		if (time) {
			if (!at.time && FOR_THE_NEXT.test(line)) at.nextAt = at.depth;
			at.time = time;
		}
		if (named) at.of = named;
		if (CHOICE.test(line.replace(PICKS_SKILLS, ""))) at.isChoice = true;
		if (this.readMore && ALL_OF.test(line)) at.isChoice = false;
		at.isOne = ONE_OF.test(line);
		if (FOR_EACH.test(line)) this.isMany = true;
		at.isSome = SOME_OF.test(line) || /^(?:if|based on|depending on)\b.*:$/i.test(line);
		this.types = typesToChoose(line) || this.types;
	}

	/** What counts only for a moment. Of several options, nobody knows which one counts. */
	#readHint (line, at) {
		const note = this.isActive || at.isBrew || at.option || at.isChoice ? null : rollHint(line);
		if (note) this.always.notes.push(note);
	}

	/** What counts all the time for a roll, or what the player has to know at a roll. */
	#readRolls (line, {onlyNotes = false, onlyWithCondition = false, isCounted = false} = {}) {
		const text = plain(line);
		const add = rolls => {
			const {changes, notes} = isCounted ? onlyWhen(rolls, "when you use this feature") : rolls;
			merge(this.always, {changes: onlyNotes ? [] : changes, notes: onlyWithCondition ? notes.filter(({condition}) => condition) : notes});
		};
		const whole = rollsOf(text);
		if (whole) {
			add(whole);
			return;
		}
		const [start = "", when = ""] = LEADING.exec(text) || [];
		const parts = text.slice(start.length).split(NEXT_PART).map(part => part.trim());
		parts.forEach((part, i) => {
			const before = parts.slice(0, i).join(", ");
			// "All creatures nearby are happy and have advantage" is not about the character.
			if (STARTS_USE.test(before) || REPEATS.test(before) || (/^(?:have|gain|are)\b/i.test(part) && !/^your?\b/i.test(before))) return;
			const rolls = rollsOf(withYou(part));
			if (rolls) add(when ? onlyWhen(rolls, when) : rolls);
		});
	}

	#readRest (line, at) {
		const [, rests] = AT_REST.exec(withoutLimits(line)) || [];
		if (rests && PICKS_AT_REST.test(line)) at.rests = ["short", "long"].filter(kind => lc(rests).includes(kind));
	}

	read (texts, at, depth = 0) {
		if (!Array.isArray(texts) || depth > MAX_DEPTH) return;
		const entries = texts.map(entry => asBlock(entry));
		const isBlock = entry => entry && typeof entry === "object" && (refOf(entry) || (BLOCKS.includes(entry.type) && entry.name));
		const all = entries.filter(isBlock).map(nameOf).filter(label => slug(label)).map(label => ({value: slug(label).slice(0, 60), label}));
		const isList = all.length > 1;
		if (this.readMore && all.filter(({label}) => STAGE.test(label)).length > 1) at.isChoice = true;
		const lasts = entries.some(entry => typeof entry === "string" && sentences(entry).some(line => EFFECT_LASTS.test(line)));
		at.depth = depth;
		at.isBrew ||= isBrew(entries.filter(entry => typeof entry === "string").flatMap(sentences));
		for (const entry of entries) {
			// "For the next hour, ..." is about its own paragraph and the list below it.
			if (at.nextAt === depth && (typeof entry === "string" ? !GOES_ON.test(entry) : isBlock(entry))) Object.assign(at, {time: null, nextAt: null});
			if (typeof entry === "string") {
				if (!depth) at.isForm = false;
				at.acts = Boolean(at.inAct); // a new paragraph is about something else, but a list belongs to the paragraph before it
				const lines = sentences(inOneSentence(entry)).flatMap(sentence => sentence.split(OWN_STATE));
				lines.forEach((line, i) => this.#readLine(line, at, lines[i + 1]));
				continue;
			}
			if (!entry || typeof entry !== "object" || NOT_ABOUT_FEATURE.includes(entry.type)) continue;
			const ref = refOf(entry);
			const hasNoNames = entry.type === "list" && (Array.isArray(entry.items) ? entry.items : []).every(item => typeof asBlock(item) === "string");
			// Only one of the options counts, so the sheet does not mix them. Of several ones, nobody knows how many.
			const isOneOf = hasNoNames && at.isOne && Boolean(at.time || at.rests);
			if ((at.isSome || at.isOne) && hasNoNames && !isOneOf) continue;
			const own = isOneOf ? withNames(entry.items) : entry.entries ?? entry.items ?? (entry.entry ? [entry.entry] : null);
			const children = ref ? this.inner(ref) : own;
			const label = nameOf(entry);
			const isOption = isList && at.isChoice && isBlock(entry) && slug(label) && !at.option;
			const inAct = !isBlock(entry) && at.acts;
			const time = ALWAYS_COUNTS.test(label) ? null : at.time || (lasts ? "short" : null);
			const inner = {...at, inAct, time, isChoice: entry.type === "options" || (at.isChoice && !isBlock(entry))};
			this.read(children, {...inner, ...(isOption ? {option: {value: slug(label).slice(0, 60), label, all}} : {})}, depth + 1);
		}
	}
}

const isEmpty = values => !Object.keys(values).length;

/** An option that has options of its own is only there as those. */
const withoutParents = options => options.filter(({value}) => !options.some(option => option.value.startsWith(`${value}-`)));

/** A state for each option, when several options can count at the same time. */
function oneForEach (state) {
	if (!state.options.length) return [state];
	return state.options.map(({label, values}) => ({...state, name: `${state.name}: ${label}`, values: {...state.values, ...values}, options: []}));
}

/**
 * The states of a feature: [{name, values, options, ends, rests, lasts}]. `name` is this feature, or the one whose state the text
 * names. `values` has the fields of `fixedValues` and `changes` with changed rolls. `options` are [{value, label, values}]
 * for what the player picks. `lasts` is a duration of durations.js, or null. `ends` is the rest that ends the state, and
 * `rests` are the rests at which the player picks.
 * `names` are the names of all features of the character. `inner(ref)` gives the entries of a feature that the text
 * names and that has no place of its own, or null. `isClass`: the feature is one of a class. Its options can change what
 * counts at once. The player of a species or a feat chooses such options in the builder. `isActive`: all of the text is about the
 * state, as for a spell or a drink. `readMore(part)` gives the values of forms that only such a text has, or null.
 */
export const readStates = (feature, options) => readLasting(feature, options).states;

/**
 * The same with what counts outside of a state: {states, always}. `always` has the `changes` and the `notes` of `rollsOf`
 * in text-rolls.js.
 */
export function readLasting ({name, entries}, {names = [], inner = () => null, isClass = false, isActive = false, readMore = null} = {}) {
	const reader = new Reader({name, entries, names, inner, isClass, isActive, readMore});
	reader.read(entries, {time: isActive ? "short" : null, of: null, rests: null, option: null, isChoice: false});
	const states = [...reader.found.values()].map(state => ({
		...state,
		options: withoutParents([...state.options.values()]),
		ends: state.rests || state.ends === "kept" ? null : state.ends,
		lasts: state.rests || state.ends !== "short" || canGoOn(entries) ? null
			: state.lasts ?? (state.name === name ? featureDuration(entries) : null),
	})).flatMap(state => (reader.isMany ? oneForEach(state) : [state])).filter(state => state.options.length || !isEmpty(state.values));
	return {states, always: reader.always};
}
