// The bar for hit points, on the sheet, on the party page and for companions.
import {hpBar} from "../lib/hp-input.js";

/** `label` says the numbers to a screen reader. Without it, the numbers stand beside the bar. */
export function HpBar ({cur, max, temp = 0, label}) {
	const {level, width, tempWidth} = hpBar(cur, max, temp);
	return <div className="hp-bar" {...(label ? {role: "img", "aria-label": label} : {"aria-hidden": true})}>
		<span className={level} style={{width: `${width}%`}} />
		{tempWidth ? <span className="hp-bar__temp" style={{width: `${tempWidth}%`}} /> : null}
	</div>;
}
