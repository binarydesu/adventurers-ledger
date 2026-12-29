// The picture of a crest. shared/crest.js picks the parts, lib/crest-art.js has the drawings.
import {useId} from "react";
import {ACCENT_ART, BASE_ART, FIELD_ART, FIGURE_ART, SHIELD_ART, SIDE_ART, TOP_ART} from "../../lib/crest-art.js";

export const TINCTURES = {
	gold: "#e8b93e", silver: "#e4e7ee", iron: "#8d95a3", copper: "#c47a45",
	red: "#b4262c", blue: "#23529f", green: "#22724a", purple: "#6b3391", black: "#33313c", teal: "#14808a",
	orange: "#d2691e", wine: "#74203f", sky: "#5a9fd6", olive: "#77802f", rose: "#c65b84", slate: "#56657a",
};
const INK = "#1b1922";
const LEAF = "#4c8f4a";
/** A dark figure has light lines. Otherwise its details would not show. */
const inkOn = color => (color === TINCTURES.black ? "#d5d8e2" : INK);

/** Shapes of lib/crest-art.js. `color` fills the bodies, `trim` is the color of the metal parts, `width` is the outline. */
function Shapes ({shapes, color, trim, width = 1.6}) {
	const ink = inkOn(color);
	return shapes.map((s, i) => {
		if (s.group) return <g key={i} transform={s.tf}><Shapes shapes={s.group} color={color} trim={trim} width={width} /></g>;
		if (s.k === "ink") return <path key={i} d={s.d} transform={s.tf} fill={ink} />;
		if (s.k === "line") return <path key={i} d={s.d} transform={s.tf} fill="none" stroke={ink} strokeWidth={width * 0.75} strokeLinecap="round"
			strokeLinejoin="round" />;
		if (s.k === "tube") return <g key={i} transform={s.tf} fill="none" strokeLinecap="round" strokeLinejoin="round">
			<path d={s.d} stroke={ink} strokeWidth={s.w + width * 2} />
			<path d={s.d} stroke={color} strokeWidth={s.w} />
		</g>;
		const fills = {__proto__: null, trim, leaf: LEAF};
		return <path key={i} d={s.d} transform={s.tf} fill={fills[s.k] || color} stroke={ink} strokeWidth={width} strokeLinejoin="round" />;
	});
}

function Rim ({kind, d, trim}) {
	const base = kind === "bold" || kind === "studded" || kind === "double" || kind === "rope" ? 7 : 4;
	return <g fill="none" strokeLinejoin="round">
		<path d={d} stroke={INK} strokeWidth={base + 2.6} />
		<path d={d} stroke={trim} strokeWidth={base} />
		{kind === "double" ? <path d={d} stroke={INK} strokeWidth="1.4" /> : null}
		{kind === "studded" ? <path d={d} stroke={INK} strokeWidth="3.4" strokeLinecap="round" strokeDasharray="0 9.2" /> : null}
		{kind === "rope" ? <path d={d} stroke={INK} strokeWidth={base} strokeDasharray="1.4 5.2" opacity="0.75" /> : null}
	</g>;
}

const ACCENT_PLACES = [[40, 45], [80, 45], [60, 95]];

/** The colors of the parts that are beside the shield, below it and on top of it. */
function sideColor (side, first, second) {
	if (side === "cloth") return first;
	if (side === "tentacles") return TINCTURES.purple;
	if (side === "laurel") return "#5d4a2f";
	return side === "spears" ? second : TINCTURES.silver;
}

function baseColor (base, second) {
	if (base === "bones") return TINCTURES.silver;
	return base === "gem" ? second : "#f1e7cf";
}

/** A top without a figure: horns, the moon or a plume. A plume must differ from the field. */
function topColor (top, {first, second, main, trim}) {
	if (top === "horns" || top === "antlers") return "#e9dcc0";
	if (top === "moon") return trim;
	return second === first ? main : second;
}

/** A top that is a figure. */
function topFigureColor (top, {first, trim}) {
	if (top === "flame") return TINCTURES.orange;
	if (top === "raven") return TINCTURES.black;
	if (top === "dragon") return first;
	return top === "star" ? trim : TINCTURES.silver;
}

/** The drawing for a finished set of parts, as `crestFor` returns it. */
export function CrestPicture ({parts, size, className = "", label}) {
	const clip = useId();
	const color1 = TINCTURES[parts.color1];
	const color2 = TINCTURES[parts.color2];
	const main = TINCTURES[parts.figureColor];
	const trim = TINCTURES[parts.trim];
	const shield = SHIELD_ART[parts.shield];
	const top = TOP_ART[parts.top];
	const accent = ACCENT_ART[parts.accent];
	const figureSize = accent ? 38 : 46;
	const middle = accent ? 66 : 65;
	return <svg className={`crest${className ? ` ${className}` : ""}`} viewBox="-6 -4 132 136" style={size ? {width: size, height: size} : undefined}
		role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"} focusable="false">
		<defs><clipPath id={clip}><path d={shield} /></clipPath></defs>
		{SIDE_ART[parts.side] ? <Shapes shapes={SIDE_ART[parts.side]} color={sideColor(parts.side, color1, color2)} trim={trim}
			width={parts.side === "swords" ? 0.8 : 1.6} /> : null}
		<g clipPath={`url(#${clip})`}>
			<rect x="-6" y="-4" width="132" height="136" fill={color1} />
			{FIELD_ART[parts.field] ? <path d={FIELD_ART[parts.field]} fill={color2} /> : null}
			<rect x="60" y="-4" width="66" height="136" fill="#000" opacity="0.13" />
		</g>
		<Rim kind={parts.rim} d={shield} trim={trim} />
		{accent ? ACCENT_PLACES.map(([x, y]) => <g key={`${x}-${y}`} transform={`translate(${x - 6} ${y - 6}) scale(0.5)`}>
			<Shapes shapes={accent} color={main} trim={trim} width={2.6} />
		</g>) : null}
		{parts.figure === "letter"
			? <text x="60" y={middle + figureSize * 0.36} textAnchor="middle" fontSize={figureSize * 1.1} fontWeight="700" fill={main} stroke={inkOn(main)}
				strokeWidth="3" paintOrder="stroke" strokeLinejoin="round" style={{fontFamily: "var(--font-name)"}}>{parts.letter}</text>
			: <g transform={`translate(${60 - figureSize / 2} ${middle - figureSize / 2}) scale(${figureSize / 48})`}>
				<Shapes shapes={FIGURE_ART[parts.figure]} color={main} trim={trim} width={2} />
			</g>}
		{BASE_ART[parts.base] ? <Shapes shapes={BASE_ART[parts.base]} color={baseColor(parts.base, color2)} trim={trim} width={1.6} /> : null}
		{parts.base === "ribbon" ? <text x="60" y="121.5" textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}
			style={{fontFamily: "var(--font-name)"}}>{parts.letter}</text> : null}
		{Array.isArray(top) ? <Shapes shapes={top} color={topColor(parts.top, {first: color1, second: color2, main, trim})} trim={trim} width={1.6} /> : null}
		{top && !Array.isArray(top) ? <g transform={`translate(${60 - top.size / 2} ${30 - top.size}) scale(${top.size / 48})`}>
			<Shapes shapes={FIGURE_ART[top.figure]} color={topFigureColor(parts.top, {first: color1, trim})} trim={trim} width={2.4} />
		</g> : null}
	</svg>;
}
