// The other files that a homebrew file needs (5etools `_meta.dependencies` and `_meta.includes`), and how they load with it.
const NEEDS_PROPS = ["dependencies", "includes"];

// Under these lists, 5etools also names its own class files ("ranger" for class-ranger.json). These are no sources.
const CLASS_LISTS = new Set(["class", "classFeature", "subclass", "subclassFeature", "subclassFluff"]);
const CLASS_FILES = new Set([
	"artificer", "barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard",
]);

/** The names in `_meta.dependencies` or `_meta.includes`. As in 5etools, "*" (all content) stands for the other lists. */
function namedIn (needs) {
	if (!needs || typeof needs !== "object") return [];
	const lists = Object.hasOwn(needs, "*") ? [["*", needs["*"]]] : Object.entries(needs);
	return lists.flatMap(([kind, list]) => (Array.isArray(list) ? list : [])
		.filter(name => typeof name === "string" && !(CLASS_LISTS.has(kind) && CLASS_FILES.has(name))));
}

/** The source abbreviations that a file needs and does not have itself. */
export function neededSources (json) {
	const sources = json?._meta?.sources;
	const own = new Set((Array.isArray(sources) ? sources : []).map(s => String(s?.json).toLowerCase()));
	const named = NEEDS_PROPS.flatMap(prop => namedIn(json?._meta?.[prop]));
	return [...new Set(named)].filter(name => !own.has(name.toLowerCase()));
}

/** Whether an upload failed because the store is full or busy. Then every further upload fails too. */
export const isLimit = e => e.status === 429 || /too many homebrew/i.test(e.message);

/**
 * Loads a file and, first, the files that it needs. `seen` has the paths that are loaded or load now, so files that
 * need each other load once. A needed file that fails does not stop the file that needs it, but a limit does.
 * `ctx`: read(path) gives the text of a file, upload(text, title) stores it, find(source) gives the file of a source,
 * has(source) says that the source is there already, and onNeed(brew), onMissing(source), onFailed(brew, error) and
 * onLoaded(brew) tell what happens.
 */
export async function loadWithNeeds (brew, ctx, seen = new Set()) {
	if (seen.has(brew.path)) return;
	seen.add(brew.path);
	try {
		const text = await ctx.read(brew.path);
		for (const source of neededSources(JSON.parse(text))) await loadNeed(source, ctx, seen);
		await ctx.upload(text, brew.title);
	} catch (e) {
		seen.delete(brew.path);
		throw e;
	}
	ctx.onLoaded(brew);
}

async function loadNeed (source, ctx, seen) {
	if (ctx.has(source)) return;
	const need = ctx.find(source);
	if (!need) return ctx.onMissing(source);
	if (seen.has(need.path)) return;
	ctx.onNeed(need);
	try {
		await loadWithNeeds(need, ctx, seen);
	} catch (e) {
		if (isLimit(e)) throw e;
		ctx.onFailed(need, e);
	}
}
