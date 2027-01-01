// The windows of the 5etools site for its homebrew and its prerelease content. The site has them on many of its pages, and
// the Ledger opens the same ones. All that this file expects of the site is in the table of docs/STATIC.md.

const SCRIPT = "js/utils-brew/utils-brew-ui-manage.js";
const KINDS = {
	homebrew: {page: "managebrew.html", store: "BrewUtil2"},
	prerelease: {page: "manageprerelease.html", store: "PrereleaseUtil"},
};

/** The pages of the site for its content. They do the same as the windows. */
export const contentPages = {homebrew: KINDS.homebrew.page, prerelease: KINDS.prerelease.page, blocklist: "blocklist.html"};

/**
 * Open the window for "homebrew" or "prerelease". After a change, the site loads the page again when the window closes.
 * False when this site has no such window: the page of the site is the way then.
 */
export async function openContentWindow (kind, {site = globalThis, load = address => import(/* @vite-ignore */ address)} = {}) {
	try {
		const brewUtil = site[KINDS[kind].store];
		const {ManageBrewUi} = await load(new URL(SCRIPT, site.document.baseURI).href);
		if (!brewUtil || typeof ManageBrewUi?.pDoManageBrew !== "function") return false;
		await ManageBrewUi.pDoManageBrew({brewUtil});
		return true;
	} catch {
		return false;
	}
}
