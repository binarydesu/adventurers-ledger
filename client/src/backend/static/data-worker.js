// Runs the data build of the server in a worker of the browser. The bestiary is half of all the data, and only
// companions and Wild Shape need it. So the first build leaves it out, and "monsters" is a second build.
import {buildCompendium} from "../../../../server/data/compendium.js";
import {FetchLoader} from "./fetch-loader.js";

self.onmessage = async ({data: {part, base}}) => {
	try {
		const loader = new FetchLoader(base, {skip: part === "bundle" ? ["bestiary"] : []});
		const built = await buildCompendium(loader, []);
		self.postMessage({result: part === "bundle" ? built.bundle : {list: JSON.parse(built.monsterList.json).monsters, stats: new Map(built.monsterStats.map(m => [m.k, m]))}});
	} catch (e) {
		self.postMessage({error: e.message});
	}
};
