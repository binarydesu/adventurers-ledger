import {useEffect, useMemo, useRef, useState} from "react";
import {get, post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {newCharacter} from "@shared/character.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {availableOptions, assignArray, STANDARD_ARRAY, classAbilityPriority} from "@shared/engine/randomize.js";
import {randomCharacter, randomStartingEquipment} from "@shared/engine/random-character.js";
import {fill} from "@shared/engine/decisions.js";
import {randomName} from "@shared/engine/generators.js";
import {entKey} from "@shared/util.js";
import {classKey} from "@shared/engine/data-index.js";
import {effectivePolicy} from "../lib/character.js";
import {computeSummary} from "../lib/summary.js";
import {sourceText} from "../lib/source-text.js";
import {STATIC} from "../lib/edition.js";
import {importCharacterFile, importReportMessage} from "./Roster.jsx";
import {SourcePicker, sourcesProblem, sourcesText} from "../components/SourcePicker.jsx";
import {PlayerName, usePlayerName} from "../components/TableBox.jsx";
import {Icon, IntField} from "../components/ui.jsx";
import {waitingInvite} from "../lib/table.js";
import {newCharacterId} from "../lib/new-character.js";

/** Stands for the party of a waiting invite in the list of parties. */
const INVITE = "invite";

/** No fixed class, species and background. */
const NOTHING = {cls: "", species: "", bg: ""};

export function NewCharacterPage () {
	const t = useT();
	const {idx, toast} = useApp();
	const [method, setMethod] = useState("guided");
	const [parties, setParties] = useState([]);
	const [partyId, setPartyId] = useState("");
	const [ruleset, setRuleset] = useState("2024");
	const [name, setName] = useState("");
	const [level, setLevel] = useState(1);
	const [roll, setRoll] = useState(false);
	const [lock, setLock] = useState(NOTHING);
	const [busy, setBusy] = useState(false);
	const fileRef = useRef(null);

	useEffect(() => {
		get("/api/parties").then(r => setParties(r.parties)).catch(() => {});
	}, []);
	// The user opened an invite and had no character for it. The new one joins this party.
	const [invite] = useState(waitingInvite.get);
	const [invited, setInvited] = useState(null); // {name, ruleset, sourcePolicy, variants} or {error}
	const player = usePlayerName();
	useEffect(() => {
		let live = true;
		if (invite) post("/api/parties/look", {code: invite}).then(r => {
			if (!live) return;
			setInvited(r.party);
			setPartyId(INVITE);
		}, e => live && setInvited({error: e.message}));
		return () => {
			live = false;
		};
	}, [invite]);
	const asking = Boolean(invite) && !invited;
	const joinsInvite = partyId === INVITE;

	const party = joinsInvite ? invited : parties.find(p => p.id === partyId) || null;
	const [partyPolicy, setPartyPolicy] = useState(null);
	const [partyKnown, setPartyKnown] = useState(true); // false until the rules of the party are here
	useEffect(() => {
		const take = found => {
			setPartyPolicy(effectivePolicy(null, found));
			setRuleset(found.ruleset);
			setLock(NOTHING); // the party can have other options
			setPartyKnown(true);
		};
		setPartyPolicy(null);
		setPartyKnown(!partyId);
		if (!partyId) return undefined;
		if (partyId === INVITE) return void take(invited);
		let live = true;
		get(`/api/parties/${partyId}`).then(r => live && take(r.party), e => {
			if (!live) return;
			toast(e.message, "error");
			setPartyId("");
		});
		return () => {
			live = false;
		};
	}, [partyId, invited, toast]);
	const [ownPolicy, setOwnPolicy] = useState({mode: "all", list: []});
	const policy = partyPolicy || ownPolicy;
	const problem = partyId ? null : sourcesProblem(t, ownPolicy);
	const opts = useMemo(() => availableOptions(idx, ruleset, policy), [idx, ruleset, policy]);
	const sortBy = arr => [...arr].sort((a, b) => a.name.localeCompare(b.name));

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
	const create = async () => {
		if (nameMissing()) return;
		setBusy(true);
		try {
			let data;
			if (method === "guided") {
				data = newCharacter({name: name || "New character", ruleset, sourcePolicy: policy});
				const id = await finish(data);
				newCharacterId.set(id);
				return navigate(`/c/${id}/build/class`);
			}
			if (method === "random") {
				data = randomCharacter(idx, {ruleset, sourcePolicy: policy, level, classKey: lock.cls || undefined, speciesKey: lock.species || undefined, backgroundKey: lock.bg || undefined, method: roll ? "roll" : "standard"});
				if (name) data.name = name;
			} else {
				// Quick build: user picks class/species/background, the rest is filled with sensible defaults.
				const cls = idx.classes.get(lock.cls);
				if (!cls || !lock.species || !lock.bg) throw new Error("Choose class, species and background");
				data = newCharacter({ruleset, sourcePolicy: policy});
				data.species = {key: lock.species};
				data.background = {key: lock.bg};
				data.levels = Array.from({length: level}, () => ({class: classKey(cls), hp: null}));
				data.abilities = {method: "standard", base: assignArray(STANDARD_ARRAY, classAbilityPriority(cls))};
				data = fill(data, idx, {sourcePolicy: policy}).char;
				data = randomStartingEquipment(data, idx);
				data.name = name || randomName(idx, {species: idx.races.get(lock.species)?.name}) || "New character";
			}
			data.sourcePolicy = policy;
			const id = await finish(data);
			navigate(`/c/${id}/sheet`);
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};

	const methods = [["guided", t("new.guided"), t("new.guidedText")], ["quick", t("new.quick"), t("new.quickText")], ["random", t("new.random"), t("new.randomText")]];
	return <div>
		<div className="section-title new-head"><h2>{t("new.title")}</h2><button type="button" className="btn btn-sm" title={t("new.importText")} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> {t("new.import")}</button></div>
		<div className="method-grid mb" role="group" aria-label={t("new.way")}>{methods.map(([k, label, text]) => <button key={k} type="button" className={`method${method === k ? " on" : ""}`} aria-pressed={method === k} onClick={() => setMethod(k)}>
			<h3>{label}</h3><div className="small method__text">{text}</div>
		</button>)}</div>
		<p className="small muted method__now">{methods.find(([k]) => k === method)[2]}</p>
		<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={async e => {
			const f = e.target.files?.[0];
			e.target.value = "";
			if (!f || nameMissing()) return;
			try {
				const res = await importCharacterFile(f, idx);
				const message = importReportMessage(t, res.report);
				if (message) toast(message, res.report.unmatched.length || res.report.pending ? "error" : "info");
				if (joinsInvite) await enter(res.character.id);
				navigate(`/c/${res.character.id}/sheet`);
			} catch (err) {
				toast(t("roster.importFailed", {message: err.message}), "error");
			}
		}} />
		{invite ? <div className={`alert ${invited?.error ? "alert-warning" : "alert-info"}`} role="status" data-testid="invited">{asking ? t("new.invite.asking") : invited.error ? t("new.invite.closed", {message: invited.error}) : t("new.invite.joins", {party: invited.name})}</div> : null}
		<div className="panel"><div className="panel__body">
			{STATIC && joinsInvite && player.isNew ? <PlayerName player={player} /> : null}
			<div className="new-fields">
				{STATIC && !parties.length && !invited?.name ? null : <div className="field field--party"><label htmlFor="nc-party">{t("new.party")}</label>
					<select id="nc-party" value={partyId} onChange={e => setPartyId(e.target.value)}>
						<option value="">{t("new.noParty")}</option>
						{invited?.name ? <option value={INVITE}>{invited.name} ({invited.ruleset})</option> : null}
						{parties.map(p => <option key={p.id} value={p.id}>{p.name} ({p.ruleset})</option>)}
					</select>
				</div>}
				<div className="field"><label htmlFor="nc-rules">{t("new.ruleset")}</label>
					<select id="nc-rules" value={ruleset} disabled={Boolean(party)} onChange={e => {
						setRuleset(e.target.value);
						setLock(NOTHING);
					}}>
						<option value="2024">{t("new.ruleset.2024")}</option>
						<option value="2014">{t("new.ruleset.2014")}</option>
					</select>
				</div>
				<div className="field field--name"><label htmlFor="nc-name">{t("details.name")}</label><input id="nc-name" type="text" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder={method === "guided" ? "" : t("details.randomName")} /></div>
				{method === "guided" ? null : <div className="field field--level"><label htmlFor="nc-level">{t("new.level")}</label><IntField id="nc-level" min={1} max={20} value={level} onCommit={setLevel} /></div>}
			</div>
			{method === "guided" ? null : <div className="new-fields">
				<div className="field field--wide"><label htmlFor="nc-cls">{t("builder.step.class")}</label><select id="nc-cls" value={lock.cls} onChange={e => setLock({...lock, cls: e.target.value})} aria-label={t("builder.step.class")}>
					<option value="">{method === "random" ? t("new.anyClass") : t("new.choose")}</option>
					{sortBy(opts.classes).map(c => <option key={classKey(c)} value={classKey(c)}>{c.name} ({sourceText(idx, c.source)})</option>)}
				</select></div>
				<div className="field field--wide"><label htmlFor="nc-species">{t("builder.step.species")}</label><select id="nc-species" value={lock.species} onChange={e => setLock({...lock, species: e.target.value})} aria-label={t("builder.step.species")}>
					<option value="">{method === "random" ? t("new.anySpecies") : t("new.choose")}</option>
					{sortBy(opts.species.filter(r => !opts.olderSpecies.has(r))).map(r => <option key={entKey(r.name, r.source)} value={entKey(r.name, r.source)}>{r.name} ({sourceText(idx, r.source)})</option>)}
				</select></div>
				<div className="field field--wide"><label htmlFor="nc-bg">{t("builder.step.background")}</label><select id="nc-bg" value={lock.bg} onChange={e => setLock({...lock, bg: e.target.value})} aria-label={t("builder.step.background")}>
					<option value="">{method === "random" ? t("new.anyBackground") : t("new.choose")}</option>
					{sortBy(opts.backgrounds).map(b => <option key={entKey(b.name, b.source)} value={entKey(b.name, b.source)}>{b.name} ({sourceText(idx, b.source)})</option>)}
				</select></div>
			</div>}
			{method === "random" ? <label className="row small mb" style={{fontWeight: 400}}><input type="checkbox" checked={roll} onChange={e => setRoll(e.target.checked)} /> {t("new.rollStats")}</label> : null}
			{partyId ? null : <details className="mb" data-testid="own-sources">
				<summary>{sourcesText(t, ownPolicy)}</summary>
				<p className="small muted">{t("sources.newHint")}</p>
				<SourcePicker policy={ownPolicy} ruleset={ruleset} onChange={next => {
					setOwnPolicy(next);
					setLock(NOTHING);
				}} />
				{problem ? <p className="small text-danger" role="status">{problem}</p> : null}
			</details>}
			<button className="btn btn-primary" disabled={busy || asking || !partyKnown || Boolean(problem) || (method === "quick" && (!lock.cls || !lock.species || !lock.bg))} onClick={create}>{busy ? t("common.saving") : t("new.create")}</button>
		</div></div>
	</div>;
}
