// A small stand-in for the dice roller of a 5etools site: the functions, the class names and the order of its elements that
// "static/site-roller.js" uses. It rolls nothing. A text that the site would roll itself becomes a line with this text.
globalThis.Renderer ||= {};
globalThis.Renderer.dice = (() => {
	const element = (tag, className, text = "") => Object.assign(document.createElement(tag), {className, textContent: text});
	const [opener, box, head, list, input] = [
		element("button", "rollbox-min", "^"), element("div", "rollbox"), element("div", "head-roll", "Dice Roller"), element("div", "out-roll"), element("input", "ipt-roll"),
	];
	opener.ariaLabel = "Open the dice roller";
	input.ariaLabel = "Dice";
	let group = null;
	const show = open => {
		box.style.display = open ? "flex" : "none";
		opener.style.display = open ? "none" : "";
	};
	const addRoll = ({rolledBy: {name}, ele}) => {
		show(true);
		if (group?.dataset.name !== name) {
			list.insertAdjacentHTML("afterbegin", `<div class="out-roll-id">${name}</div>`);
			group = element("div", "out-roll-wrp");
			group.dataset.name = name;
			list.prepend(group);
		}
		const item = element("div", "out-roll-item");
		item.append(ele);
		group.append(item);
	};
	addEventListener("load", () => {
		Object.assign(opener.style, {position: "fixed", right: "7px", bottom: "0", width: "24px", height: "24px"});
		Object.assign(box.style, {position: "fixed", right: "16px", bottom: "0", width: "260px", height: "335px", flexDirection: "column", background: "#fff"});
		Object.assign(list.style, {display: "flex", flexDirection: "column-reverse", height: "100%", overflowY: "auto"});
		show(false);
		opener.addEventListener("click", () => {
			show(true);
			input.focus();
		});
		head.addEventListener("click", () => show(false));
		input.addEventListener("keypress", e => {
			if (e.key !== "Enter") return;
			if (input.value === "/clear") {
				list.replaceChildren();
				group = null;
			} else addRoll({rolledBy: {name: "Anon"}, ele: element("span", "", input.value)});
			input.value = "";
		});
		box.append(head, list, input);
		document.body.append(opener, box);
	});
	return {addRoll, getRoller: () => (box.isConnected ? box : null)};
})();
