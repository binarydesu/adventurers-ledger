// The form that makes a new party.
import {useState} from "react";
import {post} from "../../lib/api.js";
import {DEMO, STATIC} from "../../lib/edition.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {defaultCoreSources} from "@shared/engine/core-books.js";

/** `player` has the name of the player, which the static edition needs. `open`: unfolded at first. */
export function CreatePartyForm ({player, open}) {
	const t = useT();
	const {toast} = useApp();
	const [create, setCreate] = useState({name: "", ruleset: "2024"});
	const submit = async e => {
		e.preventDefault();
		if (STATIC && !player.check()) return;
		try {
			if (STATIC) await player.save();
			const sourcePolicy = DEMO ? {mode: "all", list: []} : {mode: "whitelist", list: defaultCoreSources(create.ruleset)};
			const res = await post("/api/parties", {name: create.name, ruleset: create.ruleset, sourcePolicy});
			navigate(`/party/${res.party.id}${STATIC ? "" : "/settings"}`);
		} catch (err) {
			toast(err.message, "error");
		}
	};
	return <details className="panel" open={open}><summary className="panel__head"><span className="panel__title">{t("party.create")}</span></summary>
		<form onSubmit={submit}>
			<div className="panel__body">
				<div className="field">
					<label htmlFor="pc-name">{t("party.name")}</label>
					<input id="pc-name" type="text" maxLength={80} required value={create.name} onChange={e => setCreate({...create, name: e.target.value})} />
				</div>
				<div className="field">
					<label htmlFor="pc-rules">{t("party.ruleset")}</label>
					<select id="pc-rules" value={create.ruleset} onChange={e => setCreate({...create, ruleset: e.target.value})}>
						<option value="2024">{t("new.ruleset.2024")}</option>
						<option value="2014">{t("new.ruleset.2014")}</option>
					</select>
				</div>
				<button className="btn btn-primary">{t("party.create")}</button>
			</div>
		</form>
	</details>;
}
