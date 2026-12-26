// Reads single files out of a ZIP file without loading all of it. The list of a ZIP is at its end, so only this list and
// the wanted files come into memory. A copy of 5etools with all pictures can have several gigabytes.
// The file is untrusted: every size in it has a limit here.

const END = 0x06054b50;
const END_64 = 0x06064b50;
const LOCATOR_64 = 0x07064b50;
const ENTRY = 0x02014b50;
const FILE = 0x04034b50;
const STORED = 0;
const DEFLATED = 8;
const MAX_LIST_BYTES = 64 * 1024 * 1024;
/** The comment at the end of a ZIP has at most 65535 bytes. The last part has 22 bytes, and the locator of ZIP64 has 20. */
const TAIL_BYTES = 65535 + 22 + 20;
/** The largest unpacked file, as for the server (server/data/loader.js). */
export const MAX_FILE_BYTES = 80 * 1024 * 1024;

export class ZipError extends Error {}

async function bytesOf (blob, start, length) {
	if (!(start >= 0 && length >= 0 && start + length <= blob.size)) throw new ZipError("The ZIP file is damaged");
	return new Uint8Array(await blob.slice(start, start + length).arrayBuffer());
}
const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const long = (view, at) => Number(view.getBigUint64(at, true));

/** Where the list is: {start, length}. A ZIP with more than 4 GB or 65535 files has a second, larger end part (ZIP64). */
async function findList (blob) {
	const from = Math.max(0, blob.size - TAIL_BYTES);
	const view = viewOf(await bytesOf(blob, from, blob.size - from));
	let at = view.byteLength - 22;
	while (at >= 0 && view.getUint32(at, true) !== END) at--;
	if (at < 0) throw new ZipError("This is not a ZIP file");
	const list = {start: view.getUint32(at + 16, true), length: view.getUint32(at + 12, true)};
	if (at < 20 || view.getUint32(at - 20, true) !== LOCATOR_64) return list;
	const end = viewOf(await bytesOf(blob, long(view, at - 12), 56));
	if (end.getUint32(0, true) !== END_64) throw new ZipError("The ZIP file is damaged");
	return {start: long(end, 48), length: long(end, 40)};
}

/** The large numbers of an entry stand in its extra field, in this order and only when the normal field is full. */
function largeNumbers (view, at, end, entry) {
	while (at + 4 <= end) {
		const [id, length] = [view.getUint16(at, true), view.getUint16(at + 2, true)];
		at += 4;
		if (id === 1) {
			for (const key of ["size", "packed", "offset"]) {
				if (entry[key] !== 0xffffffff || at + 8 > end) continue;
				entry[key] = long(view, at);
				at += 8;
			}
			return;
		}
		at += length;
	}
}

/** All files of the ZIP: [{name, method, size, packed, offset, locked}]. `packed` is the size inside the ZIP. */
export async function listZip (blob) {
	const {start, length} = await findList(blob);
	if (length > MAX_LIST_BYTES) throw new ZipError("The ZIP file has too many files");
	const bytes = await bytesOf(blob, start, length);
	const view = viewOf(bytes);
	const decoder = new TextDecoder();
	const entries = [];
	for (let at = 0; at + 46 <= length && view.getUint32(at, true) === ENTRY;) {
		const nameEnd = at + 46 + view.getUint16(at + 28, true);
		const extraEnd = nameEnd + view.getUint16(at + 30, true);
		if (extraEnd > length) throw new ZipError("The ZIP file is damaged");
		const entry = {
			name: decoder.decode(bytes.subarray(at + 46, nameEnd)),
			method: view.getUint16(at + 10, true), size: view.getUint32(at + 24, true), packed: view.getUint32(at + 20, true),
			offset: view.getUint32(at + 42, true), locked: Boolean(view.getUint16(at + 8, true) & 1),
		};
		largeNumbers(view, nameEnd, extraEnd, entry);
		entries.push(entry);
		at = extraEnd + view.getUint16(at + 32, true);
	}
	return entries;
}

/** One file as it is in the ZIP: {method, size, bytes}. `unpackText` reads it. */
export async function takeFile (blob, {name, method, size, packed, offset, locked}) {
	if (locked) throw new ZipError("The ZIP file has a password");
	if (![STORED, DEFLATED].includes(method)) throw new ZipError(`${name}: the ZIP file uses a compression that the app cannot read`);
	if (size > MAX_FILE_BYTES || packed > MAX_FILE_BYTES) throw new ZipError(`${name}: the file is too large`);
	const head = viewOf(await bytesOf(blob, offset, 30));
	if (head.getUint32(0, true) !== FILE) throw new ZipError("The ZIP file is damaged");
	return {method, size, bytes: await bytesOf(blob, offset + 30 + head.getUint16(26, true) + head.getUint16(28, true), packed)};
}

/** The other way: a text in the form that `unpackText` reads. */
export async function packText (text) {
	const plain = new TextEncoder().encode(text);
	const bytes = new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
	return {method: DEFLATED, size: plain.length, bytes};
}

/** The text of a file. It stops when the file is larger than the ZIP says. */
export async function unpackText ({method, size, bytes}) {
	if (method === STORED) return new TextDecoder().decode(bytes);
	const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
	const decoder = new TextDecoder();
	let text = "";
	let length = 0;
	for (;;) {
		const {done, value} = await reader.read();
		if (done) break;
		length += value.length;
		if (length > size) {
			await reader.cancel();
			throw new ZipError("The ZIP file is damaged");
		}
		text += decoder.decode(value, {stream: true});
	}
	if (length !== size) throw new ZipError("The ZIP file is damaged");
	return text + decoder.decode();
}
