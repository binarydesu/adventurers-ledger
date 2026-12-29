// The field for the initiative value of a combatant.
import {useEffect, useState} from "react";
import {readInit} from "@shared/initiative.js";

/**
 * The typed value of one combatant. It counts on Enter and when the field loses the focus, so that the row does not move
 * while the user types.
 */
export function InitInput ({value, label, onCommit, onNext}) {
	const [text, setText] = useState(value == null ? "" : String(value));
	useEffect(() => setText(value == null ? "" : String(value)), [value]);
	const commit = () => {
		const next = readInit(text);
		if (next !== (value ?? null)) onCommit(next);
		else setText(value == null ? "" : String(value));
	};
	const enter = e => {
		if (e.key !== "Enter") return;
		e.preventDefault();
		onNext(e.currentTarget);
	};
	return <input type="number" inputMode="numeric" min={-20} max={60} className={`init-val${value == null ? " init-val--open" : ""}`}
		placeholder="–" value={text} aria-label={label} onFocus={e => e.currentTarget.select()} onChange={e => setText(e.target.value)} onBlur={commit}
		onKeyDown={enter} />;
}

/** Enter goes to the next field without a value, and back to the first one at the end. */
export function nextOpenField (from) {
	const fields = [...from.closest(".init-list").querySelectorAll(".init-val")];
	const at = fields.indexOf(from);
	const next = [...fields.slice(at + 1), ...fields.slice(0, at)].find(f => f.value === "");
	from.blur();
	next?.focus();
}
