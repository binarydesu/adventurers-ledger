// Runs the data build of the server in a worker of the browser: first the part "bundle" without the big files, and the
// part "monsters" when a page needs it.
import "../../lib/test-page.js";
import {buildCompendium} from "../../../../server/data/compendium.js";
import {BIG, FetchLoader, monsterSources} from "./fetch-loader.js";
import {storedFile} from "./data-files.js";
import {blocklistPolicy, checkBrews} from "./site-content.js";

// Homebrew is input of anybody. As in the build of the server, no key of it can change how objects work.
Object.freeze(Object.prototype);

// The pictures of homebrew come from the hosts that the server allows by default.
const IMAGE_HOSTS = ["https://raw.githubusercontent.com"];

self.onmessage = async ({data: {part, base, login, stored, files, blocklist}}) => {
	try {
		const {brews, problems} = checkBrews(files);
		let contentPolicy = null;
		try {
			contentPolicy = blocklistPolicy(blocklist);
		} catch (e) {
			problems.push(`Blocklist: ${e.message}`);
		}
		const loader = new FetchLoader(base, {skip: part === "bundle" ? BIG : [], login, ...(stored ? {fetchFile: storedFile} : {})});
		const built = await buildCompendium(loader, brews, () => {}, {contentPolicy, imageHosts: IMAGE_HOSTS, monsterSources: part === "bundle" ? await monsterSources(loader) : []});
		if (part === "bundle") {
			for (const [id, {rows}] of Object.entries(built.report.brews)) if (rows.some(r => r.code === "clash")) problems.push(`${brews.find(b => b.id === id)?.name}: the 5etools data has this source already`);
			const {contentPolicy: policy} = built.bundle.meta;
			self.postMessage({result: {bundle: built.bundle, imageUrls: built.imageUrls, content: {files: built.bundle.meta.brews.length, blocked: policy.sources + policy.entities, problems}}});
		} else {
			const {monsterIndex, monsterStats, monsterList, gameTables, imageUrls} = built;
			self.postMessage({result: {monsterIndex, monsterStats: new Map(monsterStats.map(m => [m.k, m])), monsterList: {json: monsterList.json}, gameTables: {json: gameTables.json}, imageUrls}});
		}
	} catch (e) {
		self.postMessage({code: e.code, error: `${e.message}${/HTTP 401$/.test(e.message) ? ". The address wants a user name and a password, or the ones you entered are wrong." : ""}`});
	}
};
