// The drawings of the crest parts as plain data. All shapes are made for this app: no game content and no book art.
//
// A shape is {d, k, tf}: `d` is an SVG path. `k` says how to draw it:
//   (none) a body: filled with the color of the part, with a dark outline
//   "ink"  filled dark, "line" a thin dark line, "tube" a thick line in the color with a dark outline (`w` is its width)
//   "trim" a body in the color of the metal trim
// `tf` is an SVG transform.

/** A closed polygon from the points of its right half. The left half is the mirror image around the line x = 24. */
const sym = points => {
	const left = points.filter(([x]) => x !== 24).map(([x, y]) => [48 - x, y]).reverse();
	return `M${[...points, ...left].map(p => p.join(" ")).join("L")}Z`;
};
const circle = (x, y, r, ry = r) => `M${x - r} ${y}A${r} ${ry} 0 1 0 ${x + r} ${y}A${r} ${ry} 0 1 0 ${x - r} ${y}Z`;
const rect = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const round = n => Math.round(n * 10) / 10;
/** A star around x, y. `twist` turns it by a part of a full turn. */
const star = (n, x, y, outer, inner, twist = 0) => {
	const points = Array.from({length: n * 2}, (_, i) => {
		const a = Math.PI * 2 * (i / (n * 2) + twist) - Math.PI / 2;
		const r = i % 2 ? inner : outer;
		return `${round(x + Math.cos(a) * r)} ${round(y + Math.sin(a) * r)}`;
	});
	return `M${points.join("L")}Z`;
};
/** A gear: teeth with flat tops. */
const gear = (n, x, y, outer, inner) => {
	const points = Array.from({length: n * 4}, (_, i) => {
		const a = Math.PI * 2 * ((i + 0.5) / (n * 4)) - Math.PI / 2;
		const r = i % 4 < 2 ? inner : outer;
		return `${round(x + Math.cos(a) * r)} ${round(y + Math.sin(a) * r)}`;
	});
	return `M${points.join("L")}Z`;
};
const ink = d => ({d, k: "ink"});
const line = d => ({d, k: "line"});
const tube = (d, w = 3) => ({d, k: "tube", w});
const trim = d => ({d, k: "trim"});
/** The shapes and their mirror image around x = `axis`. */
const both = (shapes, axis = 24) => shapes.flatMap(s => [s, {...s, tf: `matrix(-1 0 0 1 ${axis * 2} 0)`}]);

const SWORD = [
	{d: sym([[24, 1], [27.5, 7], [27.5, 31], [24, 31]])}, line("M24 7V28"), trim(rect(22.3, 33, 3.4, 9)), trim("M13 30H35V34H13Z"), trim(circle(24, 44, 3)),
];
const turned = (shapes, tf) => shapes.map(s => ({...s, tf}));

