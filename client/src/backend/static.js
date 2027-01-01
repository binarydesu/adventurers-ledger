// The backend of the editions without a server. The app reads the data files of a 5etools copy and keeps the documents
// in this browser. `@source` says where the data is: the 5etools site around the page (site-source.js), or what the user
// chose in the hosted edition (hosted-source.js). It has the same exports as `server.js`.
import {IMAGE_PATH_RE} from "../../../server/data/loader.js";
import {t} from "../i18n/index.js";
import {ApiError} from "../lib/api-error.js";
import {DEMO} from "../lib/edition.js";
import {LedgerApp} from "./static/app.js";
import {BrowserDb, DemoDb} from "./static/db.js";
import {NO_ANSWER, loginHeaders} from "./static/fetch-loader.js";
import {settingsOf} from "./static/invite.js";
import {createTransport} from "./static/peer.js";
import {StateCopy} from "./static/state-copy.js";
import {contentManager, findRoller, gameData, loadBrews, openBuilt, readContent, readSource, sharing, siteEncounters, siteHover, siteStorage} from "@source";
// The name of this file has a hash of the code of the data build. So finished data of another version never counts.
import WORKER from "./static/data-worker.js?worker&url";

/** The folder of this page. */
const PAGE = new URL("./", document.baseURI);
/** {data, images, imageLogin, website}, or null while the user has not chosen the data. */
const source = readSource();
/** The data build with homebrew gets this time. Then it runs without homebrew. */
const BREW_MS = 90_000;
/** The look for new data waits until the page is there. */
const CHECK_MS = 1000;

/**
 * Build the rules data in a worker, so that the page stays responsive. `part` is "bundle" or "monsters". Gives {result,
 * built}. `built` is a Promise for what `kept` stores, or for null. With `fresh`, it comes at once and there is no result.
 */
function build (part, {files, blocklist}, {fresh = false} = {}) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(WORKER, {type: "module"});
		let store;
		const built = new Promise(done => {
			store = done;
		});
		const fail = (message, code) => {
			end();
			// Without an answer, the name of a file does not help.
			const silent = code === NO_ANSWER && !source.data.stored;
			reject(silent ? new ApiError(503, NO_ANSWER, t("source.noAnswer")) : new ApiError(503, "data_unavailable", message));
		};
		const timer = files.length ? setTimeout(() => fail("The homebrew takes too long"), BREW_MS) : null;
		const end = () => {
			clearTimeout(timer);
			worker.terminate();
			store(null);
		};
		worker.onmessage = ({data}) => {
			if (data.error) return fail(data.error, data.code);
			if (data.result) {
				clearTimeout(timer);
				resolve({result: data.result, built});
				if (kept) return;
			} else {
				store(data.built);
				if (fresh) resolve({built});
			}
			end();
		};
		worker.onerror = e => fail(e.message || "The rules data could not be read");
		worker.postMessage({part, ...source.data, files, blocklist, keep: Boolean(kept), fresh});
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
let homebrew = []; // the source abbreviations of the homebrew in the rules data
/** Homebrew that breaks the build must not lock the user out of the characters. */
let withoutBrews = false;

const siteContent = once(readContent);

let tellNew = null;
let hasNew = false;
/** The finished data of the last start, or null. */
const kept = import.meta.env.DEV ? null : openBuilt({
	app: WORKER.split("/").pop(),
	build: async part => {
		const {built} = await build(part, await readContent(), {fresh: true});
		return await built || Promise.reject(new Error("A file did not load"));
	},
	onNew: () => {
		hasNew = true;
		tellNew?.();
	},
});
/** `tell()` runs when the source has new data. This page keeps the old one until it starts again. */
export function onNewData (tell) {
	tellNew = tell;
	if (hasNew) tell();
}

const asked = new Set(); // a second try never takes the stored data again
let storing = Promise.resolve();
async function loadPart (part) {
	await storing; // the monsters belong to the bundle
	const old = kept && !asked.has(part) ? await kept.read(part) : null;
	asked.add(part);
	if (old) setTimeout(() => kept.check(part), CHECK_MS);
	const {result, built} = old ? {result: old} : await buildPart(part);
	// Data without the homebrew is only for this start.
	if (kept && built && !withoutBrews) storing = built.then(b => b && kept.keep(part, b));
	for (const [path, url] of result.imageUrls) brewImages.set(path, url);
	return result;
}

