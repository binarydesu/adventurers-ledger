// The messages at the fields of a form, in the words of the app. Without this, each browser shows its own bubble in its own
// language. The forms keep the attributes of HTML (`required`, `minLength`, `type="url"`), so a new form gets the messages too.
import {useEffect} from "react";

let made = 0; // for the ids of the messages

/** [key of the text, params] for what is wrong with a field. */
function problemOf (field) {
	const {validity, tagName, minLength, min, max} = field;
	if (validity.tooShort) return ["field.tooShort", {n: minLength}];
	if (validity.typeMismatch) return [field.type === "url" ? "field.url" : "field.wrong"];
	if (validity.rangeUnderflow || validity.rangeOverflow || validity.stepMismatch || validity.badInput) {
		return min !== "" && max !== "" && min !== undefined ? ["field.range", {min, max}] : ["field.number"];
	}
	if (validity.valueMissing || isBlank(field)) return [tagName === "SELECT" ? "field.choose" : "field.required"];
	return ["field.wrong"];
}

/** A required text of spaces only. The browser takes it, but no name of the app can be empty. */
const isBlank = ({required, type, value}) => Boolean(required) && type !== "password" && value !== "" && !value.trim();

/** Where the message stands: at the end of the field with its label, else below the line of the field. */
const placeOf = field => field.closest(".field") || field.parentElement;

function showMessage (field, text) {
	if (field.dataset.message) return;
	const message = document.createElement("p");
	message.id = `field-message-${++made}`;
	message.className = "field-error field-error--own";
	message.setAttribute("role", "alert");
	message.textContent = text;
	const before = {invalid: field.getAttribute("aria-invalid"), describedBy: field.getAttribute("aria-describedby")};
	field.dataset.message = message.id;
	field.setAttribute("aria-invalid", "true");
	field.setAttribute("aria-describedby", [before.describedBy, message.id].filter(Boolean).join(" "));
	placeOf(field).append(message);
	const restore = (name, value) => (value === null ? field.removeAttribute(name) : field.setAttribute(name, value));
	const clear = () => {
		message.remove();
		delete field.dataset.message;
		restore("aria-invalid", before.invalid);
		restore("aria-describedby", before.describedBy);
		for (const type of ["input", "change"]) field.removeEventListener(type, clear);
	};
	for (const type of ["input", "change"]) field.addEventListener(type, clear);
}

/** Shows the messages of all forms of the page. `t` gives the text. */
export function useOwnMessages (t) {
	useEffect(() => {
		let hasFocus = false; // the first wrong field of a form gets the focus
		const show = field => {
			showMessage(field, t(...problemOf(field)));
			if (hasFocus) return;
			hasFocus = true;
			field.focus();
			setTimeout(() => (hasFocus = false));
		};
		const onInvalid = e => {
			e.preventDefault(); // no bubble of the browser
			show(e.target);
		};
		const onSubmit = e => {
			const blank = e.target.noValidate ? [] : [...e.target.elements].filter(isBlank);
			if (!blank.length) return;
			e.preventDefault();
			e.stopPropagation();
			blank.forEach(show);
		};
		document.addEventListener("invalid", onInvalid, true);
		document.addEventListener("submit", onSubmit, true);
		return () => {
			document.removeEventListener("invalid", onInvalid, true);
			document.removeEventListener("submit", onSubmit, true);
		};
	}, [t]);
}
