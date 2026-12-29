// The pictures of the entries: which ones a page can show, and which paths the server gives out.

import {nameSource} from "./entries.js";
import {getSubraceName} from "./species-lists.js";
import {lc} from "../../shared/util.js";

const MAX_IMAGES = 3; // of one entry
const MAX_PATH = 300;

const isInternal = href => href?.type === "internal" && typeof href.path === "string";

const pathsOf = images => (Array.isArray(images) ? images : []).filter(im => isInternal(im?.href)).slice(0, MAX_IMAGES).map(im => im.href.path);

/** The pictures of an entry of a fluff file. A `_copy` without own pictures has the ones of the other entry. */
function fluffImages (fluff, byKey) {
	if (fluff.images || !fluff._copy) return fluff.images;
	return byKey.get(nameSource(fluff._copy))?.images;
}

/**
 * {"kind|name|source" in lower case: [paths]}. `fluff` has the lists of the fluff files by kind. `entries` has the lists
 * of the entries by kind, because an entry can have its pictures itself (`fluff`).
 */
export function buildImageIndex (fluff, entries) {
	const index = {};
	const add = (kind, name, source, images) => {
		const paths = pathsOf(images);
		if (paths.length) index[`${kind}|${lc(name)}|${lc(source)}`] = paths;
	};
	for (const [kind, list] of Object.entries(entries)) {
		for (const e of list) {
			const isSubrace = kind === "race" && e.raceName;
			add(kind, isSubrace ? getSubraceName(e.raceName, e.name) : e.name, e.source, e.fluff?.images);
		}
	}
	for (const [kind, list] of Object.entries(fluff)) {
		const byKey = new Map(list.map(f => [nameSource(f), f]));
		for (const f of list) add(kind, f.name, f.source, fluffImages(f, byKey));
	}
	return index;
}

/** The paths of the pictures ({type: "image", href: {type: "internal", path}}) anywhere in the data. */
export function imagePathsIn (data) {
	const paths = new Set();
	const open = [data];
	while (open.length) {
		const node = open.pop();
		const {href} = node;
		if (!Array.isArray(node) && isInternal(href) && href.path.length <= MAX_PATH) paths.add(href.path);
		for (const child of Object.values(node)) if (child && typeof child === "object") open.push(child);
	}
	return paths;
}