/** The main figures in a box of 48 x 48. */
export const FIGURE_ART = {
	sword: SWORD,
	swords: [...turned(SWORD, "rotate(38 24 27)"), ...turned(SWORD, "rotate(-38 24 27)")],
	dagger: [{d: sym([[24, 47], [30, 34], [29, 19], [24, 19]])}, line("M24 22V41"), trim("M10 13C14 18 34 18 38 13L36 20C30 22 18 22 12 20Z"), trim(rect(22, 5, 4, 11)), trim(circle(24, 4, 3.2))],
	axe: [trim(rect(22.3, 2, 3.4, 44)), ...both([{d: "M26 9C32 9 36 6 39 2C47 11 47 25 39 34C36 29 32 27 26 27Z"}, line("M39.5 6C43.5 13 43.5 23 39.5 30")])],
	hammer: [trim(rect(22, 18, 4, 28)), {d: "M8 6L12 4H36L40 6V18L36 21H12L8 18Z"}, line("M13 4.5V20.5M35 4.5V20.5"), trim(rect(20, 2, 8, 21))],
	bow: [line("M13 5V43"), {d: "M12 2C30 4 40 14 40 24C40 34 30 44 12 46L11 42C26 40 34 32 34 24C34 16 26 8 11 6Z"}, trim(rect(33, 20, 8, 8)), tube("M4 24H38", 2), {d: "M47 24L37 19V29Z"}, {d: "M9 24L3 18.5H0L4 24L0 29.5H3Z"}],
	trident: [tube("M24 8V46", 3), tube("M10 10V17C10 27 38 27 38 17V10", 3), {d: "M24 0L29 10H19Z"}, ...both([{d: "M38 3L42.5 13H33.5Z"}])],
	helm: [{d: "M10 24C10 10 17 3 24 3C31 3 38 10 38 24V39L29 46H19L10 39Z"}, ink("M13 21H35V26H26.5V39H21.5V26H13Z"), line("M24 3V20M14 41L18 35M34 41L30 35"), trim("M22 1H26V20H22Z")],
	gauntlet: [{d: "M12 19C12 13 16 11 18 12C19 8 24 8 25 11C27 8 31 9 31.5 12C34 10 38 12 38 16V26C38 31 35 34 34 36H16C15 33 10 31 10 25C10 22 11 20 12 19Z"}, line("M18.5 13V22M25 12V22M31.5 13V22M12 23H29C32 25 29 29 26 29H20"), trim("M13 35H37L40 46H10Z"), line("M15 40H35")],
	tower: [{d: "M9 4H16V9H20V4H28V9H32V4H39V16L35 20V45H13V20L9 16Z"}, ink("M19.5 45V35C19.5 29 28.5 29 28.5 35V45Z"), ink("M22.5 20H25.5V27H22.5Z"), line("M10 16H38M14 32H18M30 26H34M30 38H34M14 24H17")],
	anvil: [{d: "M2 12H42V19C34 19 30 23 29 29L37 37V43H11V37L19 29C18 23 8 22 2 12Z"}, line("M12 18H40M16 37H32")],
	gear: [{d: gear(8, 24, 24, 23, 17)}, ink(circle(24, 24, 7.5)), line(circle(24, 24, 12))],

	wolf: [{d: sym([[24, 14], [30, 12], [39, 1], [43, 20], [46, 30], [37, 32], [31, 41], [24, 47]])}, line("M39 6L38 17L33 14M9 6L10 17L15 14"), ...both([ink("M28 24L38 21L34 27Z"), line("M37 32L30 29")]), ink(sym([[24, 37], [28.5, 37], [26, 41], [24, 43]])), line("M24 18V33")],
	bear: [...both([{d: circle(37, 11, 7)}, ink(circle(37, 11, 3))]), {d: "M24 7C36 7 43 16 43 27C43 39 34 46 24 46C14 46 5 39 5 27C5 16 12 7 24 7Z"}, {d: circle(24, 34, 10, 8.5)}, ink("M18.5 29H29.5C29 33 26 34.5 24 34.5C22 34.5 19 33 18.5 29Z"), line("M24 34V38M18 38C20 41 23 40 24 38C25 40 28 41 30 38"), ...both([ink(circle(33, 22, 2.6))])],
	lion: [{d: star(14, 24, 24, 24, 17.5)}, line(star(14, 24, 24, 20, 15, 0.036)), {d: "M24 10C32 10 36 15 36 23C36 32 31 39 24 39C17 39 12 32 12 23C12 15 16 10 24 10Z"}, ...both([ink("M27 21L34 18L32 23Z"), line("M27 22L27 29")]), ink("M20 28H28L24 32.5Z"), line("M24 32V34M18.5 34C20 37 23 36 24 34C25 36 28 37 29.5 34")],
	stag: [...both([tube("M27 20C27 11 39 13 41 1M32 13.5L30 3M38.5 9.5L47 6", 2.6)]), {d: sym([[24, 18], [28, 18], [38, 16], [34, 23], [30, 26], [28, 40], [24, 47]])}, ...both([ink(circle(29, 25, 1.7))]), ink(sym([[24, 40], [27, 40], [24, 44]])), line("M24 22V36")],
	dragon: [...both([{d: "M29 13C31 7 36 3 44 1C41 6 41 11 38 16Z"}, {d: "M35 19L47 17L41 23L46 28L36 29Z"}]), {d: sym([[24, 9], [29, 13], [37, 17], [36, 27], [31, 33], [30, 43], [24, 47]])}, ...both([ink("M27 24L35 19.5L33 26Z"), ink("M26.5 38L29 36L28.5 40Z"), line("M31 33L26 31")]), line("M24 12V30M20.5 16L24 19L27.5 16M21 22L24 25L27 22")],
	ram: [{d: sym([[24, 11], [31, 13], [33, 25], [29, 40], [24, 46]])}, ...both([tube("M29 13C36 3 47 9 46 21C45 32 34 34 34 26C34 21 40 20 40.5 24", 5), ink(circle(29, 23, 2))]), ink(sym([[24, 38], [27.5, 37], [24, 42]])), line("M24 16V32")],
	owl: [{d: "M24 9C33 9 38 6 42 1C45 14 45 46 24 47C3 46 3 14 6 1C10 6 15 9 24 9Z"}, ...both([{d: circle(32.5, 18, 8)}, ink(circle(32, 18, 4)), line("M36 30C40 34 40 40 36 44")]), trim("M24 20L28 25L24 30L20 25Z"), line("M17 34C19 37 22 37 24 34C26 37 29 37 31 34M19 40C21 42 23 42 24 40C25 42 27 42 29 40")],
	raven: [tube("M25 34V45M31 33V44M21 45H28M28 44H35", 1.6), {d: "M47 12L36 14C38 28 34 36 24 37L12 47L13 39L2 42C8 34 9 20 22 12C22 5 28 2 33 3C36 4 37 7 38 9Z"}, ink(circle(32, 8.5, 1.7)), line("M22 14C30 18 30 28 14 37M20 20C24 22 22 28 13 33")],
	serpent: [tube("M8 45H36C44 45 44 35 34 34L18 31C8 29 9 18 19 18H27C33 18 34 13 32 9", 6), {d: "M24 8C24 2 31 0 36 2C41 4 45 7 45 9C42 12 27 15 24 8Z"}, ink(circle(35, 6, 1.7)), line("M44 9L48 12M46.5 10.5L48 8")],
	paw: [{d: "M24 23C33 23 39 32 38 39C36 47 29 43 24 43C19 43 12 47 10 39C9 32 15 23 24 23Z"}, ...both([{d: circle(30, 11, 5, 7)}, {d: circle(41, 20, 4.5, 6.5)}])],

	sun: [{d: star(16, 24, 24, 24, 14)}, {d: circle(24, 24, 11)}, ...both([ink(circle(28, 22, 1.6))]), line("M19 27C21 31 27 31 29 27")],
	moon: [{d: "M31 2A22 22 0 1 0 46 31A18 18 0 0 1 31 2Z"}, {d: star(5, 37, 13, 7, 3)}],
	star: [{d: star(8, 24, 24, 24, 9.5)}, line("M24 5V43M5 24H43M13 13L35 35M35 13L13 35"), {d: circle(24, 24, 5)}],
	flame: [{d: "M25 1C28 12 41 18 41 31C41 41 33 47 24 47C15 47 7 41 7 31C7 23 12 20 13 12C17 14 19 18 20 21C24 16 27 9 25 1Z"}, ink("M25 22C27 29 33 31 33 37C33 42 29 45 24 45C19 45 15 42 15 37C15 33 18 32 19 28C21 29 22 31 22.5 33C25 31 26 27 25 22Z")],
	eye: [{d: "M1 25C12 8 36 8 47 25C36 42 12 42 1 25Z"}, ink(circle(24, 25, 10)), {d: circle(24, 25, 6)}, ink("M24 18L26.5 25L24 32L21.5 25Z"), line("M12 10L9 4M24 6V0M36 10L39 4")],
	mountain: [{d: "M0 43L17 8L26 25L32 15L48 43Z"}, ink("M17 8L23 20L18 25L14 20L10 23Z"), ink("M32 15L36.5 23L32 26L28 22Z"), line("M24 43L30 32")],
	tree: [trim("M20 28H28L28 38L36 46H12L20 38Z"), {d: "M24 1C33 1 37 7 36 12C45 13 47 25 39 29C36 35 28 34 24 30C20 34 12 35 9 29C1 25 3 13 12 12C11 7 15 1 24 1Z"}, line("M16 15C18 12 22 12 24 15M27 22C29 19 33 19 35 22M13 24C15 22 18 22 20 24")],
	leaf: [{d: "M24 1C41 11 43 31 24 41C5 31 7 11 24 1Z"}, line("M24 8V47M24 18L33 13M24 18L15 13M24 27L35 21M24 27L13 21M24 35L31 31M24 35L17 31")],
	lotus: [...both([{d: "M24 41C36 42 46 36 47 25C37 24 27 30 24 41Z"}, {d: "M24 39C36 35 42 23 40 10C30 14 23 25 24 39Z"}]), {d: "M24 3C33 13 33 30 24 40C15 30 15 13 24 3Z"}, line("M24 12V32M12 45H36")],
	rose: [{d: star(5, 24, 25, 24, 13, 0.1)}, ...[0, 72, 144, 216, 288].map(a => ({d: circle(24, 12, 9), tf: `rotate(${a} 24 25)`})), {d: circle(24, 25, 9)}, trim(circle(24, 25, 4.5)), ...[0, 72, 144, 216, 288].map(a => ({d: "M24 6V12", k: "line", tf: `rotate(${a} 24 25)`}))],
	mushroom: [{d: "M18 24H30L33 42C33 47 15 47 15 42Z"}, {d: "M2 27C2 11 13 2 24 2C35 2 46 11 46 27C36 31 12 31 2 27Z"}, ink(circle(15, 17, 4)), ink(circle(27, 10, 3.4)), ink(circle(35, 20, 3.6)), line("M22 33V41M27 33V39")],

	chalice: [{d: "M10 4H38C38 21 34 27 27 29V36L36 41V46H12V41L21 36V29C14 27 10 21 10 4Z"}, line("M11 10H37M14 42H34"), trim("M24 12L28 18L24 24L20 18Z")],
	book: [{d: "M24 11C17 5 9 5 1 8V41C9 38 17 38 24 43C31 38 39 38 47 41V8C39 5 31 5 24 11Z"}, line("M24 11V43M6 15C11 13.5 15 14 19 16.5M6 22C11 20.5 15 21 19 23.5M6 29C11 27.5 15 28 19 30.5M42 15C37 13.5 33 14 29 16.5M42 22C37 20.5 33 21 29 23.5M42 29C37 27.5 33 28 29 30.5")],
	hourglass: [{d: "M12 6H36C36 17 27 19 27 24C27 29 36 31 36 42H12C12 31 21 29 21 24C21 19 12 17 12 6Z"}, ink("M16 14H32C30 18 26 19 24 23C22 19 18 18 16 14Z"), ink("M15 41C16 36 22 36 24 32C26 36 32 36 33 41Z"), trim(rect(7, 1, 34, 6)), trim(rect(7, 41, 34, 6))],
	potion: [{d: "M19 6H29V18L41 37C44 43 40 47 35 47H13C8 47 4 43 7 37L19 18Z"}, ink("M14 31H34L38 38C40 42 38 44 35 44H13C10 44 8 42 10 38Z"), trim(rect(16, 1, 16, 6)), {d: circle(20, 37, 2.6)}, {d: circle(28, 35, 2)}],
	lyre: [line("M19 13V34M24 13V34M29 13V34"), ...both([{d: "M28 38C44 34 45 16 36 2L31 5C37 17 36 28 24 31V38Z"}]), trim(rect(9, 9, 30, 4)), trim("M17 37H31L33 46H15Z")],
	mask: [{d: "M3 7C15 12 33 12 45 7C47 28 38 46 24 47C10 46 1 28 3 7Z"}, ...both([ink("M28 20C32 15 38 16 40 20C37 24 31 24 28 20Z"), line("M29 14C32 11 37 11 40 13")]), ink("M12 29C18 34 30 34 36 29C34 40 28 42 24 42C20 42 14 40 12 29Z")],
	feather: [{d: "M44 1C22 3 7 19 10 39C28 38 43 24 44 1Z"}, line("M3 47L38 9M16 33L14 24M22 27L20 16M28 20L27 10M16 33L26 32M22 27L33 25M28 20L38 17")],
	skull: [{d: "M24 2C37 2 45 11 45 22C45 29 41 32 37 34V45H11V34C7 32 3 29 3 22C3 11 11 2 24 2Z"}, ...both([ink("M28 20C32 16 40 18 40 24C40 29 30 31 28 26Z")]), ink("M24 28L27.5 35H20.5Z"), line("M18 38V45M24 38V45M30 38V45")],
	key: [{d: `${circle(24, 11, 11)}`}, ink(circle(24, 11, 5)), {d: "M21.5 21H26.5V31H36V36H31V39H36V45H26.5V47H21.5Z"}],
	anchor: [tube("M24 13V44M7 28C8 39 16 44 24 44C32 44 40 39 41 28", 4), tube("M14 17H34", 4), tube(circle(24, 6.5, 4.5), 3), ...both([{d: "M41 22L47 32L35 32Z"}])],
	die: [{d: "M24 1L45 12.5V35.5L24 47L3 35.5V12.5Z"}, line("M24 1V11M45 12.5L38 33M45 35.5L38 33M24 47V33M3 35.5L10 33M3 12.5L10 33M24 11L45 12.5M24 11L3 12.5M10 33L24 47L38 33"), {d: "M24 11L38 33H10Z"}, ink("M24 18L27 24.5L24 30.5L21 24.5Z")],
};

