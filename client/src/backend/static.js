// The backend of the static edition: no server. The app is a page of a 5etools site, reads the data files of that
// site and keeps the documents in this browser. It has the same exports as `server.js`.
import {IMAGE_PATH_RE} from "../../../server/data/loader.js";
import {ApiError} from "../lib/api-error.js";
import {LedgerApp} from "./static/app.js";
import {BrowserDb} from "./static/db.js";
import {createTransport} from "./static/peer.js";
import {readSiteContent} from "./static/site-content.js";

/** The folder of the 5etools site. The page lies beside its other pages. */
const SITE = new URL("./", document.baseURI);
/** The data build with homebrew gets this time. Then it runs without homebrew. */
const BREW_MS = 90_000;

/** Build the rules data in a worker, so that the page stays responsive. `part` is "bundle" or "monsters". */
function build (part, {files, blocklist}) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL("./static/data-worker.js", import.meta.url), {type: "module"});
		const fail = message => {
			end();
			reject(new ApiError(503, "data_unavailable", message));
		};
		const timer = files.length ? setTimeout(() => fail("The homebrew takes too long"), BREW_MS) : null;
		const end = () => {
			clearTimeout(timer);
			worker.terminate();
		};
		worker.onmessage = ({data}) => {
			if (data.error) return fail(data.error);
			end();
			for (const [path, url] of data.result.imageUrls) brewImages.set(path, url);
			resolve(data.result);
		};
		worker.onerror = e => fail(e.message || "The rules data could not be read");
		worker.postMessage({part, base: new URL("data/", SITE).href, files, blocklist});
	});
}

/** Run `load` once and keep the result. A failed run does not count. */
function once (load) {
	let kept = null;
	return () => {
		kept ||= load().catch(e => {
			kept = null;
			throw e;
		});
		return kept;
	};
}

const brewImages = new Map();
let content = null;
/** Homebrew that breaks the build must not lock the user out of the characters. */
let withoutBrews = false;

/** The build puts the script of the app into the head of the page, so it starts before the scripts of the site. */
const siteScripts = () => new Promise(resolve => {
	if (document.readyState === "complete") return void resolve();
	document.addEventListener("DOMContentLoaded", resolve, {once: true});
	addEventListener("load", resolve, {once: true});
});
const siteContent = once(async () => {
	await siteScripts();
	return readSiteContent();
});
async function buildPart (part) {
	const found = await siteContent();
	const plain = {...found, files: []};
	try {
		return await build(part, withoutBrews ? plain : found);
	} catch (e) {
		if (withoutBrews || !found.files.length) throw e;
		const result = await build(part, plain);
		withoutBrews = true;
		found.problems.push(e.message);
		return result;
	}
}

export async function loadBundle () {
	const result = await buildPart("bundle");
	const {problems} = await siteContent();
	content = {...result.content, problems: [...problems, ...result.content.problems]};
	return result.bundle;
}

/** What came from the 5etools site besides its own data: {files, blocked, problems}. */
export const siteContentInfo = () => content;

const app = new LedgerApp({
	db: new BrowserDb(),
	transport: createTransport(SITE),
	compendium: once(() => buildPart("monsters")),
	siteUrl: SITE.href,
	channel: "BroadcastChannel" in globalThis ? new BroadcastChannel("adventurers-ledger") : null,
});
app.start().catch(console.error);
addEventListener("online", () => app.retry());

export async function request (path, {method = "GET", body} = {}) {
	// The page keeps its objects. A copy goes to the store, as it does with a real server.
	return app.request(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
}

export const openEvents = (partyId, onEvent, onState) => app.events(partyId, onEvent, onState);

/** The link that brings a player to the page for joining. */
export const inviteUrl = invite => new URL(`${location.pathname.split("/").pop()}#/join/${invite}`, SITE).href;

export const imageUrl = path => {
	// A path can come from the table of somebody else.
	if (!IMAGE_PATH_RE.test(path)) return "";
	return brewImages.get(path) || new URL(`img/${path.split("/").map(encodeURIComponent).join("/")}`, SITE).href;
};

/** The rows have a mark of the picture. The backend knows the picture that belongs to it. */
export const portraitUrl = (id, char) => (char.portrait ? app.picture(char.portrait) : null);
