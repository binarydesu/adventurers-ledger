// Makes a text that a pattern matches, from the source of the pattern: "you (?:have|gain) \\d+ feet" gives "you have 1 feet".
// It knows the parts of the syntax that the patterns of the rules engine use. It writes what must stand around a match,
// such as (?=…), and it does not check what must not stand there.

const ESCAPES = {d: "1", w: "a", s: " ", b: "", B: "", n: "\n"};
const MUST_NOT = /^\?<?!/;

/**
 * A sample of the pattern. Each part with a number of repeats comes as often as it must, and at least once. `choice` is
 * the number of the alternative that each group takes. A group with fewer of them starts again at its first one.
 */
export function sampleOf (source, choice = 0) {
	let at = 0;
	const groups = [];
	const names = new Map();

	/** "[a-z' ]" gives its first character, and "[^.]" gives a space, because the words around it need one. */
	function characterClass () {
		const end = /^\[(?:\\.|[^\]\\])*\]/.exec(source.slice(at))[0].length;
		const inside = source.slice(at + 1, at + end - 1);
		at += end;
		if (inside.startsWith("^")) return " ";
		return inside.startsWith("\\") ? ESCAPES[inside[1]] ?? inside[1] : inside[0];
	}

	/** "\\d" gives a digit, and a reference to a group gives the text of the group. */
	function escape () {
		const {all, name, number, letter} = /^(?<all>\\(?:k<(?<name>\w+)>|(?<number>\d)|(?<letter>.)))/.exec(source.slice(at)).groups;
		at += all.length;
		if (name) return names.get(name) || "";
		return number ? groups[number - 1] || "" : ESCAPES[letter] ?? letter;
	}

	function group () {
		at++; // "("
		const head = /^\?(?:<?[=!]|:|<\w+>)/.exec(source.slice(at))?.[0] || "";
		at += head.length;
		const number = head && !head.endsWith(">") ? null : groups.push("") - 1;
		const text = alternatives();
		at++; // ")"
		if (number !== null) groups[number] = text;
		if (head.endsWith(">")) names.set(head.slice(2, -1), text);
		return MUST_NOT.test(head) ? "" : text;
	}

	function atom () {
		const char = source[at];
		if (char === "(") return group();
		if (char === "[") return characterClass();
		if (char === "\\") return escape();
		at++;
		if (char === ".") return " ";
		return char === "^" || char === "$" ? "" : char;
	}

	/** How often the part before it must come. */
	function repeats () {
		const found = /^(?:[*+?]|\{(\d+)(?:,\d*)?\})\??/.exec(source.slice(at));
		if (!found) return 1;
		at += found[0].length;
		return Math.max(1, Number(found[1] || 1));
	}

	/** One of the alternatives, up to the end of the group. */
	function alternatives () {
		const texts = [""];
		while (at < source.length && source[at] !== ")") {
			if (source[at] === "|") {
				at++;
				texts.push("");
				continue;
			}
			const text = atom();
			texts[texts.length - 1] += text.repeat(repeats());
		}
		return texts[choice % texts.length];
	}

	return alternatives();
}