/** The small figures beside the main figure, in a box of 24 x 24. */
export const ACCENT_ART = {
	stars: [{d: star(5, 12, 13, 12, 5)}],
	discs: [{d: circle(12, 12, 9)}, line(circle(12, 12, 4))],
	moons: [{d: "M16 1A11.5 11.5 0 1 0 23 17A10 10 0 0 1 16 1Z"}],
	diamonds: [{d: "M12 0L21 12L12 24L3 12Z"}],
	crosses: [{d: "M9 1H15V9H23V15H15V23H9V15H1V9H9Z"}],
	drops: [{d: "M12 0C15 7 20 11 20 16A8 8 0 0 1 4 16C4 11 9 7 12 0Z"}],
	leaves: [{d: "M12 0C22 7 22 17 12 24C2 17 2 7 12 0Z"}, line("M12 6V22")],
};

/** The outline of the shield. The whole picture is a box of 120 x 130. */
export const SHIELD_ART = {
	heater: "M26 30H94V62C94 84 78 99 60 108C42 99 26 84 26 62Z",
	round: circle(60, 67, 38),
	kite: "M60 25C77 25 93 32 93 45C93 73 75 97 60 112C45 97 27 73 27 45C27 32 43 25 60 25Z",
	spanish: "M27 30H93V72C93 94 78 106 60 106C42 106 27 94 27 72Z",
	french: "M27 30H93V92C93 99 88 101 78 101C68 101 62 104 60 111C58 104 52 101 42 101C32 101 27 99 27 92Z",
	swiss: "M26 29C36 36 49 36 60 28C71 36 84 36 94 29V62C94 84 78 99 60 108C42 99 26 84 26 62Z",
	hex: "M60 25L95 44V88L60 108L25 88V44Z",
	oval: circle(60, 67, 34, 41),
	tournament: "M25 35L43 28L60 34L77 28L95 35C89 45 90 54 94 64C95 86 78 100 60 109C42 100 25 86 26 64C30 54 31 45 25 35Z",
};

