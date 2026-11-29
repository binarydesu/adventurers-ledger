// The typed hit point field of the sheet, the Wild Shape form and the companions. It shows the current
// value. The player types "-5" (damage), "+8" (healing), "=12" or a plain number (set), or "t4" (temporary
// hit points). Enter or leaving the field applies the entry, Escape drops it.
import {useState} from "react";
import {parseHpText} from "../lib/hp-input.js";

/** `onApply(op)` gets {kind: "damage"|"heal"|"set"|"temp", n}. It returns false for a kind that it does not take. */
export function HpField ({value, label, title, disabled, onApply}) {
	const [text, setText] = useState("");
	const [invalid, setInvalid] = useState(false);
	const [editing, setEditing] = useState(false);
	const apply = () => {
		const raw = text.trim();
		setEditing(false);
		if (raw === "") return;
		const op = /^\d+$/.test(raw) ? {kind: "set", n: Number(raw)} : parseHpText(raw, "damage");
		if (!op || onApply(op) === false) return setInvalid(true);
		setText("");
		setInvalid(false);
	};
	return <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} className={`hp-current${invalid ? " invalid" : ""}`}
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
		}} />;
}
