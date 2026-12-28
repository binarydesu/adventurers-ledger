// The page with the legal notice and the privacy notice of the hosted edition. Name, address and email come from the
// environment of the build, so they are not in the repository, and a copy of somebody else does not have them.
import fs from "node:fs";
import path from "node:path";

const SOURCE = path.resolve(import.meta.dirname, "../client/legal-page.html");
const FIELDS = {name: "LEGAL_NAME", address: "LEGAL_ADDRESS", email: "LEGAL_EMAIL"};
const escape = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** The HTML of the page, or null when the build has none of the values. */
export function legalPage (env) {
	const values = Object.entries(FIELDS).map(([field, name]) => [field, (env[name] || "").trim()]);
	const missing = values.filter(([, value]) => !value).map(([field]) => FIELDS[field]);
	if (missing.length === values.length) return null;
	if (missing.length) throw new Error(`The legal notice is not complete. Set ${missing.join(" and ")} too.`);
	const text = Object.fromEntries(values.map(([field, value]) => [field, escape(value).replace(/\s*\r?\n\s*/g, "<br>\n")]));
	return fs.readFileSync(SOURCE, "utf8").replace(/\{\{(\w+)\}\}/g, (_, field) => text[field]);
}