const stripes = (count, make) => Array.from({length: count}, (_, i) => make(i)).join("");
const squares = (size, shift) => stripes(10, r => stripes(10, c => ((r + c) % 2 ? rect(round(60 + (c - 5) * size + shift), round(66 + (r - 5) * size), size, size) : "")));

/** The second color on the shield. "plain" has none. */
export const FIELD_ART = {
	plain: "",
	pale: rect(60, 0, 60, 130),
	fess: rect(0, 67, 120, 63),
	bend: "M0 6L120 126V130H0Z",
	sinister: "M120 6L0 126V130H120Z",
	chevron: "M0 118L60 62L120 118V130H0Z",
	quarterly: rect(60, 0, 60, 67) + rect(0, 67, 60, 63),
	saltire: "M60 67L0 7V-20H120V7ZM60 67L0 127V140H120V127Z",
	gyronny: "M60 67L0 7V67ZM60 67V-10H120V7ZM60 67H120V127ZM60 67V140H0V127Z",
	barry: stripes(4, i => rect(0, 38 + i * 20, 120, 10)),
	paly: stripes(4, i => rect(33 + i * 16.5, 0, 8.25, 130)),
	bendy: stripes(6, i => `M${-60 + i * 30} 0h15l130 130h-15Z`),
	chequy: squares(11, 0),
	lozengy: stripes(6, r => stripes(6, c => `M${20 + c * 16} ${22 + r * 18}l8 9l-8 9l-8 -9Z`)),
	pile: "M28 0H92L60 104Z",
	cross: rect(51, 0, 18, 130) + rect(0, 52, 120, 18),
	bar: rect(0, 53, 120, 28),
	sash: "M-4 22L22 -4L124 98L98 124Z",
	wavy: "M0 67C10 58 20 58 30 67C40 76 50 76 60 67C70 58 80 58 90 67C100 76 110 76 120 67V130H0Z",
	embattled: "M0 70H29V60H41V70H54V60H66V70H79V60H91V70H120V130H0Z",
	flanks: circle(20, 66, 24, 34) + circle(100, 66, 24, 34),
	rays: stripes(8, i => {
		const at = a => `${round(60 + Math.cos(a) * 90)} ${round(67 + Math.sin(a) * 90)}`;
		return `M60 67L${at(Math.PI / 4 * i)}L${at(Math.PI / 4 * i + Math.PI / 8)}Z`;
	}),
};

