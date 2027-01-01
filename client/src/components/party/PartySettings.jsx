// The settings of a party, for the DM: name, rules, variants, sources and the end of the party. Each change saves itself.
import {useEffect, useState} from "react";
import {del} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigateFrom} from "../../lib/router.js";
import {Confirm} from "../ui.jsx";
import {SourcePicker} from "../sources/SourcePicker.jsx";
import {VariantFields} from "./Variants.jsx";
import {useSettingsSave} from "./settings-save.js";

/** The values that the DM changes. A live change of the party keeps what the DM typed. */
function SettingsFields ({party, change, onNameDone}) {
	const t = useT();
	return <>
		<div className="row">
			<div className="field grow">
				<label htmlFor="ps-name">{t("party.name")}</label>
				<input id="ps-name" type="text" maxLength={80} value={party.name} onChange={e => change({name: e.target.value})} onBlur={onNameDone} />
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

/** Says whether the changes are stored. It stays in view while the DM scrolls through the list of the books. */
function SaveState ({state, problem, onRetry}) {
	const t = useT();
	const reason = problem || (state?.status === "error" ? state.message : null);
	let text = t("common.autosave");
	if (reason) text = t("common.notSavedBecause", {reason});
	else if (state) text = t(state.status === "saving" ? "common.saving" : "common.saved");
	// A refused value is gone from the form, so there is nothing to send again.
	const retry = !problem && state?.status === "error" && !state.dropped.length;
	return <div className="action-bar">
		<span className={`action-bar__status${reason ? " text-danger" : ""}`} role="status">{text}</span>
		{retry ? <button type="button" className="btn btn-primary" onClick={onRetry}>{t("common.retry")}</button> : null}
	</div>;
}

/** The page stays in the document while another page of the party shows. Then `active` is false. */
export function PartySettings ({saved, onParty, active}) {
	const t = useT();
	const {toast} = useApp();
	const {id} = saved;
	const {party, change, state, problem, flush, nameDone, cancel} = useSettingsSave(saved, onParty);
	const [confirm, setConfirm] = useState(false);
	useEffect(() => {
		if (!active) setConfirm(false); // after "Back", the question must not wait here
	}, [active]);
	const remove = async () => {
		setConfirm(false);
		cancel();
		const from = window.location.hash;
		try {
			await del(`/api/parties/${id}`);
			navigateFrom(from, "/parties");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const submit = e => {
		e.preventDefault(); // Enter in the name saves at once.
		flush();
	};
	return <div>
		<h3 className="section-title">{t("party.settings")}</h3>
		<form className="panel" onSubmit={submit}>
			<div className="panel__body">
				<SettingsFields party={party} change={change} onNameDone={nameDone} />
				<div className="row mt">
					<span className="grow" />
					<button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>{t("party.deleteParty")}</button>
				</div>
				<SaveState state={state} problem={problem} onRetry={flush} />
			</div>
		</form>
		{confirm ? <Confirm message={t("party.deleteConfirm", {name: saved.name})} onNo={() => setConfirm(false)} onYes={remove} /> : null}
	</div>;
}
