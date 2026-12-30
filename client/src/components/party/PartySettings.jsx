// The settings of a party, for the DM: name, rules, variants, sources and the end of the party.
import {useRef, useState} from "react";
import {put, del} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigateFrom} from "../../lib/router.js";
import {refreshSummary} from "../../lib/character.js";
import {Confirm} from "../ui.jsx";
import {SourcePicker} from "../sources/SourcePicker.jsx";
import {VariantFields} from "./Variants.jsx";

/** The values that the DM changes. A live change of the party keeps what the DM typed. */
function SettingsFields ({party, change}) {
	const t = useT();
	return <>
		<div className="row">
			<div className="field grow">
				<label htmlFor="ps-name">{t("party.name")}</label>
				<input id="ps-name" type="text" maxLength={80} value={party.name} onChange={e => change({name: e.target.value})} />
			</div>
			<div className="field">
				<label htmlFor="ps-rules">{t("party.ruleset")}</label>
				<select id="ps-rules" value={party.ruleset} disabled={party.members.length > 0} onChange={e => change({ruleset: e.target.value})}>
					<option value="2024">{t("new.ruleset.2024")}</option>
					<option value="2014">{t("new.ruleset.2014")}</option>
				</select>
			</div>
		</div>
		<label className="row small mb">
			<input type="checkbox" checked={party.playersAddItems !== false} onChange={e => change({playersAddItems: e.target.checked})} />{" "}
			{t("party.playersAddItems")}
		</label>
		<p className="small muted">{t("party.playersAddItemsHint")}</p>
		<VariantFields variants={party.variants} ruleset={party.ruleset} onChange={variants => change({variants})} />
		<h3 className="section-title">{t("party.sources")}</h3>
		<SourcePicker forParty policy={party.sourcePolicy} ruleset={party.ruleset} onChange={sp => change({sourcePolicy: sp})} />
	</>;
}

export function PartySettings ({saved, onParty}) {
	const t = useT();
	const {toast, idx} = useApp();
	const {id} = saved;
	const [edits, setEdits] = useState({}); // a live change of the party keeps what the DM typed
	const party = {...saved, ...edits};
	const change = part => setEdits(cur => ({...cur, ...part}));
	const [confirm, setConfirm] = useState(false);
	const counted = useRef(JSON.stringify(saved.variants || null)); // the variants that the values in the list of the party have
	const save = async e => {
		e.preventDefault();
		try {
			const {name, sourcePolicy, ruleset, playersAddItems, variants} = party;
			const res = await put(`/api/parties/${id}`, {name, sourcePolicy, ruleset, playersAddItems, variants});
			onParty(cur => ({...cur, ...res.party}));
			setEdits({});
			toast(t("common.saved"), "success");
			const now = JSON.stringify(res.party.variants || null);
			if (now === counted.current || !idx) return;
			counted.current = now;
			// The list of the party shows the values with the new rules before the players open their sheets. A failure costs only that.
			for (const m of res.party.members) await refreshSummary(m.characterId, res.party, idx).catch(() => {});
		} catch (err) {
			toast(err.message, "error");
		}
	};
	const remove = async () => {
		setConfirm(false);
		const from = window.location.hash;
		try {
			await del(`/api/parties/${id}`);
			navigateFrom(from, "/parties");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	return <div>
		<h3 className="section-title">{t("party.settings")}</h3>
		<form className="panel" onSubmit={save}>
			<div className="panel__body">
				<SettingsFields party={party} change={change} />
				<div className="row mt">
					<button className="btn btn-primary">{t("common.save")}</button>
					<span className="grow" />
					<button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>{t("party.deleteParty")}</button>
				</div>
			</div>
		</form>
		{confirm ? <Confirm message={t("party.deleteConfirm", {name: saved.name})} onNo={() => setConfirm(false)} onYes={remove} /> : null}
	</div>;
}
