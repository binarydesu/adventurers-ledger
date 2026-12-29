// The backup file: one gzip-compressed JSON bundle with a checksum. This module makes it from the lists of the server
// and opens it again. It checks the form of the file and its limits. restore-read.js checks what is in the lists.

import zlib from "node:zlib";
import {promisify} from "node:util";
import {HttpError, jsonNestingDepth, sha256} from "./http.js";
import {bad, date, isObj, str} from "./backup-party.js";
import {DM_DOCS} from "../shared/dm-docs.js";

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const BACKUP_FORMAT = "adventurers-ledger-backup";
const BACKUP_VERSION = 1;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const TOP_KEYS = new Set(["format", "version", "createdAt", "appVersion", "passwordHashes", "counts", "sha256", "data"]);
/** The lists that each file has, in the order of the checks. */
const LISTS = ["users", "characters", "parties", "homebrew"];
const DATA_KEYS = new Set([...LISTS, "settings", ...DM_DOCS.map(kind => kind.key)]);
const SHA_RE = /^[0-9a-f]{64}$/;

/** The file with these lists: {buffer, counts}. */
export async function packBackup (data, {appVersion, passwordHashes}) {
	const dataJson = JSON.stringify(data);
	const counts = Object.fromEntries([...LISTS, ...DM_DOCS.map(kind => kind.key)].map(key => [key, data[key]?.length || 0]));
	const bundle = {
		format: BACKUP_FORMAT,
		version: BACKUP_VERSION,
		createdAt: new Date().toISOString(),
		appVersion,
		passwordHashes,
		counts,
		sha256: sha256(dataJson),
		data: null,
	};
	// Build the text by hand: the data text is already serialized, and the checksum covers exactly it.
	const head = JSON.stringify(bundle).replace(/"data":null\}$/, "");
	const buffer = await gzip(Buffer.from(`${head}"data":${dataJson}}`, "utf8"), {level: 6});
	return {buffer, counts};
}

async function unpack (buffer, maxBytes) {
	const isGzip = Buffer.isBuffer(buffer) && buffer.length >= 20 && buffer[0] === 0x1f && buffer[1] === 0x8b;
	if (!isGzip) throw bad("The file is not a backup (gzip expected)");
	const raw = await gunzip(buffer, {maxOutputLength: maxBytes}).catch(e => {
		if (e?.code === "ERR_BUFFER_TOO_LARGE") throw new HttpError(413, "too_large", "The backup is too large after unpacking");
		throw bad("The file is damaged (gzip failed)");
	});
	return raw.toString("utf8");
}

function parse (text, maxNesting) {
	if (jsonNestingDepth(text) > maxNesting) throw bad("The backup is nested too deeply");
	let forbidden = false;
	let bundle;
	try {
		bundle = JSON.parse(text, (key, value) => {
			if (FORBIDDEN_KEYS.has(key)) forbidden = true;
			return value;
		});
	} catch {
		throw bad("The file is damaged (JSON failed)");
	}
	if (forbidden) throw bad("The backup contains forbidden keys");
	return bundle;
}

function checkForm (bundle, limits) {
	if (!isObj(bundle) || bundle.format !== BACKUP_FORMAT) throw bad("The file is not an Adventurer's Ledger backup");
	if (bundle.version !== BACKUP_VERSION) {
		const version = typeof bundle.version === "number" ? bundle.version : "?";
		throw bad(`Unsupported backup version ${version}. This server reads version ${BACKUP_VERSION}.`);
	}
	for (const key of Object.keys(bundle)) if (!TOP_KEYS.has(key)) throw bad(`Unknown field "${key}" in the backup`);
	const {data} = bundle;
	if (!isObj(data)) throw bad("The backup has no data");
	for (const key of Object.keys(data)) if (!DATA_KEYS.has(key)) throw bad(`Unknown collection "${key}" in the backup`);
	for (const key of LISTS) {
		if (!Array.isArray(data[key])) throw bad(`The backup has no list of ${key}`);
		if (data[key].length > limits[key]) throw bad(`Too many ${key} in the backup (maximum ${limits[key]})`);
	}
}

const checksumFits = ({sha256: sum, data}) => typeof sum === "string" && SHA_RE.test(sum) && sum === sha256(JSON.stringify(data));

/** The bundle of a file: {createdAt, appVersion, passwordHashes, digest, data}. What the lists of `data` hold is not checked yet. */
export async function openBackup (buffer, limits) {
	const bundle = parse(await unpack(buffer, limits.unpackedBytes), limits.nesting);
	checkForm(bundle, limits);
	if (!checksumFits(bundle)) throw bad("The checksum does not match: the backup is damaged or was changed");
	return {
		createdAt: date(bundle.createdAt, "createdAt"),
		appVersion: str(bundle.appVersion, 40, "appVersion") || "unknown",
		passwordHashes: bundle.passwordHashes === true,
		digest: bundle.sha256,
		data: bundle.data,
	};
}
