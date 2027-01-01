// A QR code (ISO/IEC 18004) of a text, as a square of dark and light modules. Byte mode only, with the text as UTF-8, and
// the error correction levels L and M. The app has its own encoder, so that an invite link goes to no other service.

// Codewords of error correction in each block, and the number of blocks, for the versions 1 to 40.
const LEVELS = {
	M: {
		bits: 0,
		ecPerBlock: [
			10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26,
			26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
		],
		blocks: [
			1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
			17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
		],
	},
	L: {
		bits: 1,
		ecPerBlock: [
			7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28,
			28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
		],
		blocks: [
			1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8,
			8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25,
		],
	},
};
const MAX_VERSION = 40;

/** The product of two numbers in the field GF(256) of the QR standard. */
function multiply (x, y) {
	let product = 0;
	for (let bit = 7; bit >= 0; bit--) {
		product = (product << 1) ^ ((product >>> 7) * 0x11d);
		product ^= ((y >>> bit) & 1) * x;
	}
	return product;
}

/** The divisor of Reed-Solomon for `degree` codewords of error correction, without its leading 1. */
function divisorOf (degree) {
	const divisor = new Array(degree).fill(0);
	divisor[degree - 1] = 1;
	let root = 1;
	for (let i = 0; i < degree; i++) {
		for (let j = 0; j < degree; j++) divisor[j] = multiply(divisor[j], root) ^ (divisor[j + 1] ?? 0);
		root = multiply(root, 2);
	}
	return divisor;
}

function errorCorrection (data, divisor) {
	const rest = new Array(divisor.length).fill(0);
	for (const byte of data) {
		const factor = byte ^ rest.shift();
		rest.push(0);
		divisor.forEach((coefficient, i) => {
			rest[i] ^= multiply(coefficient, factor);
		});
	}
	return rest;
}

/** The number of modules for data and error correction, without the fixed patterns. */
function rawModules (version) {
	let count = (16 * version + 128) * version + 64;
	if (version >= 2) {
		const align = Math.floor(version / 7) + 2;
		count -= (25 * align - 10) * align - 55;
		if (version >= 7) count -= 36;
	}
	return count;
}

const dataCodewords = (version, {ecPerBlock, blocks}) => Math.floor(rawModules(version) / 8) - ecPerBlock[version - 1] * blocks[version - 1];
const countBits = version => version < 10 ? 8 : 16;

/** The smallest version that takes `length` bytes, with level M if one does, else with level L. Null when none does. */
function sizeFor (length) {
	for (const level of [LEVELS.M, LEVELS.L]) {
		for (let version = 1; version <= MAX_VERSION; version++) {
			if (4 + countBits(version) + 8 * length <= 8 * dataCodewords(version, level)) return {version, level};
		}
	}
	return null;
}

/** The bytes of the data area: mode, length, the text and the padding. */
function dataBytes (bytes, version, level) {
	const bits = [];
	const push = (value, length) => {
		for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
	};
	push(0b0100, 4); // byte mode
	push(bytes.length, countBits(version));
	for (const byte of bytes) push(byte, 8);
	const capacity = 8 * dataCodewords(version, level);
	push(0, Math.min(4, capacity - bits.length)); // the end mark
	push(0, (8 - bits.length % 8) % 8);
	for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
	return Array.from({length: bits.length / 8}, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
}

/** The data in blocks, each with its error correction, mixed in the order of the symbol. */
function codewords (data, version, level) {
	const blockCount = level.blocks[version - 1];
	const total = Math.floor(rawModules(version) / 8);
	const shortCount = blockCount - total % blockCount;
	const shortLength = Math.floor(total / blockCount) - level.ecPerBlock[version - 1];
	const divisor = divisorOf(level.ecPerBlock[version - 1]);
	let start = 0;
	const blocks = Array.from({length: blockCount}, (_, i) => {
		const block = data.slice(start, start += shortLength + (i < shortCount ? 0 : 1));
		return {data: block, ec: errorCorrection(block, divisor)};
	});
	const mix = lists => Array.from({length: Math.max(...lists.map(l => l.length))}, (_, i) => lists.filter(l => i < l.length).map(l => l[i])).flat();
	return [...mix(blocks.map(b => b.data)), ...mix(blocks.map(b => b.ec))];
}

function alignmentPositions (version) {
	if (version === 1) return [];
	const count = Math.floor(version / 7) + 2;
	const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
	const size = version * 4 + 17;
	return [6, ...Array.from({length: count - 1}, (_, i) => size - 7 - (count - 2 - i) * step)];
}

/** An empty symbol. `fixed` marks the modules of the patterns, which take no data and no mask. */
function emptySymbol (size) {
	const grid = () => Array.from({length: size}, () => new Array(size).fill(false));
	const dark = grid();
	const fixed = grid();
	const set = (x, y, value) => {
		dark[y][x] = value;
		fixed[y][x] = true;
	};
	return {size, dark, fixed, set};
}

/** A BCH code: `value` with its check bits. */
function withCheckBits (value, checkLength, generator) {
	let rest = value;
	for (let i = 0; i < checkLength; i++) rest = (rest << 1) ^ ((rest >>> (checkLength - 1)) * generator);
	return (value << checkLength) | rest;
}

/** The level and the mask, two times. */
function drawFormat ({size, set}, level, mask) {
	const bits = withCheckBits((level.bits << 3) | mask, 10, 0x537) ^ 0x5412;
	const bit = i => Boolean((bits >>> i) & 1);
	for (let i = 0; i <= 5; i++) set(8, i, bit(i));
	set(8, 7, bit(6));
	set(8, 8, bit(7));
	set(7, 8, bit(8));
	for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
	for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
	for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
	set(8, size - 8, true);
}

function drawVersion ({size, set}, version) {
	if (version < 7) return;
	const bits = withCheckBits(version, 12, 0x1f25);
	for (let i = 0; i < 18; i++) {
		const value = Boolean((bits >>> i) & 1);
		const a = size - 11 + i % 3;
		const b = Math.floor(i / 3);
		set(a, b, value);
		set(b, a, value);
	}
}

/** The timing lines, the three corners with their light border, and the small alignment squares. */
function drawPatterns (symbol, version) {
	const {size, set} = symbol;
	const ring = (x, y) => Math.max(Math.abs(x), Math.abs(y)); // the distance from the middle of a square
	for (let i = 0; i < size; i++) {
		set(6, i, i % 2 === 0);
		set(i, 6, i % 2 === 0);
	}
	for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
		for (let y = -4; y <= 4; y++) {
			for (let x = -4; x <= 4; x++) {
				if (cx + x >= 0 && cx + x < size && cy + y >= 0 && cy + y < size) set(cx + x, cy + y, ring(x, y) !== 2 && ring(x, y) !== 4);
			}
		}
	}
	const positions = alignmentPositions(version);
	const last = positions.length - 1;
	positions.forEach((cy, row) => positions.forEach((cx, column) => {
		// Three of the places have a corner there.
		if ((row === 0 && (column === 0 || column === last)) || (row === last && column === 0)) return;
		for (let y = -2; y <= 2; y++) {
			for (let x = -2; x <= 2; x++) set(cx + x, cy + y, ring(x, y) !== 1);
		}
	}));
}

