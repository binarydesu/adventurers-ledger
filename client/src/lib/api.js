// Fetch wrapper for the server API. Always sends the CSRF header; errors become ApiError.

export class ApiError extends Error {
	constructor (status, code, message) {
		super(message || code);
		this.status = status;
		this.code = code;
	}
}

export async function api (path, {method = "GET", body, signal} = {}) {
	const headers = {"X-Requested-With": "ledger"};
	if (body !== undefined) headers["Content-Type"] = "application/json";
	let res;
	try {
		res = await fetch(path, {method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: "same-origin", signal});
	} catch (e) {
		if (e.name === "AbortError") throw e;
		throw new ApiError(0, "network", "Server not reachable");
	}
	if (res.status === 204) return null;
	let data = null;
	try {
		data = await res.json();
	} catch { /* empty */ }
	if (!res.ok) throw new ApiError(res.status, data?.error || "error", data?.message || res.statusText);
	return data;
}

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
