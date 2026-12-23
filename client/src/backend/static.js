// The backend of the static edition: no server. The app is a page of a 5etools site, reads the data files of that
// site and keeps the characters in this browser. It has the same exports as `server.js`.
import {ApiError} from "../lib/api-error.js";
import {createLocalApi} from "./static/local-api.js";
import {IndexedDbStore} from "./static/store.js";

/** The folder of the 5etools site. The page lies beside its other pages. */
const SITE = new URL("./", document.baseURI);

/** Build the rules data in a worker, so that the page stays responsive. `part` is "bundle" or "monsters". */
function build (part) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL("./static/data-worker.js", import.meta.url), {type: "module"});
		const end = () => worker.terminate();
		worker.onmessage = ({data}) => {
			end();
			if (data.error) reject(new ApiError(503, "data_unavailable", data.error));
			else resolve(data.result);
		};
		worker.onerror = e => {
			end();
			reject(new ApiError(503, "data_unavailable", e.message || "The rules data could not be read"));
		};
		worker.postMessage({part, base: new URL("data/", SITE).href});
	});
}

/** Run `load` once and keep the result. A failed run does not count. */
function once (load) {
	let kept = null;
	return () => {
		kept ||= load().catch(e => {
			kept = null;
			throw e;
		});
		return kept;
	};
}

export const loadBundle = () => build("bundle");

const store = new IndexedDbStore();
const api = createLocalApi({store, monsters: once(() => build("monsters")), siteUrl: SITE.href});

export async function request (path, {method = "GET", body} = {}) {
	// The page keeps its objects. A copy goes to the store, as it does with a real server.
	return api(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
}

export const imageUrl = path => new URL(`img/${path.split("/").map(encodeURIComponent).join("/")}`, SITE).href;

/** The picture is part of the row, because there is no address for it. */
export const portraitUrl = (id, char) => (typeof char.portrait === "string" ? char.portrait : null);
