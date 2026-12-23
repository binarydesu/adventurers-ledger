// The API of the app. `@backend` is the Ledger server, or this browser in the static edition (client/vite.config.js).
import {request as api} from "@backend";

export {ApiError} from "./api-error.js";
export {api};

export const get = (p, o) => api(p, o);
export const post = (p, body) => api(p, {method: "POST", body: body ?? {}});
export const put = (p, body) => api(p, {method: "PUT", body});
export const patch = (p, body) => api(p, {method: "PATCH", body});
export const del = p => api(p, {method: "DELETE"});

/** Safe localStorage access (may throw in some contexts). */
export const storage = {
	get (k, dflt = null) {
		try {
			const v = localStorage.getItem(k);
			return v == null ? dflt : JSON.parse(v);
		} catch {
			return dflt;
		}
	},
	set (k, v) {
		try {
			localStorage.setItem(k, JSON.stringify(v));
		} catch { /* ignore */ }
	},
};
