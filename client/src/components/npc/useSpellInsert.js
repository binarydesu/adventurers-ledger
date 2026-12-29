// Puts a spell into the text of an entry, at the place of the cursor.
import {useRef, useState} from "react";
import {insertSpell} from "@shared/npc/npc-text.js";

/**
 * `remember` keeps the place of the cursor when the DM leaves a text, and `ask` opens the choice for one entry. While it is
 * open, `target` is {list, entry, from, to}. `add` puts the spell there, and `close` gives up.
 */
export function useSpellInsert ({set, find}) {
	const [target, setTarget] = useState(null);
	const cursors = useRef(new Map());

	const remember = (id, textarea) => cursors.current.set(id, [textarea.selectionStart, textarea.selectionEnd]);
	const ask = (list, entry) => {
		const [from, to] = cursors.current.get(entry.id) || [entry.text.length, entry.text.length];
		setTarget({list, entry, from, to});
	};
	/** Puts the spell where the cursor was, and the cursor behind it. */
	const add = spell => {
		const {list, entry, from, to} = target;
		const {at, ...part} = insertSpell(entry, {from, to}, spell);
		set(now => ({[list]: now[list].map(e => (e.id === entry.id ? {...e, ...part} : e))}));
		cursors.current.set(entry.id, [at, at]);
		setTarget(null);
		setTimeout(() => {
			const field = find(`${entry.id}-text`);
			field?.focus();
			field?.setSelectionRange(at, at);
		});
	};
	return {target, remember, ask, add, close: () => setTarget(null)};
}
