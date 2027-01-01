// Where the hosted edition gets its rules data from. The page has no data of its own. The user names the address of a
// 5etools copy or picks a ZIP file with one. The choice is in localStorage, and the files are in data-files.js.
import {websiteOfSource} from "../../../../server/website.js";
import {DEMO} from "../../lib/edition.js";
import {FetchLoader, loginHeaders} from "./fetch-loader.js";
import {BuiltData} from "./built-data.js";
import {STORED_BASE, brewIds, builtRows, clearFiles, dataOfZip, deleteBrew as removeBrew, listBrews as storedBrews, readBrew, saveBrew,
	saveFiles} from "./data-files.js";
import {loadFromRepo} from "./brew-repo.js";
import {gameDataFile} from "./game-data-file.js";
import {checkBrews} from "./site-content.js";
import {unpackText} from "./zip.js";

const KEY = "ledger.source";
const BREW_KEY = "ledger.brewAddress";
const MAX_BREWS = 100;
const MAX_BREW_BYTES = 50 * 1024 * 1024;

/** An error with a text in `en.js`: "source.error.<code>". */
const problem = (code, message = code) => Object.assign(new Error(message), {code});

const isLocal = ({hostname}) => hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "[::1]" || /^127(\.\d+){3}$/.test(hostname);

/**
 * GitHub lets no other page read github.com, but it serves the files of a public repository on another host. A link without
 * a branch means the default branch, which has the name HEAD there. Any other address stays as it is.
 */
