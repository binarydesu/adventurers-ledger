// The list of rolls in the dice log and on the page of a party: newest first.

/**
 * The list with this roll. A roll that is in the list already gets its new values and keeps its place. A roll that the
 * DM shows later goes to the place of its time. The clock of this browser can differ from the one of the party, so
 * only rolls of a party count for the place.
 */
export function withRoll (log, entry, max) {
	if (log.some(e => e.id === entry.id)) return log.map(e => (e.id === entry.id ? {...e, ...entry} : e));
	const at = Date.parse(entry.at);
	const place = log.map(e => !e.local && Date.parse(e.at) > at).lastIndexOf(true) + 1;
	return [...log.slice(0, place), entry, ...log.slice(place)].slice(0, max);
}
