// A feature can name another feature, and the page shows the text of that one inside. Homebrew can name anything there.

const MAX_DEPTH = 5;

/** The trail with one more feature. Null when the feature is in it already, or when the trail is long: then only its name shows. */
export function nextTrail (trail, feature) {
	return trail.length >= MAX_DEPTH || trail.includes(feature) ? null : [...trail, feature];
}
