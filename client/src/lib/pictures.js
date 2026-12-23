// The pictures of an entry. A variant or an old print often has none, so a picture of the same species is shown then.
const lc = s => String(s ?? "").toLowerCase();
const byName = new WeakMap(); // images of a bundle -> Map(species name -> key)

function speciesByName (images) {
	let map = byName.get(images);
	if (!map) {
		map = new Map();
		for (const key of Object.keys(images)) {
			const [kind, name] = key.split("|");
			if (kind === "race" && !map.has(name)) map.set(name, key);
		}
		byName.set(images, map);
	}
	return map;
}

/** {paths, of}: `of` names the entry of the picture when it is not the entry itself. */
export function picturesFor (idx, kind, ent) {
	const images = idx?.bundle?.images;
	if (!images || !ent) return {paths: [], of: null};
	const k = kind === "subrace" ? "race" : kind === "baseitem" ? "item" : kind;
	const own = images[`${k}|${lc(ent.name)}|${lc(ent.source)}`];
	if (own?.length) return {paths: own, of: null};
	if (k !== "race") return {paths: [], of: null};
	const base = ent._versionOf || (ent._baseName ? {name: ent._baseName, source: ent._baseSource} : null);
	const ofBase = base && images[`race|${lc(base.name)}|${lc(base.source)}`];
	if (ofBase?.length) return {paths: ofBase, of: {name: base.name, source: base.source}};
	for (const name of [ent.name, base?.name]) {
		const key = name && speciesByName(images).get(lc(name));
		if (key) return {paths: images[key], of: {name, source: key.split("|")[2].toUpperCase()}};
	}
	return {paths: [], of: null};
}
