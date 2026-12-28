// Outbound HTTP for the data source, with a guard against server-side request forgery.
//
// The data source may be on the local network (a NAS is the usual case) or on the same machine.
// It may not be a link-local, unspecified, multicast or cloud metadata address. The check runs on
// every connection, after DNS resolution (so DNS rebinding cannot get around it), and again for
// each redirect. IPv4 addresses hidden in IPv6 notation (IPv4-mapped, IPv4-compatible, NAT64,
// 6to4) are checked as IPv4.

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import {pipeline} from "node:stream";

// Cloud metadata services outside the link-local ranges.
const METADATA_V4 = new Set(["100.100.100.200"]); // Alibaba Cloud
const METADATA_V6 = new Set(["fd00:ec2:0:0:0:0:0:254", "fd20:ce:0:0:0:0:0:254"]); // AWS, Google Cloud

function v4Blocked (a, b, c, d) {
	if (a === 0) return true; // 0.0.0.0/8: unspecified, "this network"
	if (a === 169 && b === 254) return true; // link-local, includes 169.254.169.254
	if (a >= 224) return true; // multicast, reserved, broadcast
	return METADATA_V4.has(`${a}.${b}.${c}.${d}`);
}

/** The 8 16-bit words of an IPv6 address, or null. Zone ids (fe80::1%eth0) are ignored. */
export function ipv6Words (addr) {
	let s = String(addr).toLowerCase();
	const zone = s.indexOf("%");
	if (zone >= 0) s = s.slice(0, zone);
	if (!net.isIPv6(s)) return null;
	let tail = [];
	const m = /^(.*:)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(s);
	if (m) {
		const p = m[2].split(".").map(Number);
		tail = [(p[0] << 8) | p[1], (p[2] << 8) | p[3]];
		s = m[1].endsWith("::") ? m[1] : m[1].slice(0, -1);
	}
	const halves = s.split("::");
	if (halves.length > 2) return null;
	const hex = part => (part ? part.split(":").map(x => parseInt(x, 16)) : []);
	const head = hex(halves[0]);
	let words;
	if (halves.length === 2) {
		const rest = hex(halves[1]);
		const missing = 8 - head.length - rest.length - tail.length;
		if (missing < 0) return null;
		words = [...head, ...new Array(missing).fill(0), ...rest, ...tail];
	} else words = [...head, ...tail];
	if (words.length !== 8 || words.some(w => !Number.isInteger(w) || w < 0 || w > 0xffff)) return null;
	return words;
}

function embeddedV4 (hi, lo) {
	return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
}

/** True if a connection to this IP address is not allowed. */
export function isBlockedAddress (addr) {
	const s = String(addr || "").replace(/^\[|\]$/g, "");
	if (net.isIPv4(s)) return v4Blocked(...s.split(".").map(Number));
	const w = ipv6Words(s);
	if (!w) return true; // not an IP address at all
	const zeros = (from, to) => w.slice(from, to).every(x => x === 0);
	if (zeros(0, 8)) return true; // ::
	if (zeros(0, 7) && w[7] === 1) return false; // ::1, loopback
	if (zeros(0, 5) && w[5] === 0xffff) return v4Blocked(...embeddedV4(w[6], w[7])); // ::ffff:a.b.c.d
	if (zeros(0, 4) && w[4] === 0xffff && w[5] === 0) return v4Blocked(...embeddedV4(w[6], w[7])); // ::ffff:0:a.b.c.d
	if (zeros(0, 6)) return v4Blocked(...embeddedV4(w[6], w[7])); // ::a.b.c.d (deprecated)
	if (w[0] === 0x64 && w[1] === 0xff9b) {
		if (zeros(2, 6)) return v4Blocked(...embeddedV4(w[6], w[7])); // NAT64 64:ff9b::/96
		return true; // other NAT64 prefixes
	}
	if (w[0] === 0x2002) return v4Blocked(...embeddedV4(w[1], w[2])); // 6to4
	if (w[0] === 0x2001 && w[1] === 0) return true; // Teredo
	if ((w[0] & 0xffc0) === 0xfe80) return true; // link-local
	if ((w[0] & 0xff00) === 0xff00) return true; // multicast
	return METADATA_V6.has(w.map(x => x.toString(16)).join(":"));
}

export class BlockedAddressError extends Error {
	constructor (host) {
		super(`This address is not allowed as a data source (link-local, unspecified or metadata service): ${String(host).slice(0, 100)}`);
		this.name = "BlockedAddressError";
		this.code = "EADDRBLOCKED";
	}
}

/** dns.lookup with the address check. Node calls it for every new connection to a host name. */
export function guardedLookup (hostname, options, callback) {
	if (typeof options === "function") {
		callback = options;
		options = {};
	} else if (typeof options === "number") options = {family: options};
	const opts = {...options, all: true};
	dns.lookup(hostname, opts, (err, addresses) => {
		if (err) return callback(err);
		const list = Array.isArray(addresses) ? addresses : [];
		if (!list.length || list.some(a => isBlockedAddress(a.address))) return callback(new BlockedAddressError(hostname));
		if (options?.all) return callback(null, list);
		return callback(null, list[0].address, list[0].family);
	});
}