let read = {problems: []}; // of the homebrew and the blocklist, when this start has read them
async function buildPart (part) {
	const found = await siteContent();
	read = found;
	const plain = {...found, files: []};
	try {
		return await build(part, withoutBrews ? plain : found);
	} catch (e) {
		if (withoutBrews || !found.files.length || e.code === NO_ANSWER) throw e;
		const result = await build(part, plain);
		withoutBrews = true;
		found.problems.push(e.message);
		return result;
	}
}

export async function loadBundle () {
	const result = await loadPart("bundle");
	homebrew = result.bundle.sources.filter(s => s.homebrew).map(s => s.id);
	content = {...result.content, problems: [...read.problems, ...result.content.problems], other: read.other};
	return result.bundle;
}

/** What came besides the 5etools data: {files, blocked, problems, other}. */
export const siteContentInfo = () => content;

/** The characters and the party that the demo starts with. */
async function demoStart () {
	const res = await fetch(new URL("demo/start.json", PAGE));
	if (!res.ok) throw new ApiError(503, "data_unavailable", `demo/start.json: HTTP ${res.status}`);
	return res.json();
}

const app = new LedgerApp({
	db: DEMO ? new DemoDb(demoStart) : new BrowserDb(),
	transport: createTransport(PAGE),
	compendium: once(() => loadPart("monsters")),
	siteUrl: source?.website || null,
	sharing,
	homebrew: async () => homebrew,
	dataState: source ? "ready" : "unconfigured",
	channel: !DEMO && "BroadcastChannel" in globalThis ? new BroadcastChannel("adventurers-ledger") : null,
});
app.start().catch(console.error);
addEventListener("online", () => app.retry());

export async function request (path, {method = "GET", body} = {}) {
	// The page keeps its objects. A copy goes to the store, as it does with a real server.
	return app.request(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
}

export const openEvents = (partyId, onEvent, onState) => app.events(partyId, onEvent, onState);

/** The copy of the documents in the storage of the site around this page, or null without a site. */
export const openStateCopy = options => (siteStorage ? new StateCopy({site: siteStorage, request, ...options}) : null);

/** The homebrew and the address of the rules data for a file (static/game-data-file.js), or null in a 5etools site. */
export {findRoller, gameData};

/** More parts of the site around this page (static/site-source.js). Without a site, they are null or give null. */
export {contentManager, siteEncounters, siteHover};

/** The link that brings a player to the page for joining. */
export const inviteUrl = invite => new URL(`${location.pathname.split("/").pop()}#/join/${invite}`, PAGE).href;

/** The party that an invite link names, with the name of the DM, or null. A link of an older version does not have it. */
export const inviteParty = invite => settingsOf(invite)?.party || null;

/** The homebrew that an invite link names: {brews, repo}. `loadInviteBrews` loads it and gives the abbreviations that it does not find. */
export const inviteBrews = invite => settingsOf(invite) || {brews: [], repo: null};
export const loadInviteBrews = loadBrews;

export const imageUrl = path => {
	// A path can come from the table of somebody else.
	if (!IMAGE_PATH_RE.test(path)) return "";
	// Data from a ZIP file has no pictures. This address fails at once, and the pages then hide the picture.
	return brewImages.get(path) || (source?.images ? new URL(path.split("/").map(encodeURIComponent).join("/"), source.images).href : "data:,");
};

/** For pictures behind a login: a function (signal) that reads the picture as a Blob. Otherwise null, and `imageUrl` is enough. */
export const loadImage = path => {
	if (!source?.imageLogin || brewImages.has(path)) return null;
	return async signal => {
		const url = imageUrl(path);
		const res = url && await fetch(url, {credentials: "omit", headers: loginHeaders(source.imageLogin), signal});
		if (!res?.ok) throw new Error("no picture");
		return res.blob();
	};
};

/** The rows have a mark of the picture. The backend knows the picture that belongs to it. */
export const portraitUrl = (id, char) => (char.portrait ? app.picture(char.portrait) : null);
