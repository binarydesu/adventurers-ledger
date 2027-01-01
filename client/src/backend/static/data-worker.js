// Runs the data build of the server in a worker of the browser: first the part "bundle" without the big files, and the
// part "monsters" when a page needs it.
import "../../lib/test-page.js";
import {buildCompendium} from "../../../../server/data/compendium.js";
import {BIG, FetchLoader, monsterSources} from "./fetch-loader.js";
import {VERSIONS_FILE, markOf, pack} from "./built-data.js";
import {storedFile} from "./data-files.js";
import {blocklistPolicy, checkBrews} from "./site-content.js";

// Homebrew is input of anybody. As in the build of the server, no key of it can change how objects work.
Object.freeze(Object.prototype);

// The pictures of homebrew come from the hosts that the server allows by default.
const IMAGE_HOSTS = ["https://raw.githubusercontent.com"];

/**
 * `keep` says that the page stores the finished data: after {result} comes {built}, which is null when a file did not load.
 * `fresh` is for a build in the background. The page then needs only {built}.
 */
self.onmessage = async ({data: {part, base, login, styles, stored, files, blocklist, keep, fresh}}) => {
	try {
		const {brews, problems} = checkBrews(files);
		let contentPolicy = null;
		try {
			contentPolicy = blocklistPolicy(blocklist);
		} catch (e) {
			problems.push(`Blocklist: ${e.message}`);
		}
		const loader = new FetchLoader(base, {
			skip: part === "bundle" ? BIG : [], login, fresh, styles: part === "bundle" && styles !== false, ...(stored ? {fetchFile: storedFile} : {}),
		});
		const versions = keep && !stored ? loader.look(VERSIONS_FILE).catch(() => markOf({status: 0})) : null;
		const built = await buildCompendium(loader, brews, () => {}, {
			contentPolicy, imageHosts: IMAGE_HOSTS, monsterSources: part === "bundle" ? await monsterSources(loader) : [],
		});
		let result;
		if (part === "bundle") {
			for (const [id, {rows}] of Object.entries(built.report.brews)) {
				if (!rows.some(r => r.code === "clash")) continue;
				problems.push(`${brews.find(b => b.id === id)?.name}: the 5etools data has this source already`);
			}
			const {contentPolicy: policy} = built.bundle.meta;
			const content = {files: built.bundle.meta.brews.length, blocked: policy.sources + policy.entities, problems};
			result = {bundle: built.bundle, imageUrls: built.imageUrls, content};
		} else {
			const {monsterIndex, monsterStats, monsterList, gameTables, imageUrls} = built;
			result = {
				monsterIndex, monsterStats: new Map(monsterStats.map(m => [m.k, m])), monsterList: {json: monsterList.json},
				gameTables: {json: gameTables.json}, imageUrls,
			};
		}
		if (!fresh) self.postMessage({result});
		if (!keep) return;
		const marks = versions ? [...loader.marks, [VERSIONS_FILE, await versions]] : [];
		self.postMessage({built: loader.whole ? {packed: await pack(result), marks} : null});
	} catch (e) {
		const hint = /HTTP 401$/.test(e.message) ? ". The address wants a user name and a password, or the ones you entered are wrong." : "";
		self.postMessage({code: e.code, error: `${e.message}${hint}`});
	}
};
