/**
 * The shortest list of steps that still fails. `fails(steps)` plays them again and says if the same problem comes. It leaves
 * out large parts first and then smaller ones, until no single step can go or `mayGoOn()` says no.
 */
export async function shorten (steps, fails, mayGoOn = () => true) {
	let left = steps;
	let size = Math.ceil(left.length / 2);
	while (size >= 1 && left.length > 1) {
		let shorter = false;
		// From the end: the later steps often need the earlier ones.
		for (let end = left.length; end > 0 && mayGoOn(); end -= size) {
			const without = [...left.slice(0, Math.max(0, end - size)), ...left.slice(end)];
			if (!without.length || !await fails(without)) continue;
			left = without;
			shorter = true;
		}
		if (!mayGoOn()) break;
		if (size > 1) size = Math.ceil(size / 2);
		else if (!shorter) break;
	}
	return left;
}
