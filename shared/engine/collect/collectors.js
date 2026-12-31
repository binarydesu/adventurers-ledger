// The collectors of one evaluation. Each one owns one part of what a character has, and it names in its constructor the
// others that it uses. The modules for species, classes and so on get the ones that they fill by name.
import {ClassProgress} from "./class-progress.js";
import {DecisionList} from "./decision-list.js";
import {FavoredPicks} from "./favored-picks.js";
import {FeatQueue} from "./feat-queue.js";
import {Feats} from "./feats.js";
import {FeatureList} from "./feature-list.js";
import {GrantedSpells} from "./granted-spells.js";
import {Grants} from "./grants.js";
import {Increases} from "./increases.js";
import {LastingValues} from "./lasting-values.js";
import {ModePicks} from "./mode-picks.js";
import {Notes} from "./notes.js";
import {OptionPools} from "./option-pools.js";
import {OptionalFeatures} from "./optional-features.js";
import {Proficiencies} from "./proficiencies.js";

/** @param {import("./rules.js").Rules} rules */
export function createCollectors (rules) {
	// What the player sees and decides.
	const notes = new Notes();
	const decisions = new DecisionList(rules, notes);
	// What the character has.
	const classes = new ClassProgress(rules.idx);
	const features = new FeatureList({notes});
	const modes = new ModePicks({rules, classes});
	const values = new LastingValues({modes});
	const proficiencies = new Proficiencies({rules});
	const increases = new Increases({rules, decisions});
	const spells = new GrantedSpells({rules, decisions, notes, classes});
	// What reads the fields of the data and fills the ones above.
	const grants = new Grants({rules, decisions, proficiencies, values});
	const favored = new FavoredPicks({decisions, grants});
	const featQueue = new FeatQueue({rules, decisions, classes});
	const optionPools = new OptionPools();
	const filled = {rules, notes, decisions, features, increases, grants, favored, values, spells, featQueue, optionPools};
	const options = new OptionalFeatures(filled);
	const feats = new Feats(filled);
	return {
		rules, notes, decisions, classes, features, modes, values, proficiencies, increases, spells, grants, favored, featQueue, optionPools, options, feats,
	};
}
