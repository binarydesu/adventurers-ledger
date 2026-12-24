// A minimal ZIP writer: deflate, UTF-8 names, unix permissions.
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

function dosDateTime (d) {
	const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
	const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
	return {time, date};
}

/**
 * `entries` are [path inside the zip, source path, unix mode], and `generated` are [path inside the zip, text]. All of
 * them go into `folder`, or to the top of the zip when it is empty. Returns the number of files.
 */
export async function writeZip (outFile, folder, entries, generated = []) {
	const chunks = [];
	const central = [];
	let offset = 0;
	const {time, date} = dosDateTime(new Date());
	async function addFile (zipPath, data, mode) {
		const nameBuf = Buffer.from(folder ? `${folder}/${zipPath}` : zipPath, "utf8");
		const crc = zlib.crc32(data);
		const deflated = zlib.deflateRawSync(data, {level: 9});
		const useDeflate = deflated.length < data.length;
		const body = useDeflate ? deflated : data;
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(0x0800, 6); // UTF-8 file names
		local.writeUInt16LE(useDeflate ? 8 : 0, 8);
		local.writeUInt16LE(time, 10);
		local.writeUInt16LE(date, 12);
		local.writeUInt32LE(crc, 14);
		local.writeUInt32LE(body.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(nameBuf.length, 26);
		local.writeUInt16LE(0, 28);
		chunks.push(local, nameBuf, body);
		const cen = Buffer.alloc(46);
		cen.writeUInt32LE(0x02014b50, 0);
		cen.writeUInt16LE((3 << 8) | 20, 4); // made by: unix
		cen.writeUInt16LE(20, 6);
		cen.writeUInt16LE(0x0800, 8);
		cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
		cen.writeUInt16LE(time, 12);
		cen.writeUInt16LE(date, 14);
		cen.writeUInt32LE(crc, 16);
		cen.writeUInt32LE(body.length, 20);
		cen.writeUInt32LE(data.length, 24);
		cen.writeUInt16LE(nameBuf.length, 28);
		cen.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38); // regular file + permissions
		cen.writeUInt32LE(offset, 42);
		central.push(cen, nameBuf);
		offset += local.length + nameBuf.length + body.length;
	}

	entries.sort((a, b) => a[0].localeCompare(b[0]));
	for (const [zipPath, src, mode] of entries) await addFile(zipPath, await fs.readFile(src), mode);
	for (const [zipPath, text] of generated) await addFile(zipPath, Buffer.from(text, "utf8"), 0o644);
	const centralBuf = Buffer.concat(central);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length + generated.length, 8);
	end.writeUInt16LE(entries.length + generated.length, 10);
	end.writeUInt32LE(centralBuf.length, 12);
	end.writeUInt32LE(offset, 16);

	await fs.mkdir(path.dirname(outFile), {recursive: true});
	await fs.writeFile(outFile, Buffer.concat([...chunks, centralBuf, end]));
	return entries.length + generated.length;
}
