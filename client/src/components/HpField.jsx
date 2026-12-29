// The typed hit point field of the sheet, the Wild Shape form and the companions. It shows the current
// value. The player types "-5" (damage), "+8" (healing), "=12" or a plain number (set), or "t4" (temporary
// hit points). Enter or leaving the field applies the entry, Escape drops it.
// The "−" and the "+" button beside the field change the value at once: by the number that is typed in the field, or by 1.
import {useRef, useState} from "react";
import {resistedDamage} from "@shared/engine/damage.js";
import {DAMAGE_TYPES, displayName} from "@shared/util.js";
import {useT} from "../i18n/index.js";
import {parseHpText} from "../lib/hp-input.js";

/**
 * `who` names the companion in the labels of the buttons. `onApply(op)` gets {kind: "damage"|"heal"|"set"|"temp", n},
 * with `step: true` for a click without a typed number. It returns false for a kind that it does not take.
 * `defense` has the lists {resist, immune}. While a number stands in the field, one button for each of these damage types
 * takes that number as damage of the type.
 */
export function HpField ({value, label, title, disabled, onApply, who = "", defense = null}) {
	const t = useT();
	const input = useRef(null);
	// The text also stands in a ref: a click on a sign changes it and leaves the field before the next render.
	const draft = useRef("");
	const [text, setShown] = useState("");
	const [invalid, setInvalid] = useState(false);
	const [editing, setEditing] = useState(false);
	const setText = next => {
		draft.current = next;
		setShown(next);
	};
	const apply = () => {
		const raw = draft.current.trim();
		setEditing(false);
		if (/^[+-]?$/.test(raw)) return;
		const op = /^\d+$/.test(raw) ? {kind: "set", n: Number(raw)} : parseHpText(raw, "damage");
		if (!op || onApply(op) === false) return setInvalid(true);
		setText("");
		setInvalid(false);
	};
	const sign = s => {
		const raw = editing ? draft.current.trim() : "";
		// The button decides the direction, also when the text has a sign already.
		const typed = /^[+\-−–—]?\s*(\d.*)$/.exec(raw);
		if (typed) setText(s + typed[1]);
		else if (!raw || /^[+\-−–—]$/.test(raw)) {
			setText("");
			setInvalid(false);
			onApply({kind: s === "-" ? "damage" : "heal", n: 1, step: true});
		}
		// Leaving the field applies the text and shows the new value.
		if (editing) input.current.blur();
	};
	// The field keeps the focus while the button is pressed. Otherwise it would apply the number as the new value.
	const signButton = (s, shown, name) => <button type="button" className="btn hp-sign" disabled={disabled || value === ""}
		aria-label={who ? `${name}: ${who}` : name} title={name}
		onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()} onClick={() => sign(s)}>{shown}</button>;
	const typed = editing ? Number(/^[-−–—]?\s*(\d{1,4})$/.exec(text.trim())?.[1] || 0) : 0;
	const types = typed ? [...new Set([...(defense?.immune || []), ...(defense?.resist || [])])].filter(type => DAMAGE_TYPES.includes(type)).sort() : [];
	const hit = type => {
		setText("");
		setInvalid(false);
		onApply({kind: "damage", n: typed, type});
		input.current.blur();
	};
	return <span className="hp-entry">
		{signButton("-", "−", t("sheet.hpDamage"))}
		<input ref={input} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} className={`hp-current${invalid ? " invalid" : ""}`}
			value={editing ? text : String(value)} disabled={disabled} aria-label={label} aria-invalid={invalid} title={title}
			onFocus={e => {
				setEditing(true);
				setText("");
				e.currentTarget.select();
			}}
			onChange={e => {
				setText(e.target.value);
				setInvalid(false);
			}}
			onBlur={() => editing && apply()}
			onKeyDown={e => {
				if (e.key === "Enter") e.currentTarget.blur();
				if (e.key === "Escape") {
					setText("");
					setEditing(false);
					e.currentTarget.blur();
				}
			}} />
		{signButton("+", "+", t("sheet.hpHeal"))}
		{types.length ? <span className="hp-hits" role="group" aria-label={t("sheet.hits", {n: typed})}>
			<span className="small muted">{t("sheet.hits", {n: typed})}</span>
			{types.map(type => <button key={type} type="button" className="btn btn-sm" onPointerDown={e => e.preventDefault()}
				onMouseDown={e => e.preventDefault()} onClick={() => hit(type)}>{t("sheet.hit", {
					type: displayName(type), damage: resistedDamage(typed, type, defense).damage
				})}</button>)}
		</span> : null}
	</span>;
}
