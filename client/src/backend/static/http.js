// Takes the place of server/http.js when the API of the server runs in the browser (client/vite.config.js). Errors, the
// router and the rate limits stay the ones of the server. Only the parts that need a Buffer of Node are different.
import {HttpError, assertObject, jsonNestingDepth} from "../../../../server/http.js";
import {sameText} from "./sha256.js";

export {HttpError, RateLimiter, Router, jsonNestingDepth, oneLine, quoted, sendJson} from "../../../../server/http.js";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** JSON text from somebody else: not too deep, and without keys that change the behavior of objects. */
export function parseJson (text) {
	if (jsonNestingDepth(text) > 64) throw new HttpError(400, "bad_json", "JSON nested too deeply");
	try {
		return JSON.parse(text, (k, v) => (FORBIDDEN_KEYS.has(k) ? undefined : v));
	} catch {
		throw new HttpError(400, "bad_json", "Invalid JSON");
	}
}

/** `req.text` is the body. A character of the text can take up to three bytes. */
export async function readJson (req, maxBytes = 64 * 1024) {
	if (req.text.length * 3 > maxBytes && new TextEncoder().encode(req.text).length > maxBytes) throw new HttpError(413, "too_large", "Request body too large");
	return req.text ? assertObject(parseJson(req.text)) : {};
}

export const timingSafeEqualStr = (a, b) => sameText(String(a), String(b));

export const randomToken = () => {
	throw new Error("Not available in the browser");
};
