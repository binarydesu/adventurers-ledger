// Runs the data build of the server in a worker of the browser. The bestiary and the rule books are more than half of
// all the data, and only companions, Wild Shape and the pages of a game master need them. So the first build leaves
// them out, and "monsters" is a second build.
import {buildCompendium} from "../../../../server/data/compendium.js";
import {FetchLoader} from "./fetch-loader.js";
import {blocklistPolicy, checkBrews} from "./site-content.js";

// Homebrew is input of anybody. As in the build of the server, no key of it can change how objects work.
Object.freeze(Object.prototype);

const BIG = ["bestiary", "loot.json", "book/book-xdmg.json", "book/book-dmg.json", "book/book-xmm.json"];
// The pictures of homebrew come from the hosts that the server allows by default.
const IMAGE_HOSTS = ["https://raw.githubusercontent.com"];

self.onmessage = async ({data: {part, base, files, blocklist}}) => {
	try {
		const {brews, problems} = checkBrews(files);
		let contentPolicy = null;
		try {
			contentPolicy = blocklistPolicy(blocklist);
		} catch (e) {
			problems.push(`Blocklist: ${e.message}`);
		}
		const loader = new FetchLoader(base, {skip: part === "bundle" ? BIG : []});
		const built = await buildCompendium(loader, brews, () => {}, {contentPolicy, imageHosts: IMAGE_HOSTS});
		if (part === "bundle") {
			for (const [id, {rows}] of Object.entries(built.report.brews)) if (rows.some(r => r.code === "clash")) problems.push(`${brews.find(b => b.id === id)?.name}: the site has this source already`);
			const {contentPolicy: policy} = built.bundle.meta;
			self.postMessage({result: {bundle: built.bundle, imageUrls: built.imageUrls, content: {files: built.bundle.meta.brews.length, blocked: policy.sources + policy.entities, problems}}});
		} else {
			const {monsterIndex, monsterStats, monsterList, gameTables, imageUrls} = built;
			self.postMessage({result: {monsterIndex, monsterStats: new Map(monsterStats.map(m => [m.k, m])), monsterList: {json: monsterList.json}, gameTables: {json: gameTables.json}, imageUrls}});
		}
	} catch (e) {
		self.postMessage({error: String(e.message)});
	}
};
