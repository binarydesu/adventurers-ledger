// The counter of a resource, on the sheet and in its action list.
import {useState} from "react";
import {useT} from "../i18n/index.js";
import {Pips} from "./ui.jsx";
import {parseCounterText} from "../lib/hp-input.js";

/**
 * A counter with markers for a few uses, and a meter with a typed change ("-5", "+3", "=10") for a large pool such as
 * Lay on Hands. `meter`: also a small pool gets the meter.
 */
export function Counter ({max, used, onSet, label, variant = "gem", meter = false}) {
	const t = useT();
	const [text, setText] = useState("");
	const [invalid, setInvalid] = useState(false);
	if (max <= 12 && !meter) return <Pips max={max} used={used} onSet={onSet} label={label} variant={variant} />;
	const left = max - used;
	const commit = () => {
		const next = parseCounterText(text, left, max);
		if (next == null) return setInvalid(true);
		onSet(max - next);
		setText("");
		setInvalid(false);
	};
	return <span className="counter">
		<span className="meter" role="img" aria-label={`${left} / ${max}`}><span style={{width: `${(left / max) * 100}%`}} /></span>
		<button type="button" className="btn btn-xs" onClick={() => onSet(Math.min(max, used + 1))} aria-label={`${label} -1`}>{"−"}</button>
		<b>{left}</b> / {max}
		<button type="button" className="btn btn-xs" onClick={() => onSet(Math.max(0, used - 1))} aria-label={`${label} +1`}>+</button>
		<input type="text" autoComplete="off" spellCheck={false} className={`counter__input${invalid ? " invalid" : ""}`} value={text} placeholder="−5 +3"
			aria-label={t("counter.change", {name: label})} aria-invalid={invalid}
			onChange={e => {
				setText(e.target.value);
				setInvalid(false);
			}} onKeyDown={e => e.key === "Enter" && commit()} />
	</span>;
}
