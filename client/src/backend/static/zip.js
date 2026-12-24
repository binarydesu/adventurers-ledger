// Reads a ZIP file in the browser. Only the list at its end and the wanted files come into memory, so a large ZIP
// also works on a phone. The file is untrusted: everything has a limit. This file has no browser code besides Blob and
// DecompressionStream, so tests can run it in Node.
const LIMITS = {
	entries: 65_534, // more needs the format ZIP64
	listBytes: 32 * 1024 * 1024,
	fileBytes: 80 * 1024 * 1024, // as in server/data/loader.js
};
const END = 0x06054b50;
const ENTRY = 0x02014b50;
const FILE = 0x04034b50;
const END_BYTES = 22;
const MAX_COMMENT = 65_535;

/** `code` names the text for the user: "zip.<code>" in en.js. */
export class ZipError extends Error {
	constructor (code) {
		super(`ZIP: ${code}`);
		this.code = code;
	}
}

const view = async (blob, from, to) => new DataView(await blob.slice(from, to).arrayBuffer());

/** The files of the ZIP: [{path, method, size, packed, offset}]. `size` is the size after unpacking. */
export async function listZip (blob) {
	const from = Math.max(0, blob.size - END_BYTES - MAX_COMMENT);
	const tail = await view(blob, from, blob.size);
	let end = tail.byteLength - END_BYTES;
	while (end >= 0 && tail.getUint32(end, true) !== END) end--;
	if (end < 0) throw new ZipError("notZip");
	const count = tail.getUint16(end + 10, true);
	const bytes = tail.getUint32(end + 12, true);
	const start = tail.getUint32(end + 16, true);
	if (count > LIMITS.entries || start === 0xffffffff || bytes > LIMITS.listBytes) throw new ZipError("tooLarge");
	if (start + bytes > blob.size) throw new ZipError("damaged");

	const list = await view(blob, start, start + bytes);
	const names = new TextDecoder();
	const files = [];
	let at = 0;
	for (let i = 0; i < count; i++) {
		if (at + 46 > list.byteLength || list.getUint32(at, true) !== ENTRY) throw new ZipError("damaged");
		const nameBytes = list.getUint16(at + 28, true);
		if (at + 46 + nameBytes > list.byteLength) throw new ZipError("damaged");
		files.push({
			path: names.decode(new Uint8Array(list.buffer, at + 46, nameBytes)),
			locked: Boolean(list.getUint16(at + 8, true) & 1),
			method: list.getUint16(at + 10, true),
			packed: list.getUint32(at + 20, true),
			size: list.getUint32(at + 24, true),
			offset: list.getUint32(at + 42, true),
		});
		at += 46 + nameBytes + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
	}
	return files;
}

/** One file as it is in the ZIP: {method, size, bytes}. `unpack` reads it. */
export async function readPacked (blob, {locked, method, packed, size, offset}) {
	if (locked) throw new ZipError("locked");
	if (![0, 8].includes(method)) throw new ZipError("damaged");
	if (size > LIMITS.fileBytes || packed > LIMITS.fileBytes) throw new ZipError("tooLarge");
	const head = await view(blob, offset, offset + 30);
	if (head.byteLength < 30 || head.getUint32(0, true) !== FILE) throw new ZipError("damaged");
	const from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
	const bytes = new Uint8Array(await blob.slice(from, from + packed).arrayBuffer());
	if (bytes.length !== packed) throw new ZipError("damaged");
	return {method, size, bytes};
}

/** The text of a file. It stops as soon as the file is larger than the list of the ZIP says. */
export async function unpack ({method, size, bytes}) {
	if (method === 0) return new TextDecoder().decode(bytes);
	const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
	const decoder = new TextDecoder();
	let text = "";
	let got = 0;
	try {
		for (;;) {
			const {done, value} = await reader.read();
			if (done) break;
			got += value.length;
			if (got > size) break;
			text += decoder.decode(value, {stream: true});
		}
	} catch {
		throw new ZipError("damaged");
	}
	if (got !== size) {
		reader.cancel().catch(() => {});
		throw new ZipError("damaged");
	}
	return text + decoder.decode();
}
