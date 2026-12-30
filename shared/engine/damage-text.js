// The damage of an attack as a text, such as "1d8+3".

/** "1d8" with the modifier 3 is "1d8+3". */
export function withMod (die, mod) {
	if (!mod) return die;
	return `${die}${mod > 0 ? "+" : "-"}${Math.abs(mod)}`;
}

/** The average of one group of dice: 4.5 for "1d8". */
export function averageOf (die) {
	const m = /^(\d*)d(\d+)$/.exec(String(die));
	return m ? (Number(m[1] || 1) * (Number(m[2]) + 1)) / 2 : 0;
}