function filesOfRepo (url) {
	const [, owner, repo, folder] = /^\/([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/(.+?))?\/*$/.exec(url.pathname) || [];
	return /^(www\.)?github\.com$/.test(url.hostname) && repo ? new URL(`https://raw.githubusercontent.com/${owner}/${repo}/${folder || "HEAD"}`) : url;
}

/** An address that a person types. `secure` says that this page came over HTTPS. A browser then blocks an address without it, except on the same computer. */
function parseAddress (text, {secure}) {
	let url;
	try {
		url = new URL(text.trim());
	} catch {
		throw problem("address");
	}
	if (!["http:", "https:"].includes(url.protocol)) throw problem("address");
	if (url.username || url.password) throw problem("password");
	if (secure && url.protocol === "http:" && !isLocal(url)) throw problem("https");
	return filesOfRepo(url);
}

/** The folder of a 5etools copy from what a person types: the address of a page in it is fine too, and so is a GitHub link. */
export function cleanAddress (text, options) {
	const url = parseAddress(text, options);
	const folder = url.pathname.replace(/[^/]*\.html?$/i, "").replace(/\/*$/, "/");
	return url.origin + folder;
}

/** The stored choice: {kind: "url", url, images, login: {user, pass} for Basic Auth} or {kind: "zip", name, images}, or null. */
export function currentChoice () {
	try {
		const choice = JSON.parse(localStorage.getItem(KEY));
		return choice?.kind === "zip" || (choice?.kind === "url" && choice.url) ? choice : null;
	} catch {
		return null;
	}
}

/** The page starts again with the new data, so no part of it can keep the old ones. */
function choose (choice) {
	try {
		localStorage.setItem(KEY, JSON.stringify(choice));
	} catch {
		throw problem("storage");
	}
}

const isData = index => index && typeof index === "object" && !Array.isArray(index) && Object.values(index).some(f => typeof f === "string");
const secure = () => location.protocol === "https:";
const imagesOf = text => (text.trim() ? cleanAddress(text, {secure: secure()}) : null);

/** An address can have the login in it: "https://user:password@host/". Returns the address without it, and the login or null. */
function splitLogin (text) {
	let url;
	try {
		url = new URL(text.trim());
	} catch {
		return {address: text, login: null};
	}
	const plain = part => {
		try {
			return decodeURIComponent(part);
		} catch {
			return part;
		}
	};
	const login = url.username || url.password ? {user: plain(url.username), pass: plain(url.password)} : null;
	url.username = url.password = "";
	return {address: login ? url.href : text, login};
}

const originOf = address => {
	try {
		return new URL(address).origin;
	} catch {
		return null;
	}
};

/** The login of the data for another address on the same host, or null. No other host gets it. */
export function loginFor (address, choice = currentChoice()) {
	return choice?.login && originOf(address) === originOf(choice.url) ? choice.login : null;
}

/**
 * Read one file from the address first. A wrong address must not take the place of a working one. `login` is {user, pass}
 * for Basic Auth, and a login in the address counts when `login` is empty.
 */
export async function chooseAddress (typed, images, {login: given = null, fetchFile} = {}) {
	const {address, login: inside} = splitLogin(typed);
	const login = given?.user || given?.pass ? {user: given.user, pass: given.pass} : inside;
	const url = cleanAddress(address, {secure: secure()}).replace(/\/data\/$/, "/");
	const choice = {kind: "url", url, images: imagesOf(images), ...(login ? {login} : {})};
	let index;
	try {
		index = await new FetchLoader(`${url}data/`, {login, fetchFile}).loadJson("class/index.json", {optional: true});
	} catch (e) {
		if (/HTTP 401$/.test(e.message)) throw problem(login ? "loginWrong" : "login", e.message);
		// A browser does not say why another host gives no answer. Without its permission (CORS), it looks the same.
		throw /HTTP \d+$/.test(e.message) ? problem("noData", e.message) : problem(login ? "unreachableLogin" : "unreachable", e.message);
	}
	if (!isData(index)) throw problem("noData");
	choose(choice);
	await clearFiles().catch(() => {}); // it only frees space
}

/** Keep the data files of the ZIP file in this browser. The ZIP file itself is not needed again. */
export async function chooseZip (file, images) {
	// The name of a newer file can be the same. The number tells the finished data of both apart.
	const choice = {kind: "zip", id: Date.now(), name: String(file.name || "ZIP").slice(0, 120), images: imagesOf(images)};
	const files = await dataOfZip(file);
	if (!isData(JSON.parse(await unpackText(files.find(f => f.name === "class/index.json"))))) throw problem("zipEmpty");
	await saveFiles(files);
	choose(choice);
}

/** What the address of homebrew names: {file: address} for a JSON file, or {repo: folder} for a repository with many files. */
export function brewAddress (text, options = {secure: secure()}) {
	const url = parseAddress(text, options);
	return /\.json$/i.test(url.pathname) ? {file: url.origin + url.pathname + url.search} : {repo: cleanAddress(text, options)};
}

/** The last address of homebrew, for its field. The page starts again after each change, so the field alone would forget it. */
export function lastBrewAddress () {
	try {
		return localStorage.getItem(BREW_KEY) || "";
	} catch {
		return "";
	}
}

export function keepBrewAddress (address) {
	try {
		localStorage.setItem(BREW_KEY, address.trim());
	} catch { /* only a help for the next time */ }
}

/** Load one homebrew file from an address and store it. */
export async function addBrewFrom (address, {fetchFile = (...args) => fetch(...args)} = {}) {
	let file;
	try {
		const res = await fetchFile(address, {credentials: "omit", referrerPolicy: "no-referrer", headers: loginHeaders(loginFor(address))});
		if (!res.ok) throw problem("brewMissing", `HTTP ${res.status}`);
		file = await res.blob();
	} catch (e) {
		throw e.code === "brewMissing" ? e : problem("brewUnreachable", e.message);
	}
	const name = new URL(address).pathname.split("/").pop();
	let plain = name;
	try {
		plain = decodeURIComponent(name);
	} catch { /* the name stays as it is in the address */ }
	return addBrew(new File([file], plain));
}

const sourcesOf = brew => (brew.data._meta.sources || []).map(s => s.json.toLowerCase());

// The stored files without their text: [{id, name, size, sources}]. With many files, a read of all texts for each new file takes too long.
let known = null;

/** The stored homebrew files: [{id, name, size, sources}], with the sources in lower case. */
export async function listBrews () {
	const ids = await brewIds();
	// Another tab can add and delete files.
	if (known?.length !== ids.length || known.some(b => !ids.includes(b.id))) {
		known = (await storedBrews()).map(({id, name, text, sources}) => ({
			id, name, size: text.length, sources: sources || checkBrews([{name, text}]).brews.flatMap(sourcesOf),
		}));
	}
	return [...known];
}

export async function deleteBrews (ids) {
	known = null;
	for (const id of ids) await removeBrew(id);
}

/** Store a homebrew file. The checks are the ones of an upload in the server edition, and only the parts that the app uses stay. */
export async function addBrew (file) {
	if (file.size > MAX_BREW_BYTES) throw new Error("File too large");
	const name = String(file.name || "Homebrew").replace(/\.json$/i, "").slice(0, 120);
	const {brews: [checked], problems} = checkBrews([{name, text: await file.text()}]);
	if (!checked) throw new Error(problems[0]);
	const have = await listBrews();
	if (have.length >= MAX_BREWS) throw new Error(`Too many homebrew files (max ${MAX_BREWS})`);
	const sources = sourcesOf(checked);
	const clash = have.find(b => b.sources.some(s => sources.includes(s)));
	if (clash) throw Object.assign(new Error(`${name}: "${clash.name}" has this source already`), {clash: true});
	const text = JSON.stringify(checked.data);
	known.push({id: await saveBrew({name, sources, text}), name, size: text.length, sources});
	// The stored text has no `_meta.dependencies`, so the caller gets the one of the file.
	return {name, text: await file.text()};
}

/** Store the homebrew files of the DM: [{name, text}]. A file whose source is there already is no problem. Returns the messages of the others. */
export async function takeBrews (files) {
	const failed = [];
	for (const {name, text} of files) {
		await addBrew(new File([text], name)).catch(e => {
			if (!e.clash) failed.push(e.message);
		});
	}
	return failed;
}

/** Load homebrew by its source abbreviations, from the repository that the DM named in the link. The same as in `site-source.js`. */
export async function loadBrews (sources, repo) {
	if (!repo) return sources;
	const installed = async () => new Set((await listBrews()).flatMap(b => b.sources));
	return loadFromRepo(sources, {repo, installed, add: (text, name) => addBrew(new File([text], name))});
}

/** The repository that the user looked at last, or null. */
function brewRepo () {
	try {
		const {repo} = brewAddress(lastBrewAddress());
		return repo && !isLocal(new URL(repo)) ? repo : null;
	} catch {
		return null; // no address yet
	}
}

let lastBrew = null; // the parts of one file come one after another

/**
 * What the table of this browser tells players who have no rules data yet (table-host.js). `offer()` gives {kind, url,
 * images, brews: [{id, name, size}], repo}. The kind is "url", or "login" for an address that
 * also needs a user name and a password. The login itself never goes to a player. "zip" and "local" stand for data that
 * no other browser can read.
 */
export const sharing = {
	kind () {
		const choice = currentChoice();
		return choice?.kind === "url" ? (isLocal(new URL(choice.url)) ? "local" : choice.login ? "login" : "url") : "zip";
	},
	async offer () {
		const kind = this.kind();
		const {url, images} = currentChoice() || {};
		const brews = (await listBrews()).map(({id, name, size}) => ({id, name, size}));
		return {kind, ...(url && kind !== "local" ? {url, images: images && !isLocal(new URL(images)) ? images : null} : {}), brews, repo: brewRepo()};
	},
	/** The text of one homebrew file, or null. */
	async brew (id) {
		if (lastBrew?.id !== id) lastBrew = await readBrew(id) || null;
		return lastBrew?.text ?? null;
	},
};

/** The same as in `site-source.js`, or null when the user has not chosen yet. */
export function readSource () {
	if (DEMO) return {data: {base: new URL("demo/data/", document.baseURI).href, styles: false}, images: null, website: null};
	const choice = currentChoice();
	if (!choice) return null;
	if (choice.kind === "zip") return {data: {base: STORED_BASE, stored: true}, images: choice.images, website: null};
	const {login} = choice;
	const images = choice.images || `${choice.url}img/`;
	return {
		data: {base: `${choice.url}data/`, ...(login ? {login} : {})}, images, ...(loginFor(images, choice) ? {imageLogin: login} : {}),
		website: websiteOfSource({mode: "url", location: choice.url}),
	};
}

/**
 * The store for the finished rules data. `app` names the build of the app, and `build(part)` builds a part again. The
 * address of the choice never has a login in it (chooseAddress).
 */
export function openBuilt ({app, build, onNew}) {
	if (DEMO) return null;
	const source = readSource();
	if (!source) return null;
	const loader = source.data.stored ? null : new FetchLoader(source.data.base, {login: source.data.login});
	return new BuiltData({
		stamp: async () => {
			const choice = currentChoice();
			return JSON.stringify([app, choice?.url || `zip ${choice?.id}`, await brewIds()]);
		},
		db: builtRows, build, onNew,
		look: loader && (name => loader.look(name)),
	});
}

export async function readContent () {
	if (DEMO) return {files: [], blocklist: [], problems: []};
	try {
		return {files: await storedBrews(), blocklist: [], problems: []};
	} catch (e) {
		return {files: [], blocklist: [], problems: [`Homebrew: ${e.message}`]};
	}
}

/** There is no site around this page. */
export const siteStorage = null;

/** This page has no dice roller of a site, so the app shows its own dice log. */
export const findRoller = async () => null;

/** What else only a 5etools site around the page has: hover windows, pages for its content, and lists of monsters. */
export const siteHover = () => null;
export const contentManager = null;
export const siteEncounters = null;

/** What "Save all to a file" has besides the documents. */
export const gameData = DEMO ? null : gameDataFile({
	currentChoice, brewIds, takeBrews, readBrews: storedBrews,
	cleanAddress: address => cleanAddress(address, {secure: secure()}),
});