/** What stands on the shield. `figure` uses a main figure in a small size. */
export const TOP_ART = {
	crown: [trim("M42 29L38 9L49 17L60 4L71 17L82 9L78 29Z"), line("M42 24H78"), ...both([{d: circle(82, 8, 2.8)}, {d: circle(70, 26.5, 1.8)}], 60), {d: circle(60, 4.5, 3.2)}],
	battlement: [trim("M38 30V9H47V15H55.5V9H64.5V15H73V9H82V30Z"), line("M38 20H82M47 20V30M60 20V30M73 20V30M53 15V20M67 15V20")],
	helm: [{d: "M60 1C70 -2 78 3 80 12C75 8 68 7 60 7Z"}, trim("M44 31V18C44 8 51 3 60 3C69 3 76 8 76 18V31Z"), ink("M48 17H72V21H62.5V29H57.5V21H48Z"), line("M60 3V17")],
	horns: both([{d: "M64 30C82 30 92 18 85 1C82 11 74 17 62 19Z"}, line("M74 27L70 17.5M82 20L77 13")], 60),
	antlers: both([tube("M63 31C66 18 82 21 83 2M72 21L69 8M79.5 14L90 10", 3)], 60),
	plume: [{d: "M60 30C50 20 48 8 60 0C72 8 70 20 60 30Z"}, ...both([{d: "M62 30C62 16 72 8 86 8C86 20 76 29 62 30Z"}, line("M65 27C70 20 75 15 82 12")], 60), line("M60 6V27")],
	flame: {figure: "flame", size: 32},
	star: {figure: "star", size: 32},
	moon: [{d: "M42 6A18.5 18.5 0 1 0 78 6A21 21 0 0 1 42 6Z"}],
	skull: {figure: "skull", size: 29},
	dragon: {figure: "dragon", size: 33},
	raven: {figure: "raven", size: 32},
	die: {figure: "die", size: 30},
};