/** Throws BlockedAddressError if the host name resolves to (or is) a blocked address. */
export async function assertAllowedHost (hostname) {
	const host = String(hostname || "").replace(/^\[|\]$/g, "");
	if (!host) throw new BlockedAddressError("(empty)");
	if (net.isIP(host)) {
		if (isBlockedAddress(host)) throw new BlockedAddressError(host);
		return;
	}
	let addrs;
	try {
		addrs = await dns.promises.lookup(host, {all: true});
	} catch {
		return; // unresolvable now: the request itself fails later with a clear error
	}
	if (addrs.some(a => isBlockedAddress(a.address))) throw new BlockedAddressError(host);
}

function abortError (msg = "The request timed out") {
	const e = new Error(msg);
	e.name = "AbortError";
	return e;
}

function headerGetter (raw) {
	return {get: name => {
		const v = raw[String(name).toLowerCase()];
		if (v == null) return null;
		return Array.isArray(v) ? v.join(", ") : String(v);
	}};
}

/** The headers that another origin gets too. Every other one can hold a secret, whatever its name is. */
const PUBLIC_HEADERS = new Set(["accept", "accept-encoding", "user-agent", "if-none-match", "if-modified-since"]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/**
 * GET a URL. Returns {status, headers: {get(name)}, buf?}. The body is read (and decompressed)
 * only for 2xx answers, up to maxBytes. Redirects are followed up to maxRedirects times, each one
 * checked again. Another origin gets only the headers of PUBLIC_HEADERS, and never `siteHeaders`.
 */
export async function safeFetch (url, {headers = {}, siteHeaders = {}, maxBytes = 80 * 1024 * 1024, timeoutMs = 60_000, maxRedirects = 5} = {}) {
	let current = new URL(url);
	let hdrs = {...headers, ...siteHeaders};
	const deadline = Date.now() + timeoutMs;
	for (let hop = 0; ; hop++) {
		if (current.protocol !== "http:" && current.protocol !== "https:") throw new Error("Only http and https addresses are allowed");
		if (current.username || current.password) throw new Error("Addresses with credentials are not allowed");
		const host = current.hostname.replace(/^\[|\]$/g, "");
		if (net.isIP(host) && isBlockedAddress(host)) throw new BlockedAddressError(host);
		const res = await requestOnce(current, hdrs, deadline, maxBytes);
		if (REDIRECTS.has(res.status) && res.location) {
			if (hop >= maxRedirects) throw new Error("Too many redirects");
			const next = new URL(res.location, current);
			if (next.origin !== current.origin) {
				hdrs = Object.fromEntries(Object.entries(headers).filter(([k]) => PUBLIC_HEADERS.has(k.toLowerCase())));
			}
			current = next;
			continue;
		}
		return {status: res.status, headers: res.headers, buf: res.buf};
	}
}

function requestOnce (url, headers, deadline, maxBytes) {
	return new Promise((resolve, reject) => {
		const left = deadline - Date.now();
		if (left <= 0) return reject(abortError());
		const mod = url.protocol === "https:" ? https : http;
		let settled = false;
		const done = (fn, v) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			fn(v);
		};
		const req = mod.request(url, {method: "GET", headers: {"Accept-Encoding": "gzip, br", ...headers}, lookup: guardedLookup}, res => {
			const status = res.statusCode || 0;
			const get = headerGetter(res.headers);
			if (REDIRECTS.has(status) || status < 200 || status >= 300) {
				res.resume();
				return done(resolve, {status, headers: get, location: res.headers.location || null});
			}
			const len = Number(res.headers["content-length"] || 0);
			if (maxBytes && len > maxBytes) {
				res.destroy();
				return done(reject, new Error("too large"));
			}
			const enc = String(res.headers["content-encoding"] || "").trim().toLowerCase();
			let body = res;
			if (enc === "gzip" || enc === "x-gzip") body = zlib.createGunzip();
			else if (enc === "br") body = zlib.createBrotliDecompress();
			else if (enc === "deflate") body = zlib.createInflate();
			else if (enc && enc !== "identity") {
				res.destroy();
				return done(reject, new Error(`Unsupported content encoding: ${enc.slice(0, 20)}`));
			}
			if (body !== res) pipeline(res, body, () => {});
			const chunks = [];
			let total = 0;
			body.on("data", chunk => {
				total += chunk.length;
				// Also limits decompression bombs: the limit counts the decompressed bytes.
				if (maxBytes && total > maxBytes) {
					res.destroy();
					body.destroy();
					return done(reject, new Error("too large"));
				}
				chunks.push(chunk);
			});
			body.on("end", () => done(resolve, {status, headers: get, buf: Buffer.concat(chunks)}));
			body.on("error", e => done(reject, e));
			res.on("error", e => done(reject, e));
		});
		const timer = setTimeout(() => {
			req.destroy(abortError());
			done(reject, abortError());
		}, left);
		req.on("error", e => done(reject, e));
		req.end();
	});
}
