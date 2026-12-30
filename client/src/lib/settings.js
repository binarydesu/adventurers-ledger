// The settings of this browser that go into a file with the characters. This list names each one, so that a file never
// has a login or an address, and so that a file cannot change anything else. `store` is `storage` of api.js.
const PARTY_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const isSwitch = value => typeof value === "boolean";
const isPartyList = value => Array.isArray(value) && value.length > 0 && value.every(id => typeof id === "string" && PARTY_ID_RE.test(id));

const SETTINGS = {
	night: {key: "ledger.night", isValid: isSwitch},
	initGroup: {key: "ledger.initGroup", isValid: isSwitch},
	initAuto: {key: "ledger.initAuto", isValid: isSwitch},
	formPool: {key: "ledger.formPool", isValid: isSwitch},
	openStatRolls: {key: "ledger.openStatRolls", isValid: isSwitch},
	onYouFolded: {key: "ledger.onYouFolded", isValid: isSwitch},
	// The parties whose DM rolls in secret. A file only adds some: without them, the players would see the next roll.
	secretRolls: {key: "ledger.secretRolls", isValid: isPartyList, merge: (here, more) => [...new Set([...here, ...more])]},
};

/** The settings that the user has changed in this browser. */
export function readSettings (store) {
	const found = {};
	for (const [name, {key, isValid}] of Object.entries(SETTINGS)) {
		const value = store.get(key);
		if (isValid(value)) found[name] = value;
	}
	return found;
}

/** Take the settings of a file. A wrong value changes nothing. */
export function takeSettings (store, settings) {
	for (const [name, {key, isValid, merge}] of Object.entries(SETTINGS)) {
		const value = settings?.[name];
		if (!isValid(value)) continue;
		const here = store.get(key);
		store.set(key, merge && isValid(here) ? merge(here, value) : value);
	}
}
