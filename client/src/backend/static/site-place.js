// The place of the static edition: a page of a 5etools site. The site has the data, the pictures, PeerJS, the homebrew
// and the blocklist. `client/vite.config.js` puts this file or `hosted-place.js` behind the name `@place`. Both have
// the same exports.
import {readSiteContent} from "./site-content.js";

/** The folder of the 5etools site. The page lies beside its other pages. */
const SITE = new URL("./", document.baseURI);

/** The address of the 5etools copy with a slash at the end. */
export const siteUrl = SITE.href;

/** Whether the user has selected a data source. The site is always one. */
export const hasSource = () => true;

/** What the worker needs to read the data files. */
export const dataSource = () => ({base: new URL("data/", SITE).href});

/** The build puts the script of the app into the head of the page, so it starts before the scripts of the site. */
const siteScripts = () => new Promise(resolve => {
	if (document.readyState === "complete") return void resolve();
	document.addEventListener("DOMContentLoaded", resolve, {once: true});
	addEventListener("load", resolve, {once: true});
});

/** {files, blocklist, problems} */
export async function readContent () {
	await siteScripts();
	return readSiteContent();
}

/** Only the hosted edition has a page for its data source. */
export const setup = null;

export const pictureUrl = path => new URL(`img/${path}`, SITE).href;

/** The class `Peer` of the PeerJS library that the site has for its initiative tracker. */
export const loadPeer = () => new Promise((resolve, reject) => {
	if (globalThis.Peer) return void resolve(globalThis.Peer);
	const script = document.createElement("script");
	script.src = new URL("lib/peerjs.js", SITE).href;
	script.onload = () => (globalThis.Peer ? resolve(globalThis.Peer) : reject(new Error("PeerJS is missing")));
	script.onerror = () => reject(Object.assign(new Error("This 5etools site has no file lib/peerjs.js"), {type: "library"}));
	document.head.append(script);
});