/** Fills the free modules with the bits, in pairs of columns, up and down from the right. */
function drawData ({size, dark, fixed}, bytes) {
	let i = 0;
	for (let right = size - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5; // the timing line
		const upward = ((right + 1) & 2) === 0;
		for (let step = 0; step < size; step++) {
			const y = upward ? size - 1 - step : step;
			for (const x of [right, right - 1]) {
				if (fixed[y][x] || i >= bytes.length * 8) continue;
				dark[y][x] = Boolean((bytes[i >>> 3] >>> (7 - (i & 7))) & 1);
				i++;
			}
		}
	}
}

const MASKS = [
	(x, y) => (x + y) % 2 === 0,
	(x, y) => y % 2 === 0,
	x => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => x * y % 2 + x * y % 3 === 0,
	(x, y) => (x * y % 2 + x * y % 3) % 2 === 0,
	(x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0,
];

/** Turns over the data modules that the mask names. A second call undoes it. */
function applyMask ({size, dark, fixed}, mask) {
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (!fixed[y][x] && MASKS[mask](x, y)) dark[y][x] = !dark[y][x];
		}
	}
}

/** How hard a symbol is to read, by the four rules of the standard. A lower number is better. */
function penalty (dark) {
	const size = dark.length;
	const lines = [
		...dark.map(row => row.map(Number).join("")),
		...dark.map((_, x) => dark.map(row => Number(row[x])).join("")),
	];
	let score = 0;
	for (const line of lines) {
		for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) score += run.length - 2;
		// A pattern that looks like a corner, with the light border of the symbol.
		score += 40 * [...`0000${line}0000`.matchAll(/(?=00001011101|10111010000)/g)].length;
	}
	let darkCount = 0;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (dark[y][x]) darkCount++;
			if (x && y && dark[y][x] === dark[y - 1][x] && dark[y][x] === dark[y][x - 1] && dark[y][x] === dark[y - 1][x - 1]) score += 3;
		}
	}
	return score + 10 * (Math.ceil(Math.abs(darkCount * 20 - size * size * 10) / (size * size)) - 1);
}

/** The QR code of `text` as rows of booleans (true is dark), without the light border. Null when the text is too long. */
export function qrCode (text) {
	const bytes = new TextEncoder().encode(text);
	const fit = sizeFor(bytes.length);
	if (!fit) return null;
	const {version, level} = fit;
	const symbol = emptySymbol(version * 4 + 17);
	drawPatterns(symbol, version);
	drawVersion(symbol, version);
	drawFormat(symbol, level, 0); // keeps the place free for the data
	drawData(symbol, codewords(dataBytes(bytes, version, level), version, level));
	const scores = MASKS.map((_, mask) => {
		applyMask(symbol, mask);
		drawFormat(symbol, level, mask);
		const score = penalty(symbol.dark);
		applyMask(symbol, mask);
		return score;
	});
	const best = scores.indexOf(Math.min(...scores));
	applyMask(symbol, best);
	drawFormat(symbol, level, best);
	return symbol.dark;
}
