// Where the hosted edition gets its rules data from. The page has no data of its own. The user names the address of a
// 5etools copy or picks a ZIP file with one. The choice is in localStorage, and the files are in data-files.js.
import {websiteOfSource} from "../../../../server/website.js";
import {FetchLoader} from "./fetch-loader.js";
import {STORED_BASE, clearFiles, dataOfZip, deleteBrew as removeBrew, listBrews as storedBrews, readBrew, saveBrew, saveFiles} from "./data-files.js";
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

/** The stored choice: {kind: "url", url, images} or {kind: "zip", name, images}, or null. */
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

/** Read one file from the address first. A wrong address must not take the place of a working one. */
export async function chooseAddress (address, images, {fetchFile} = {}) {
	const url = cleanAddress(address, {secure: secure()}).replace(/\/data\/$/, "/");
	const choice = {kind: "url", url, images: imagesOf(images)};
	let index;
	try {
		index = await new FetchLoader(`${url}data/`, {fetchFile}).loadJson("class/index.json", {optional: true});
	} catch (e) {
		// A browser does not say why another host gives no answer. Without its permission (CORS), it looks the same.
		throw /HTTP \d+$/.test(e.message) ? problem("noData", e.message) : problem("unreachable", e.message);
	}
	if (!isData(index)) throw problem("noData");
	choose(choice);
	await clearFiles().catch(() => {}); // it only frees space
}

/** Keep the data files of the ZIP file in this browser. The ZIP file itself is not needed again. */
export async function chooseZip (file, images) {
	const choice = {kind: "zip", name: String(file.name || "ZIP").slice(0, 120), images: imagesOf(images)};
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
		const res = await fetchFile(address, {credentials: "omit", referrerPolicy: "no-referrer"});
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
	known ||= (await storedBrews()).map(({id, name, text, sources}) => ({id, name, size: text.length, sources: sources || checkBrews([{name, text}]).brews.flatMap(sourcesOf)}));
	return [...known];
}

export async function deleteBrew (id) {
	known = null;
	await removeBrew(id);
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

let lastBrew = null; // the parts of one file come one after another

/**
 * What the table of this browser tells players who have no rules data yet (table-host.js). `offer()` gives {kind, url,
 * images, brews: [{id, name, size}]}. The kind is "url", or "zip" or "local" for data that no other browser can read.
 */
export const sharing = {
	kind () {
		const choice = currentChoice();
		return choice?.kind === "url" ? (isLocal(new URL(choice.url)) ? "local" : "url") : "zip";
	},
	async offer () {
		const kind = this.kind();
		const {url, images} = currentChoice() || {};
		const brews = (await listBrews()).map(({id, name, size}) => ({id, name, size}));
		return {kind, ...(kind === "url" ? {url, images: images && !isLocal(new URL(images)) ? images : null} : {}), brews};
	},
	/** The text of one homebrew file, or null. */
	async brew (id) {
		if (lastBrew?.id !== id) lastBrew = await readBrew(id) || null;
		return lastBrew?.text ?? null;
	},
};

/** The same as in `site-source.js`, or null when the user has not chosen yet. */
export function readSource () {
	const choice = currentChoice();
	if (!choice) return null;
	if (choice.kind === "zip") return {data: {base: STORED_BASE, stored: true}, images: choice.images, website: null};
	return {data: {base: `${choice.url}data/`}, images: choice.images || `${choice.url}img/`, website: websiteOfSource({mode: "url", location: choice.url})};
}

export async function readContent () {
	try {
		return {files: await storedBrews(), blocklist: [], problems: []};
	} catch (e) {
		return {files: [], blocklist: [], problems: [`Homebrew: ${e.message}`]};
	}
}
