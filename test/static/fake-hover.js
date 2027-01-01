// A small stand-in for the hover windows of a 5etools site: the functions that "static/site-hover.js" uses. A window has
// the address of its entry as its text. The site does not have an entry with the name "Gone".
globalThis.Renderer = {
	utils: {getTagMeta: (tag, text) => {
		const [name, source = "PHB"] = text.split("|");
		return {page: `${tag.slice(1)}s.html`, source, hash: `${name}_${source}`.toLowerCase(), isFauxPage: tag === "@skill"};
	}},
	hover: (() => {
		const windows = new Map(); // element -> its window
		const close = element => {
			windows.get(element)?.remove();
			windows.delete(element);
		};
		return {
			pHandleLinkMouseOver: async (evt, element, {page, hash, isForceOpenPermanent}) => {
				if (hash.startsWith("gone")) throw new Error("Failed to load renderable content");
				if (windows.has(element)) return;
				const box = Object.assign(document.createElement("div"), {className: "ve-hwin", textContent: `${page}#${hash}`});
				box.dataset.stays = Boolean(isForceOpenPermanent || evt.shiftKey);
				Object.assign(box.style, {position: "fixed", zIndex: 200, left: "0", bottom: "0", background: "#fff", pointerEvents: "none"});
				document.body.append(box);
				windows.set(element, box);
			},
			handleLinkMouseMove: () => {},
			handleLinkMouseLeave: (evt, element) => {
				if (windows.get(element)?.dataset.stays === "false") close(element);
			},
		};
	})(),
};
