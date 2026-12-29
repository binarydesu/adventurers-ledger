// The fields of the NPC form. These functions give elements and are no components, so that a field keeps its focus.
import {overwrite, takeBack} from "../../lib/npc-form.js";
import {canCompute} from "@shared/npc/npc-values.js";

/** A group of fields with its name. */
export function Group ({title, children}) {
	return <fieldset className="npc-group"><legend>{title}</legend>{children}</fieldset>;
}

/**
 * What the groups of the form build their fields with. A key names a field: it is in `data-field`, and its value and its
 * message are under it. `formRef` is the form on the page.
 */
export function npcFields ({t, uid, formRef, form, start, set, errors, texts, messages}) {
	const {left, leave} = messages;
	const find = key => formRef.current?.querySelector(`[data-field="${CSS.escape(key)}"]`);

	/** What every field has: its value, its name for the messages, and its message. */
	const bind = (key, value = form[key], onText = text => set({[key]: text}), onLeave = () => leave(key)) => {
		const wrong = left[key] && errors[key];
		return {
			id: `${uid}${key}`,
			"data-field": key,
			value,
			"aria-invalid": Boolean(wrong),
			"aria-describedby": wrong ? `${uid}${key}-error` : undefined,
			onChange: e => onText(e.target.value),
			onBlur: onLeave,
		};
	};
	/** The same for a value that the app computes. An empty field goes back to the computed value when the DM leaves it. */
	const bindValue = key => bind(key, form.own[key] ?? texts[key] ?? "", text => set(now => overwrite(now, key, text)), () => {
		if (form.own[key]?.trim() === "" && start.own[key] !== "" && canCompute(key)) set(now => takeBack(now, key));
		else leave(key);
	});
	/** The mark of an overwritten value: the button that takes it back. */
	const own = (key, name) => {
		if (!(key in form.own && canCompute(key))) return null;
		const label = t("npc.takeBack", {name});
		const onClick = () => {
			set(now => takeBack(now, key));
			setTimeout(() => find(key)?.focus());
		};
		return <button type="button" className="plain-btn npc-own" aria-label={label} title={label} onClick={onClick}>↺</button>;
	};
	const problem = key => (left[key] && errors[key] ? <p className="field-error small" id={`${uid}${key}-error`}>{errors[key]}</p> : null);
	const field = (key, label, {hint, cls = "", ...rest} = {}) => <div className={`field${cls ? ` ${cls}` : ""}`}>
		<label htmlFor={`${uid}${key}`}>{label}</label>
		<input type="text" autoComplete="off" {...bind(key)} {...rest} />
		{hint ? <span className="hint">{hint}</span> : null}
		{problem(key)}
	</div>;
	const value = (key, label, {cls = "", ...rest} = {}) => <div className={`field${cls ? ` ${cls}` : ""}`}>
		<span className="npc-label-row"><label htmlFor={`${uid}${key}`}>{label}</label>{own(key, label)}</span>
		<input type="text" autoComplete="off" {...bindValue(key)} {...rest} />
		{problem(key)}
	</div>;
	const number = (key, label, rest) => field(key, label, {inputMode: "numeric", maxLength: 5, cls: "npc-short", ...rest});
	const choice = (key, label, options) => <div className="field">
		<label htmlFor={`${uid}${key}`}>{label}</label>
		<select {...bind(key)}><option value="">–</option>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
	</div>;
	/** After the next render: shows the new row or entry of this field and goes into it. */
	const goToNew = key => setTimeout(() => {
		const input = formRef.current?.querySelector(`[data-field="${key}"]`);
		(input?.closest(".npc-damage__row") || input?.closest(".npc-entry"))?.scrollIntoView({block: "nearest"});
		input?.focus();
	});
	return {t, uid, form, set, errors, find, bind, bindValue, own, problem, field, value, number, choice, goToNew, hide: messages.hide, leave};
}
