// The keys that change a roll while the player clicks, as on 5etools.

/**
 * "advantage" with Shift, "disadvantage" with Ctrl or Cmd, otherwise null. On a Mac, a click with Ctrl opens the menu of the
 * right mouse button and rolls nothing, so Cmd does it there.
 */
export function rollModeOfKeys (e) {
	if (e?.shiftKey) return "advantage";
	return e?.ctrlKey || e?.metaKey ? "disadvantage" : null;
}

/** The key for disadvantage on this computer, as its keyboard names it. */
export const disadvantageKey = (platform = globalThis.navigator?.platform) => (/^Mac/.test(platform || "") ? "Cmd" : "Ctrl");
