// The hover windows of the 5etools site (static/site-hover.js), with a stand-in for the site.
import test from "node:test";
import assert from "node:assert/strict";
import {siteHover} from "../../client/src/backend/static/site-hover.js";

/** A site that writes down the calls. An entry with the hash "gone" does not exist there. */
function fakeSite () {
	const calls = [];
	const log = name => (evt, ele, opts) => void calls.push([name, evt, opts]);
	return {calls, Renderer: {
		utils: {getTagMeta: (tag, text) => {
			if (tag === "@unknown") throw new Error("Unhandled tag");
			const [name, source] = text.split("|");
			return {page: `${tag.slice(1)}.html`, source: source || "PHB", hash: name.toLowerCase(), isFauxPage: tag === "@skill", isAllowRedirect: true};
		}},
		hover: {
			pHandleLinkMouseOver: async (evt, ele, opts) => {
				log("over")(evt, ele, opts);
				if (opts.hash === "gone") throw new Error("Failed to load renderable content");
			},
			handleLinkMouseMove: log("move"), handleLinkMouseLeave: log("leave"),
		},
	}};
}
const element = () => ({style: {cursor: "progress"}});
const mouse = {clientX: 40, clientY: 50, shiftKey: false};

test("the window shows exactly the entry that the text names", async () => {
	const site = fakeSite();
	const el = element();
	await siteHover("spell", "Bolt|TST", site).show(mouse, el);
	const [name, evt, opts] = site.calls[0];
	assert.equal(name, "over");
	assert.equal(evt.target, el, "the event of React can name the element that the mouse comes from");
	assert.equal(evt.clientX, 40);
	// A redirect would show the entry of the other rules version.
	assert.deepEqual(opts, {isSpecifiedLinkData: true, page: "spell.html", source: "TST", hash: "bolt", isFauxPage: false, preloadId: undefined});
});

test("a class feature uses the page that the site has for its window", async () => {
	const site = fakeSite();
	site.Renderer.utils.getTagMeta = () => ({page: "classes.html", source: "PHB", hash: "fighter", pageHover: "classfeature", sourceHover: "TST", hashHover: "surge"});
	await siteHover("classFeature", "Surge|Fighter||2", site).show(mouse, element());
	const {page, source, hash} = site.calls[0][2];
	assert.deepEqual([page, source, hash], ["classfeature", "TST", "surge"]);
});

test("a click opens a window that stays, also after the one of the mouse", async () => {
	const site = fakeSite();
	assert.equal(await siteHover("skill", "Stealth", site).open(mouse, element()), true);
	assert.deepEqual(site.calls.map(c => c[0]), ["leave", "over"]);
	assert.equal(site.calls[1][2].isForceOpenPermanent, true);
});

test("an entry that the site does not have gives no window, and the pointer is normal again", async () => {
	const site = fakeSite();
	const el = element();
	const hover = siteHover("skill", "Gone", site);
	await hover.show(mouse, el);
	assert.equal(el.style.cursor, "");
	assert.equal(await hover.open(mouse, el), false);
});

test("a site without these windows, and a tag that it does not know, give null", () => {
	assert.equal(siteHover("spell", "Bolt", {}), null);
	assert.equal(siteHover("unknown", "Bolt", fakeSite()), null);
	assert.equal(siteHover("spell", "Bolt", {Renderer: {hover: {}, utils: {}}}), null);
});
