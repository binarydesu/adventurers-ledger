// The backend of the static edition and of the hosted edition: no server. The app reads the data files of a 5etools copy
// and keeps the documents in this browser. `@place` says where the data comes from (client/vite.config.js). This file has
// the same exports as `server.js`.
import {dataSource, hasSource, loadPeer, pictureUrl, readContent, setup, siteUrl} from "@place";
import {IMAGE_PATH_RE} from "../../../server/data/loader.js";
import {ApiError} from "../lib/api-error.js";
import {LedgerApp} from "./static/app.js";
import {BrowserDb} from "./static/db.js";
import {createTransport} from "./static/peer.js";

/** The folder of this page. */
const HERE = new URL("./", document.baseURI);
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
		worker.postMessage({part, source: dataSource(), files, blocklist});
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

const siteContent = once(readContent);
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

/** What came besides the data of 5etools, from the site or from the user: {files, blocked, problems}. */
export const siteContentInfo = () => content;

const app = new LedgerApp({
	db: new BrowserDb(),
	transport: createTransport(loadPeer),
	compendium: once(() => buildPart("monsters")),
	siteUrl,
	channel: "BroadcastChannel" in globalThis ? new BroadcastChannel("adventurers-ledger") : null,
});
app.start().catch(console.error);
addEventListener("online", () => app.retry());

export async function request (path, {method = "GET", body} = {}) {
	// The page keeps its objects. A copy goes to the store, as it does with a real server.
	const answer = await app.request(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
	return path === "/api/session" && !hasSource() ? {...answer, data: "unconfigured"} : answer;
}

/** Only in the hosted edition: the data source and the homebrew files that the user selects. */
export const hostedSetup = setup;

export const openEvents = (partyId, onEvent, onState) => app.events(partyId, onEvent, onState);

/** The link that brings a player to the page for joining. */
export const inviteUrl = invite => new URL(`${location.pathname.split("/").pop()}#/join/${invite}`, HERE).href;

export const imageUrl = path => {
	// A path can come from the table of somebody else.
	if (!IMAGE_PATH_RE.test(path)) return "";
	return brewImages.get(path) || pictureUrl(path.split("/").map(encodeURIComponent).join("/"));
};

/** The rows have a mark of the picture. The backend knows the picture that belongs to it. */
export const portraitUrl = (id, char) => (char.portrait ? app.picture(char.portrait) : null);
