// The sheet of a character that has an invented text at one place: in a feature of its class, a feat, a trait of its
// species or an option. The same sentence must count at each of them.
import {runKeeper} from "./keeper.mjs";

export const RULESETS = ["2014", "2024"];
/** The abilities give the modifiers str +1, dex +2, con +0, int +3, wis -1, cha +4. The proficiency bonus is 3. */
export const SCORES = {abilities: {method: "manual", base: {str: 12, dex: 14, con: 10, int: 16, wis: 8, cha: 18}}};
export const sheetOf = ({char = {}, ...opts}) => runKeeper({...opts, char: {...SCORES, ...char}}).sheet;
export const ofFeature = (text, opts = {}) => sheetOf({features: [[text].flat()], ...opts});
/** The sheet of a character that takes a feat with this text. */
export function ofFeat (text, {ruleset, feat = {}, ...opts} = {}) {
	return sheetOf({
		ruleset, ...opts, change: data => data.feat.push({name: "Gift", source: "HB", ...(ruleset === "2014" ? {} : {category: "G"}), entries: [text].flat(), ...feat}), char: {pools: {"extra:feats": ["gift|hb"]}, ...opts.char},
	});
}
export const ofTrait = (text, opts = {}) => sheetOf({species: {entries: [{type: "entries", name: "Trait", entries: [text].flat()}]}, ...opts});
/** The sheet of a character with an option that the DM gives. */
export function ofOption (text, {ruleset, option = {}, ...opts} = {}) {
	return sheetOf({
		ruleset, ...opts, change: data => data.optionalfeature.push({name: "Pick", source: "HB", featureType: ["EI"], entries: [text].flat(), ...option}), char: {pools: {"extra:options": ["pick|hb"]}, ...opts.char},
	});
}
export const EVERYWHERE = {ofFeature, ofFeat, ofTrait, ofOption};