/** Leaves along a curve from the bottom of the shield up its right side. */
const LAUREL = Array.from({length: 8}, (_, i) => {
	const a = Math.PI * (0.42 - i * 0.092);
	const x = round(60 + Math.cos(a) * 48);
	const y = round(68 + Math.sin(a) * 48);
	const turn = Math.round(a * 180 / Math.PI);
	return [{d: "M0 0C5 -6 13 -6 17 0C13 4 5 4 0 0Z", tf: `translate(${x} ${y}) rotate(${turn - 48})`, k: "leaf"}, {d: "M0 0C5 -5 11 -5 14 0C11 4 5 4 0 0Z", tf: `translate(${x} ${y}) rotate(${turn - 118})`, k: "leaf"}];
}).flat();

/** A shape on the right with the same shape on the left. A leaf has a transform of its own, so the pair is a group. */
const pair = shapes => [{group: shapes}, {group: shapes, tf: "matrix(-1 0 0 1 120 0)"}];

/** What stands behind the shield. */
export const SIDE_ART = {
	laurel: pair([tube("M64 117C98 112 116 84 107 40", 1.6), ...LAUREL]),
	wings: pair([{d: "M88 52C100 40 112 26 116 4C121 18 120 32 116 42C120 41 121 44 120 48C118 58 114 63 110 66C113 66 115 68 114 71C110 80 104 84 99 86C101 88 100 91 97 92C93 94 89 94 86 93Z"}, line("M116 42C110 52 102 58 94 61M110 66C104 73 98 76 92 77M99 86C96 87 93 87 90 86")]),
	swords: pair(turned(SWORD, "translate(60 68) rotate(46) scale(2.5 3.3) translate(-24 -24)")),
	spears: pair([tube("M22 128L104 14", 2.6), {d: "M112 2L110 18L99 11Z"}, {d: "M100 20L118 30L108 34L112 43L91 33Z"}]),
	cloth: pair([{d: "M88 34C98 24 112 28 117 40C109 39 108 46 114 54C107 53 105 60 112 70C104 69 102 76 108 86C99 85 95 92 98 102C88 100 82 94 80 86Z"}, line("M96 36C102 42 98 50 102 58M94 56C100 62 96 70 99 78M90 76C95 80 92 88 93 95")]),
	tentacles: pair([tube("M84 92C100 104 118 96 114 82C111 73 101 77 105 84", 5), tube("M88 70C104 78 119 66 114 52C110 43 100 49 105 56", 5), tube("M88 46C98 50 112 42 110 26C108 16 97 19 100 27", 5)]),
	sunburst: [{d: star(24, 60, 67, 60, 42), k: "trim"}],
};

/** What stands under the shield. The ribbon has room for one letter. */
export const BASE_ART = {
	ribbon: [...both([{d: "M88 105L112 100L106 109L113 117L88 121Z"}], 60), {d: "M22 102C44 113 76 113 98 102V117C76 129 44 129 22 117Z"}],
	gem: [trim("M46 104H74L80 112L60 129L40 112Z"), {d: "M49 106.5H71L75.5 112L60 125L44.5 112Z"}, line("M44.5 112H75.5M54 106.5L52 112L60 125L68 112L66 106.5")],
	bones: both([{d: "M28 103C26 98 33 96 34 101L88 119C92 115 97 119 93 122C96 127 89 129 87 124L33 107C30 111 24 107 28 103Z"}], 60),
};
