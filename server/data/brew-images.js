// Pictures of homebrew. A homebrew file names a picture by its web address. The app serves such a picture like one of
// the data source: the build gives it a path, "brew/<hash>.webp", and only the server knows the address behind it.
// The address must belong to HOMEBREW_HOSTS, the hosts that the operator allows for homebrew.
import crypto from "node:crypto";

const EXTENSION = /\.(webp|png|jpe?g|gif)$/i;
const MAX_URL = 1000;

export const FLUFF_PROPS = [
	"raceFluff", "subraceFluff", "backgroundFluff", "featFluff", "optionalfeatureFluff", "classFluff", "subclassFluff", "itemFluff",
	"spellFluff",
];

/** The web address when it is a picture on an allowed host, else null. */
function allowedImageUrl (value, hosts) {
	if (typeof value !== "string" || value.length > MAX_URL) return null;
	let url;
	try {
		url = new URL(value);
	} catch {
		return null;
	}
	if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || !hosts.has(url.origin) || !EXTENSION.test(url.pathname)) return null;
	url.hash = "";
	return url;
}

export class BrewImages {
	constructor (hosts = []) {
		this.hosts = new Set();
		for (const h of hosts) {
			try {
				this.hosts.add(new URL(h).origin);
			} catch { /* a pattern such as *.example.org is for the browser only */ }
		}
		this.urls = new Map(); // "brew/<hash>.webp" -> address
	}

	/** Replace each allowed address in the homebrew data by its path on this server. */
	localize (root) {
		const stack = [root];
		while (stack.length) {
			const v = stack.pop();
			if (!v || typeof v !== "object") continue;
			if (Array.isArray(v)) {
				for (const x of v) if (x && typeof x === "object") stack.push(x);
				continue;
			}
			for (const key of ["href", "tokenHref"]) {
				if (!Object.hasOwn(v, key) || v[key]?.type !== "external") continue;
				const url = allowedImageUrl(v[key].url, this.hosts);
				if (!url) continue;
				const path = `brew/${crypto.createHash("sha256").update(url.href).digest("hex").slice(0, 40)}.${EXTENSION.exec(url.pathname)[1].toLowerCase()}`;
				this.urls.set(path, url.href);
				v[key] = {type: "internal", path};
			}
			for (const x of Object.values(v)) if (x && typeof x === "object") stack.push(x);
		}
	}
}

const slimImage = ({href}) => ({type: "image", href: {
	type: String(href.type),
	...(typeof href.url === "string" ? {url: href.url.slice(0, MAX_URL)} : {}),
	...(typeof href.path === "string" ? {path: href.path.slice(0, 300)} : {}),
}});

/** Only the pictures of a fluff entry: the long texts stay out of the store. */
export function slimFluff (f) {
	const hasHref = im => im && typeof im === "object" && im.href && typeof im.href === "object";
	const images = (Array.isArray(f.images) ? f.images : []).filter(hasHref).slice(0, 5).map(slimImage);
	const copy = f._copy && typeof f._copy.name === "string"
		? {name: f._copy.name.slice(0, 200), source: String(f._copy.source || "").slice(0, 80)}
		: null;
	if (!images.length && !copy) return null;
	return {name: f.name, source: f.source, ...(images.length ? {images} : {}), ...(copy ? {_copy: copy} : {})};
}
