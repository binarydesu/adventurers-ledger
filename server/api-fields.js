// Checks of single fields, and a save of several documents, for the routes of the API.
import {HttpError} from "./http.js";

/** A field that must be a text. Anything else counts as empty. */
export const textOf = v => (typeof v === "string" ? v : "");

export function strField (v, max, name, {required = false} = {}) {
	if (v == null || v === "") {
		if (required) throw new HttpError(400, "invalid", `${name} is required`);
		return null;
	}
	if (typeof v !== "string" || v.length > max) throw new HttpError(400, "invalid", `${name} is invalid`);
	return v;
}

export function sourcePolicyField (sp) {
	if (sp == null) return {mode: "all", list: []};
	const hasMode = ["all", "whitelist", "blacklist"].includes(sp.mode);
	const hasList = Array.isArray(sp.list) && sp.list.length <= 300;
	if (typeof sp !== "object" || !hasMode || !hasList) throw new HttpError(400, "invalid", "Invalid source policy");
	return {mode: sp.mode, list: sp.list.map(s => strField(s, 80, "source", {required: true}))};
}

/** Wait for all `saves`. When one of them failed, `repair` brings the other documents back in line with it. */
export const allSaved = async (saves, repair) => {
	const failed = (await Promise.allSettled(saves)).find(r => r.status === "rejected");
	if (!failed) return;
	await Promise.resolve(repair()).catch(() => {});
	throw failed.reason;
};
