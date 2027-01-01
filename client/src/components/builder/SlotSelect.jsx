// The list of one slot of a Choice, and the slots of a Choice between kinds.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {kindOfValue, kindsOf, placeSlots} from "../../lib/kind-slots.js";
import {sourceText} from "../../lib/source-text.js";
import {optionGroups, optLabel} from "./option-labels.js";

/** `taken` are the values of all slots and `known` those that the character has from somewhere else. */
export function SlotSelect ({value, options, taken, known, label, disabled = false, onPick}) {
	const t = useT();
	const {idx} = useApp();
	const shown = groups => groups.map(g => {
		const list = g.options.map(o => <option key={o.value} value={o.value} title={o.summary || undefined}
			disabled={o.value !== value && (taken.includes(o.value) || known.has(o.value))}>
			{known.has(o.value) ? "\u2713 " : ""}
			{optLabel(o, t)}
			{o.source ? ` (${sourceText(idx, o.source)})` : ""}
		</option>);
		return g.label ? <optgroup key={g.id} label={g.label}>{list}</optgroup> : list;
	});
	return <select value={value} disabled={disabled} aria-label={label} onChange={e => onPick(e.target.value)}>
		<option value="">{"\u2014"}</option>
		{shown(optionGroups(options, t))}
	</select>;
}

/** One row for each pick: first the kind, such as "Tool", then the value of this kind. */
export function KindSlots ({choice, known, onSet}) {
	const t = useT();
	const count = choice.count || 1;
	const value = choice.value || [];
	const [own, setOwn] = useState({slots: [], kinds: []});
	const slots = placeSlots(own.slots, value, count);
	const kinds = kindsOf(choice.options);
	const label = t(choice.labelKey, choice.params);
	const set = (i, kind, picked) => {
		const next = slots.map((v, at) => (at === i ? picked : v));
		const chosenKinds = slots.map((v, at) => (v ? kindOfValue(v) : own.kinds[at] || ""));
		setOwn({slots: next, kinds: chosenKinds.map((k, at) => (at === i ? kind : k))});
		if (next[i] !== slots[i]) onSet(next.filter(Boolean));
	};
	return <div className="kind-slots">{slots.map((v, i) => {
		const kind = v ? kindOfValue(v) : own.kinds[i] || "";
		return <div key={i} className="kind-slot">
			<select className="kind-slot__kind" value={kind} aria-label={t("choice.kindOfPick", {name: label, n: i + 1})}
				onChange={e => set(i, e.target.value, "")}>
				<option value="">{t("choice.pickKind")}</option>
				{kinds.map(k => <option key={k} value={k}>{t(`choice.kind.${k}`)}</option>)}
			</select>
			<SlotSelect value={v} options={choice.options.filter(o => kindOfValue(o.value) === kind)} taken={slots} known={known}
				disabled={!kind} label={`${label} ${i + 1}`} onPick={picked => set(i, kind, picked)} />
		</div>;
	})}</div>;
}
