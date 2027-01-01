// Where the page of a 5etools site gets its rules data from: the site around it. `client/vite.config.js` puts this file
// or `hosted-source.js` behind the name `@source`. Both have the same exports.
import {addSiteBrews, readSiteContent} from "./site-content.js";
import {readSiteEncounters} from "./site-encounters.js";
import {contentPages, openContentWindow} from "./site-manager.js";
import {siteRoller} from "./site-roller.js";

/** The folder of the 5etools site. The page lies beside its other pages. */
const site = () => new URL("./", document.baseURI);

/** The build puts the script of the app into the head of the page, so it starts before the scripts of the site. */
const siteScripts = () => new Promise(resolve => {
	if (document.readyState === "complete") return void resolve();
	document.addEventListener("DOMContentLoaded", resolve, {once: true});
	addEventListener("load", resolve, {once: true});
});

/** `data` is for the worker, `images` is the folder of the pictures, and `website` gets the links to the pages of 5etools. */
export const readSource = () => ({data: {base: new URL("data/", site()).href}, images: new URL("img/", site()).href, website: site().href});

/** The invite link leads the players to this site, so they have its data already. */
export const sharing = null;

/** The files are on the same host, and the service worker of the site keeps them. */
export const openBuilt = () => null;

/** The storage of the site. "Save State to File" in its menu writes what is there. */
export async function siteStorage () {
	await siteScripts();
	return globalThis.StorageUtil || null;
}

/** The homebrew and the rules data belong to the site, and its state file has the homebrew. */
export const gameData = null;

/** Load homebrew by its source abbreviations. Gives the ones that the site does not find. The page has them after a new start. */
export async function loadBrews (sources) {
	await siteScripts();
	return addSiteBrews(sources);
}

/** {files, blocklist, problems, other} */
export async function readContent () {
	await siteScripts();
	return readSiteContent();
}

/** The dice roller of the site, or null. The site builds it at the event "load", so the answer comes after that. */
export async function findRoller () {
	if (document.readyState !== "complete") await new Promise(resolve => addEventListener("load", resolve, {once: true}));
	await new Promise(resolve => setTimeout(resolve));
	return siteRoller();
}

/** The hover windows of the site for the entries in the texts. */
export {siteHover} from "./site-hover.js";

/** The homebrew, the prerelease content and the blocklist of the site: the addresses of its pages, and its windows. */
export const contentManager = {pages: contentPages, open: openContentWindow};

/** The filter windows of the site for the lists of the Ledger. */
export {createSiteFilter, hasSiteFilter, sameChoice} from "./site-filter.js";

/** The texts of the rules as the site shows them, and the rolls and links in them. */
export {hasSiteText, linkOf, rollOf, siteText} from "./site-text.js";

/** The monster lists of the Bestiary of the site. */
export async function siteEncounters () {
	const storage = await siteStorage();
	return storage ? readSiteEncounters(storage) : [];
}
