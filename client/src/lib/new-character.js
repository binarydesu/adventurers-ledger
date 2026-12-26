// The character that the player makes right now. It is in the roster from the first step, so nothing is lost when the
// tab closes. Until the player opens the sheet, the builder has the button "Discard". It lives as long as the tab.
const KEY = "ledger.new-character";

export const newCharacterId = {
	is (id) {
		try {
			return sessionStorage.getItem(KEY) === id;
		} catch {
			return false; // storage not available: the roster can delete the character
		}
	},
	set (id) {
		try {
			sessionStorage.setItem(KEY, id);
		} catch { /* storage not available */ }
	},
	/** The character is complete or gone. */
	done (id) {
		if (this.is(id)) sessionStorage.removeItem(KEY);
	},
};
