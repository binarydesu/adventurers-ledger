// The favored enemies and terrains of a character: their Decisions, the languages that come with them, and the notes for the
// rolls. favored.js reads the texts.
import {displayName, slug} from "../../util.js";
import {FAVORED, favoredOf, HUMANOIDS} from "../favored.js";

const LABELS = {enemy: "choice.favoredEnemy", terrain: "choice.favoredTerrain"};
const optionOf = name => ({value: slug(name), label: displayName(name)});

export class FavoredPicks {
	constructor ({decisions, grants}) {
		Object.assign(this, {decisions, grants});
		this.options = {}; // the options of the first feature, for "one additional favored enemy"
		this.has = Object.fromEntries(FAVORED.map(of => [of, []])); // the names that the character has
		this.uses = []; // {name, use} of the features that say what the favored ones are good for
	}

	/** Adds what a feature gives. Its `picked` gets the names, for the sheet. */
	add (feature, idPrefix, origin) {
		const {picks, names, uses} = favoredOf(feature);
		const own = names.map(({of, name}) => this.#gain(of, displayName(name)));
		picks.forEach((pick, i) => own.push(...this.#choose(pick, `${idPrefix}:favored${i}`, origin)));
		if (own.length) feature.picked = own;
		this.uses.push(...uses.map(use => ({name: feature.name, use})));
	}

	#gain (of, label) {
		this.has[of].push(label);
		return label;
	}

	/** Without a first feature, such as after another feature took its place, there is nothing to add to. */
	#choose ({of, count, names, language}, id, origin) {
		if (names) this.options[of] = names.map(optionOf);
		const options = (this.options[of] || []).filter(({value, label}) => value === slug(HUMANOIDS) || !this.has[of].includes(label));
		if (!options.length) return [];
		const picked = this.decisions.choose({id, type: "pick", labelKey: LABELS[of], params: {count}, count, options, origin});
		// Not every enemy has a language, so this Decision is never open.
		if (language) this.grants.addProficiencies("language", [{any: count}], `${id}:language`, origin, {optional: true});
		return options.filter(({value}) => picked.includes(value)).map(({label}) => this.#gain(of, label));
	}

	/** The notes for the rolls, see text-rolls.js: `others`, and the ones about the favored ones, which name them. */
	withNotes (others) {
		const own = this.uses.filter(({use}) => this.has[use.of].length).map(({name, use: {of, targets, kind, when}}) => (
			{name, targets, kind, condition: `${when} ${this.has[of].map(label => label.toLowerCase()).join(", ")}`}
		));
		const isTold = ({name, condition}) => /\bfavored enem/i.test(condition || "") && own.some(note => note.name === name);
		return [...own, ...others.filter(note => !isTold(note))];
	}
}
