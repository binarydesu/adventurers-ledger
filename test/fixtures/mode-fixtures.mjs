// An invented class whose subclass has a Mode: a feature with models of an armor. The texts are made up, and only their
// form counts. The names of the class and of two features are those of FEATURE_MODES in shared/engine/curated.js.
const CLS = "Artificer";
const REST = "and you regain all expended uses when you finish a long rest";
const block = (name, ...entries) => ({type: "entries", name, entries});
const list = (...items) => ({type: "list", style: "list-hang-notitle", items});

/**
 * {class, classFeature, subclass, subclassFeature} for a source. `form` says how the data writes the models: "refs" as
 * features of their own, or "blocks" as named blocks. The models are "Bulwark" and "Shade", with `more` behind each name.
 */
export function modeData (source, {form = "refs", more = "", speed = 5} = {}) {
	const [bulwark, shade] = [`Bulwark${more}`, `Shade${more}`];
	const ref = (name, level = 1) => ({type: "refSubclassFeature", subclassFeature: `${name}|${CLS}|${source}|Plater|${source}|${level}`});
	const place = {source, className: CLS, classSource: source};
	const feature = (name, level, ...entries) => ({name, ...place, subclassShortName: "Plater", subclassSource: source, level, entries});
	const field = feature("Shove Field", 1, `As a bonus action, you push a creature. You can use this bonus action twice, ${REST}.`);
	const steps = feature("Quick Steps", 1, `Your walking speed increases by ${speed} feet.`);
	const later = {
		[bulwark]: ["As a reaction, you pull a creature.", `You can use this reaction a number of times equal to your proficiency bonus, ${REST}.`],
		[shade]: ["You have resistance to cold damage.", `As a bonus action, you vanish. You can do so three times, ${REST}.`],
	};
	const pick = ["You can change your armor. When you do so, choose one of the following models.", "You can change the model when you finish a short or long rest."];
	const model = form === "refs"
		? [feature("Armor Model", 1, ...pick, ref(bulwark), ref(shade)), feature(bulwark, 1, "It has this:", block(field.name, ...field.entries)), feature(shade, 1, "It has this:", block(steps.name, ...steps.entries))]
		: [feature("Armor Model", 1, ...pick, {type: "entries", entries: [block(bulwark, "It has this:", list(ref(field.name))), block(shade, "It has this:", list(ref(steps.name)))]}), field, steps];
	const perfected = form === "refs"
		? [feature("Perfected Armor", 5, "Your armor gains more, based on its model.", ...Object.entries(later).map(([name, texts]) => block(name, ...texts)))]
		: [feature("Perfected Armor", 5, "Your armor gains more, based on its model.", ref(bulwark, 5), ref(shade, 5)), ...Object.entries(later).map(([name, texts]) => feature(name, 5, ...texts))];
	return {
		class: [{name: CLS, source, hd: {number: 1, faces: 8}, proficiency: ["con", "int"], startingProficiencies: {}, classFeatures: [1, 5].map(n => ({classFeature: `Path|${CLS}|${source}|${n}`, gainSubclassFeature: true}))}],
		classFeature: [1, 5].map(level => ({name: "Path", ...place, level, entries: []})),
		subclass: [{name: "Plater", shortName: "Plater", ...place, subclassFeatures: [`Plater|${CLS}|${source}|Plater|${source}|1`, `Perfected Armor|${CLS}|${source}|Plater|${source}|5`]}],
		subclassFeature: [feature("Plater", 1, "You wear plates.", ref("Armor Model")), ...model, ...perfected],
	};
}

/** What a character of this class needs. `level` is the level of the class. */
export const modeCharacter = (source, level = 1) => {
	const key = `${CLS}|${source}`.toLowerCase();
	return {levels: Array.from({length: level}, () => ({class: key, hp: null})), subclasses: {[key]: `${key}|plater|${source.toLowerCase()}`}};
};

/** The id of the Mode in the play state. */
export const modeOf = source => `armor-model:${CLS}|${source}`.toLowerCase();
