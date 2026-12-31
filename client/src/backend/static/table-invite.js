// What a browser asks the table behind an invite link before it is a player there: the party, and the rules data and the
// homebrew of the DM. Each question has a connection of its own, which ends after the answer.
import {ApiError} from "../../lib/api-error.js";
import {readInvitedId, readInvitedParty, readSourceOffer} from "./answers.js";
import {Channel, greetHost} from "./channel.js";
import {parseInvite, settingsOf} from "./invite.js";
import {TableLine, checked, tableClosed, tableFailed} from "./table-line.js";

/** The homebrew that comes over one connection, in characters. More would end the connection (channel.js). */
export const MAX_BREWS_SIZE = 8e6;

/** The parts of an invite link: {code, secret}. */
export function inviteOf (text) {
	const invite = parseInvite(text);
	if (!invite) throw new ApiError(400, "invalid", "This is not an invite link. Copy the whole link from your DM.");
	return invite;
}

/** A connection to the table behind an invite, before this browser is a player there. */
export async function visit (transport, invite, options) {
	let line;
	try {
		line = await transport.connect(invite.code, options);
	} catch (e) {
		// The broker answered that nobody has this address, or there was no answer at all.
		if (!e.type || e.type === "peer-unavailable") throw tableClosed();
		throw new ApiError(503, "no_connection", "The app cannot reach the service that joins the browsers. Check your internet connection and try again.");
	}
	const channel = new Channel(line);
	try {
		await greetHost(channel, {mode: "invite", key: invite.secret});
	} catch (e) {
		if (e.refused) throw new ApiError(404, "not_found", "This invite is not valid any more. Ask your DM for a new link.");
		throw tableFailed("The connection to the table of the DM ended too early. Try again.");
	}
	return channel;
}

/** Ask the table behind an invite something: `questions(ask)` with `ask(path, body)`. */
async function askInvite (transport, text, questions, options) {
	const channel = await visit(transport, inviteOf(text), options);
	const line = new TableLine(channel);
	try {
		return await questions((path, body) => line.ask("POST", path, body));
	} finally {
		channel.close();
	}
}

/**
 * The party behind an invite, for a new character: {name, ruleset, sourcePolicy, brews}. While the table is closed, the
 * link itself says it, and the party has `closed`. `brews` has the abbreviations of the homebrew of the DM.
 */
export async function look (transport, text) {
	const settings = settingsOf(text);
	const brews = settings ? {brews: settings.brews} : {};
	try {
		return await askInvite(transport, text, async ask => {
			const {party} = await ask("/table/party") || {};
			return {party: {...checked(() => readInvitedParty(party)), ...brews}};
		}, {once: Boolean(settings)});
	} catch (e) {
		if (e.status !== 503 || !settings) throw e;
		return {party: {...readInvitedParty(settings.party), ...brews, closed: true}};
	}
}

/** The id of the party behind the connection of an invite, or null when the app of the DM is too old to say it. */
export async function askInvitedId (ask) {
	try {
		const {party} = await ask("/table/party") || {};
		return readInvitedId(party);
	} catch (e) {
		if (e.status === 404) return null;
		throw e;
	}
}

/** The id of the party behind an invite, or null as in `askInvitedId`. */
export const invitedId = (transport, text) => askInvite(transport, text, askInvitedId);

/** Where the DM behind an invite has the rules data from, or null when the DM does not share it. */
export async function sourceOf (transport, text) {
	try {
		return await askInvite(transport, text, askSource);
	} catch (e) {
		const source = e.status === 503 ? settingsOf(text)?.source : null;
		if (source) return source;
		throw e;
	}
}

async function askSource (ask) {
	try {
		const {source} = await ask("/table/source") || {};
		return checked(() => readSourceOffer(source));
	} catch (e) {
		if (e.status === 404) return null;
		throw e;
	}
}

/**
 * The homebrew files of the DM with these ids: {files: [{id, name, text}]}, in this order. A file that does not fit
 * into this connection stays out, so the page asks again for the rest. A file that is not there any more stays out too.
 */
export function brewsOf (transport, text, ids) {
	return askInvite(transport, text, async ask => {
		const {source} = await ask("/table/source") || {};
		const files = [];
		let left = MAX_BREWS_SIZE;
		const offered = checked(() => readSourceOffer(source)).brews;
		for (const wanted of Array.isArray(ids) ? ids : []) {
			const {id, name, size} = offered.find(b => b.id === wanted) || {size: Infinity};
			if (size > left) continue;
			left -= size;
			try {
				files.push({id, name, text: await askFile(ask, id, size)});
			} catch (e) {
				if (e.status !== 404) throw e; // the DM deleted the file in the meantime, and the other files still count
			}
		}
		return {files};
	});
}

/** The text of one homebrew file, which comes in parts. */
async function askFile (ask, id, size) {
	let text = "";
	while (text.length < size) {
		const part = (await ask("/table/homebrew", {id, at: text.length}))?.text;
		if (typeof part !== "string" || !part || text.length + part.length > size) {
			throw tableFailed("The table sent an answer that this app does not understand: not a file");
		}
		text += part;
	}
	return text;
}
