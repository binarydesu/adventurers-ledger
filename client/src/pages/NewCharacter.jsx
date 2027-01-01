import {useMemo, useRef, useState} from "react";
import {post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {newCharacter} from "@shared/character.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {availableOptions} from "@shared/engine/randomize.js";
import {computeSummary} from "../lib/summary.js";
import {STATIC} from "../lib/edition.js";
import {importCharacterFile, importReportMessage} from "./Roster.jsx";
import {SourcePicker, sourcesProblem, sourcesText} from "../components/sources/SourcePicker.jsx";
import {PlayerName, usePlayerName} from "../components/party/TableBox.jsx";
import {InviteHomebrew} from "../components/party/InviteHomebrew.jsx";
import {Icon} from "../components/ui.jsx";
import {waitingInvite} from "../lib/table.js";
import {newCharacterId} from "../lib/new-character.js";
import {quickBuild, randomBuild} from "../lib/create-character.js";
import {NOTHING, useNewParty} from "../components/builder/new-party.js";
import {BasicFields, LockFields} from "../components/builder/NewCharacterFields.jsx";

/** The three ways to make a character. */
function MethodPicker ({method, onMethod}) {
	const t = useT();
	const methods = [
		["guided", t("new.guided"), t("new.guidedText")],
		["quick", t("new.quick"), t("new.quickText")],
		["random", t("new.random"), t("new.randomText")],
	];
	return <>
		<div className="method-grid mb" role="group" aria-label={t("new.way")}>
			{methods.map(([k, label, text]) => <button key={k} type="button" className={`method${method === k ? " on" : ""}`} aria-pressed={method === k}
				onClick={() => onMethod(k)}>
				<h3>{label}</h3><div className="small method__text">{text}</div>
			</button>)}
		</div>
		<p className="small muted method__now">{methods.find(([k]) => k === method)[2]}</p>
	</>;
}

export function NewCharacterPage () {
	const t = useT();
	const {idx, toast} = useApp();
	const [method, setMethod] = useState("guided");
	const [name, setName] = useState("");
	const [level, setLevel] = useState(1);
	const [rollScores, setRollScores] = useState(false);
	const [busy, setBusy] = useState(false);
	const fileRef = useRef(null);
	const choice = useNewParty(toast);
	const {partyId, invite, invited, asking, joinsInvite, ruleset, lock, setLock} = choice;
	const player = usePlayerName();
	const [ownPolicy, setOwnPolicy] = useState({mode: "all", list: []});
	const policy = choice.partyPolicy || ownPolicy;
	const problem = partyId ? null : sourcesProblem(t, ownPolicy);
	const options = useMemo(() => availableOptions(idx, ruleset, policy), [idx, ruleset, policy]);

	/** Without the party, the character stays, and the invite waits. */
	const enter = async characterId => {
		try {
			await post("/api/parties/join", joinsInvite ? {code: invite, characterId, ...(STATIC ? {name: player.name} : {})} : {partyId, characterId});
			if (joinsInvite) waitingInvite.set("");
		} catch (e) {
			toast(joinsInvite ? t("new.invite.failed", {message: e.message}) : e.message, "error");
		}
	};
	const finish = async data => {
		const res = evaluate(data, idx, {sourcePolicy: policy});
		const created = await post("/api/characters", {data, summary: computeSummary(res, data)});
		const id = created.character.id;
		if (partyId) await enter(id);
		return id;
	};

	const nameMissing = () => STATIC && joinsInvite && !player.check();
	/** The builder takes the steps of a guided character. */
	const createGuided = async () => {
		const id = await finish(newCharacter({name: name || "New character", ruleset, sourcePolicy: policy}));
		newCharacterId.set(id);
		navigate(`/c/${id}/build/class`);
	};
	const createComplete = async () => {
		const wanted = {ruleset, sourcePolicy: policy, level, lock, name};
		const data = method === "random" ? randomBuild(idx, {...wanted, rollScores}) : quickBuild(idx, wanted);
		if (!data) throw new Error(t("new.quickMissing"));
		data.sourcePolicy = policy;
		const id = await finish(data);
		navigate(`/c/${id}/sheet`);
	};
	const create = async () => {
		if (nameMissing()) return;
		setBusy(true);
		try {
			await (method === "guided" ? createGuided() : createComplete());
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const importFile = async e => {
		const f = e.target.files?.[0];
		e.target.value = "";
		if (!f || nameMissing()) return;
		try {
			const res = await importCharacterFile(f, idx, t);
			const message = importReportMessage(t, res.report);
			if (message) toast(message, res.report.unmatched.length || res.report.pending ? "error" : "info");
			if (joinsInvite) await enter(res.character.id);
			navigate(`/c/${res.character.id}/sheet`);
		} catch (err) {
			toast(t("roster.importFailed", {message: err.message}), "error");
		}
	};
	let inviteText = null;
	if (asking) inviteText = t("new.invite.asking");
	else if (invited?.error) inviteText = t("new.invite.closed", {message: invited.error});
	else if (invited) inviteText = t(invited.closed ? "new.invite.waits" : "new.invite.joins", {party: invited.name});
	const waits = asking || !choice.partyKnown; // for the rules of the party
	const quickOpen = method === "quick" && (!lock.cls || !lock.species || !lock.bg);

	return <div>
		<div className="section-title new-head">
			<h2>{t("new.title")}</h2>
			<button type="button" className="btn btn-sm" title={t("new.importText")} onClick={() => fileRef.current?.click()}>
				<Icon name="upload" size={16} /> {t("new.import")}
			</button>
		</div>
		<MethodPicker method={method} onMethod={setMethod} />
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={importFile} />
		{invite ? <div className={`alert ${invited?.error ? "alert-warning" : "alert-info"}`} role="status" data-testid="invited">{inviteText}</div> : null}
		{invite ? <InviteHomebrew invite={invite} /> : null}
		<div className="panel"><div className="panel__body">
			{STATIC && joinsInvite && player.isNew ? <PlayerName player={player} /> : null}
			<BasicFields method={method} choice={choice} name={name} onName={setName} level={level} onLevel={setLevel} />
			{method === "guided" ? null : <LockFields method={method} options={options} lock={lock} setLock={setLock} idx={idx} waits={waits} />}
			{method === "random"
				? <label className="row small mb" style={{fontWeight: 400}}>
					<input type="checkbox" checked={rollScores} onChange={e => setRollScores(e.target.checked)} /> {t("new.rollStats")}
				</label>
				: null}
			{partyId ? null : <details className="mb" data-testid="own-sources">
				<summary>{sourcesText(t, ownPolicy)}</summary>
				<p className="small muted">{t("sources.newHint")}</p>
				<SourcePicker policy={ownPolicy} ruleset={ruleset} onChange={next => {
					setOwnPolicy(next);
					setLock(NOTHING);
				}} />
				{problem ? <p className="small text-danger" role="status">{problem}</p> : null}
			</details>}
			<button className="btn btn-primary" disabled={busy || waits || Boolean(problem) || quickOpen} onClick={create}>
				{busy ? t("common.saving") : t("new.create")}
			</button>
		</div></div>
	</div>;
}
