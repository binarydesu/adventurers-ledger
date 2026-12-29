// Builds the compendium in a separate Node process. Homebrew is untrusted input: if processing it
// takes too long, needs too much memory or crashes, only this process dies. The server keeps
// serving the previous data and quarantines the homebrew that caused the failure.
//
// The job (including data source credentials) arrives over the IPC channel, never on the command line.

import {DataLoader} from "./loader.js";
import {buildCompendium} from "./compendium.js";
import {RemoteQueue} from "./request-queue.js";

// Defence in depth against prototype pollution while processing data.
Object.freeze(Object.prototype);

if (typeof process.send !== "function") {
	console.error("build-process.js must be started by the server");
	process.exit(2);
}
process.on("disconnect", () => process.exit(1));

/** Stops a build that would give the same data again. */
class Unchanged extends Error {}

const queue = new RemoteQueue(process);

function send (msg) {
	return new Promise(resolve => process.send(msg, () => resolve()));
}

process.once("message", async job => {
	const {loaderCfg, revalidate, onlyIfChanged, brews, contentPolicy, imageHosts} = job || {};
	let phase = "load";
	let loader = null;
	try {
		loader = new DataLoader(loaderCfg, queue);
		loader.forceRevalidate = Boolean(revalidate);
		const c = await buildCompendium(loader, Array.isArray(brews) ? brews : [], message => process.send({type: "log", message}), {
			contentPolicy,
			imageHosts,
			onPhase: p => {
				if (p === "process" && onlyIfChanged && !loader.changed) throw new Unchanged();
				phase = p;
				process.send({type: "phase", phase: p});
			},
		});
		await loader.forgetOtherSites();
		const counts = Object.fromEntries(Object.entries(c.bundle).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
		// All but the bundle itself: the server only sends its compressed text.
		const result = {
			json: c.json, gzip: c.gzip, etag: c.etag, sources: c.sources,
			monsterIndex: c.monsterIndex, monsterStats: c.monsterStats, monsterList: c.monsterList, gameTables: c.gameTables,
			imagePaths: c.imagePaths, imageUrls: c.imageUrls,
			warnings: c.warnings, report: c.report, officialCounts: c.officialCounts, counts,
		};
		await send({type: "done", stats: loader.stats, askedAt: loader.askedAt, result});
	} catch (e) {
		if (e instanceof Unchanged) await send({type: "done", stats: loader.stats, result: null});
		else await send({type: "error", phase, message: String(e?.message || e).slice(0, 500), stats: loader?.stats || null});
	}
	process.disconnect();
});
