// The homebrew, the prerelease content and the blocklist that the user has set on the pages of the 5etools site. Its
// own scripts read them from the browser storage. The files are from anybody, so the worker checks them as the server
// checks an upload (checkBrews).
import {DataService} from "../../../../server/datasvc.js";
import {hasContent} from "../../../../server/homebrew-file.js";
import {BLOCKLIST_LIMITS, parseBlocklist} from "../../../../shared/engine/blocklist.js";

const MAX_FILES = 100;

/** Read from the page. A site without these scripts has no such content. `other` has the names of the files with adventures and books only. */
export async function readSiteContent (site = globalThis) {
	const files = [];
	const problems = [];
	const other = [];
	for (const util of [site.PrereleaseUtil, site.BrewUtil2]) {
		try {
			for (const {head, body} of await util?.pGetBrew() || []) {
				const name = String(body?._meta?.sources?.[0]?.full || head?.filename || "Homebrew").slice(0, 120);
				if (hasContent(body)) files.push({name, text: JSON.stringify(body)});
				else other.push(name);
			}
		} catch (e) {
			problems.push(`Homebrew: ${e.message}`);
		}
	}
	let blocklist = [];
	try {
		await site.ExcludeUtil?.pInitialise();
		blocklist = site.ExcludeUtil?.getList() || [];
	} catch (e) {
		problems.push(`Blocklist: ${e.message}`);
	}
	return {files, blocklist, problems, other};
}

/**
 * Let the site load homebrew and prerelease content by the source abbreviations, from the repository that is set there. The
 * site also loads the files that a file needs. Gives the abbreviations that no file has.
 */
export async function addSiteBrews (sources, site = globalThis) {
	const missing = [];
	for (const source of sources) if (!await addSiteBrew(source, site)) missing.push(source);
	return missing;
}

async function addSiteBrew (source, site) {
	for (const util of [site.BrewUtil2, site.PrereleaseUtil]) {
		try {
			const has = async () => (await util.pGetBrew()).some(({body}) => body?._meta?.sources?.some(s => s.json === source));
			if (await has()) return true; // another file needed it
			const url = await util.pGetSourceUrl(source);
			if (!url) continue;
			await util.pAddBrewFromUrl(url);
			if (await has()) return true;
		} catch { /* the site has no such function, or the repository does not answer */ }
	}
	return false;
}

class Checker extends DataService {
	constructor () {
		super({store: null, cfg: {maxHomebrewMb: 50}});
	}

	/** The data build compares the sources with the files of this site, which are the only official ones here. */
	isOfficialSource () {
		return false;
	}
}

/** The files that the data build can use, and the reasons for the others. */
export function checkBrews (files) {
	const checker = new Checker();
	const brews = [];
	const problems = [];
	files.slice(0, MAX_FILES).forEach(({name, text}, i) => {
		try {
			brews.push({id: `brew${i}`, name, data: checker.validateHomebrew(text).data});
		} catch (e) {
			problems.push(`${name}: ${e.message}`);
		}
	});
	if (files.length > MAX_FILES) problems.push(`Only the first ${MAX_FILES} homebrew files count`);
	return {brews, problems};
}

/** The blocklist as the content policy of the data build. */
export function blocklistPolicy (list) {
	if (!list.length) return null;
	const sources = [...new Set(list.map(e => e?.source).filter(s => typeof s === "string"))];
	const parsed = parseBlocklist({fileType: "content-blocklist", blocklist: list.slice(0, BLOCKLIST_LIMITS.entries)}, sources);
	return {mode: "blacklist", sources: parsed.sources, entities: parsed.entities};
}
