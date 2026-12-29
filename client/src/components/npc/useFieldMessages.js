// Which fields may show their message: the ones that the DM has left.
import {useRef, useState} from "react";

/**
 * `left` has the keys of these fields. A field calls `leave` when the DM leaves it, and the form calls `onPress` for each
 * press of the pointer. `only` shows the messages of these fields and no other, and `hide` takes one away.
 */
export function useFieldMessages () {
	const [left, setLeft] = useState({});
	const press = useRef(null); // the fields that the DM left with the press that is not over yet

	/** A message moves what is below it. It waits for the end of the click, or the button moves away from the pointer. */
	const show = keys => setLeft(now => ({...now, ...Object.fromEntries(keys.map(k => [k, true]))}));
	const leave = key => (press.current ? press.current.push(key) : setTimeout(() => show([key])));
	const onPress = () => {
		if (press.current) return;
		press.current = [];
		const end = () => {
			for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, end);
			setTimeout(() => {
				show(press.current);
				press.current = null;
			});
		};
		for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, end);
	};
	const only = keys => setLeft(Object.fromEntries(keys.map(k => [k, true])));
	const hide = key => setLeft(now => ({...now, [key]: false}));
	return {left, leave, onPress, only, hide};
}
