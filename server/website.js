// The address of the operator's 5etools website, for links that open in the browser of a user.

// These hosts hand out single files. They have no pages that a link could open.
const FILE_HOSTS = new Set(["raw.githubusercontent.com", "github.com", "objects.githubusercontent.com", "cdn.jsdelivr.net"]);
const MAX_URL = 300;

/**
 * The website behind a data source (the result of DataLoader.describe, which never has credentials), or null.
 * The data files lie under "data/" of that address. There is no website for a folder or a file host, and none
 * for an address that only the server can reach, such as localhost or the name of a container.
 */
export function websiteOfSource (described) {
	if (described?.mode !== "url") return null;
	let u;
	try {
		u = new URL(described.location);
	} catch {
		return null;
	}
	const host = u.hostname.toLowerCase();
	const isThisMachine = host === "localhost" || host.endsWith(".localhost") || host.startsWith("127.") || host === "[::1]";
	const isLocalName = !host.includes(".") && !host.startsWith("[");
	if (isThisMachine || isLocalName || FILE_HOSTS.has(host)) return null;
	return `${u.origin}${u.pathname}`;
}

/** A typed website address without user name, password, query and fragment. "" for an empty field, null if invalid. */
export function cleanWebsiteUrl (value) {
	if (typeof value !== "string" || value.length > MAX_URL) return null;
	if (!value.trim()) return "";
	let u;
	try {
		u = new URL(value.trim());
	} catch {
		return null;
	}
	if (u.protocol !== "http:" && u.protocol !== "https:") return null;
	return `${u.origin}${u.pathname}`;
}
