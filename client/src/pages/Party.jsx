// Parties: list/create/join, live dashboard (DM view), settings with source white/blacklists.
import {useCallback, useEffect, useMemo, useState} from "react";
import {get, post, put, del} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {usePartyEvents} from "../lib/live.js";
import {Spinner, Confirm} from "../components/ui.jsx";
import {CharPortrait} from "./Roster.jsx";
import {Treasury} from "../components/Treasury.jsx";
import {LootDrops} from "../components/LootDrops.jsx";
import {BlocklistImport, countText} from "../components/BlocklistImport.jsx";
import {defaultCoreSources, sourcesOfEdition, addSources} from "@shared/engine/sources.js";
import {mergeIntoSourcePolicy} from "@shared/engine/blocklist.js";
import {fmtMod} from "@shared/util.js";

export function SourcePicker ({policy, onChange, ruleset}) {
	const t = useT();
	const {idx} = useApp();
	// Sources the admin blocked for the whole server are not offered.
	const sources = (idx?.sources || []).filter(s => !s.blocked);
	const set = new Set((policy.list || []).map(s => s.toLowerCase()));
	const toggle = id => {
		const next = set.has(id.toLowerCase()) ? policy.list.filter(s => s.toLowerCase() !== id.toLowerCase()) : [...policy.list, id];
		onChange({...policy, list: next});
	};
	const groups = useMemo(() => {
		const out = new Map();
		for (const s of sources) {
			const g = s.homebrew ? "homebrew" : s.group || "other";
			if (!out.has(g)) out.set(g, []);
			out.get(g).push(s);
		}
		return [...out.entries()];
	}, [sources]);
	const groupLabel = {core: "Core", supplement: "Supplements", setting: "Settings", "supplement-alt": "Other supplements", adventure: "Adventures", ua: "Unearthed Arcana", other: "Other", homebrew: "Homebrew"};
	/** A 5etools blocklist gives a party whole sources only. */
	const planImport = parsed => {
		// The server already hides these sources from every party.
		const closed = new Set((idx?.sources || []).filter(s => s.blocked).map(s => s.id));
		const res = mergeIntoSourcePolicy(policy, parsed.sources.filter(id => !closed.has(id)));
		const count = n => countText(t, "sources", n);
		const entries = parsed.entities.length + parsed.skipped.filter(s => s.reason === "unknownSource").length;
		const closedCount = parsed.sources.filter(id => closed.has(id)).length;
		const notes = [entries ? t("content.import.partyEntries", {entries: countText(t, "entries", entries)}) : t("content.import.partyNoEntries")];
		if (res.sources.already) notes.push(t("content.import.alreadySources", {sources: count(res.sources.already)}));
		if (closedCount) notes.push(t("content.import.partyServerBlocked", {sources: count(closedCount)}));
		if (policy.mode === "all" && res.sources.blocked) notes.push(t("content.import.partyNewMode"));
		const problems = {allowListEmptied: t("content.import.problem.partyEmptied"), tooLong: t("content.import.problem.tooLong")};
		return {
			headline: t("content.import.willBlockSources", {sources: count(res.sources.blocked)}),
			warning: res.problem ? problems[res.problem] : null,
			notes,
			apply: res.sources.blocked ? () => onChange(res.policy) : null,
		};
	};
	return <div>
		<div className="row mb">
			<select value={policy.mode} onChange={e => onChange({...policy, mode: e.target.value})} aria-label={t("party.sources")}>
				<option value="all">{t("party.sources.all")}</option>
				<option value="whitelist">{t("party.sources.whitelist")}</option>
				<option value="blacklist">{t("party.sources.blacklist")}</option>
			</select>
			<span className="small muted">{t("party.sources.preset")}:</span>
			<button type="button" className="btn btn-xs" onClick={() => onChange({mode: "whitelist", list: defaultCoreSources(ruleset)})}>{t("party.sources.core")}</button>
			<button type="button" className="btn btn-xs" onClick={() => onChange({mode: "blacklist", list: sources.filter(s => s.homebrew || s.group === "ua").map(s => s.id)})}>{t("party.sources.official")}</button>
			{/* These two add to the checked sources, so that both together give all of 2014 and 2024. With "all sources" they start an allow list. */}
			{["2014", "2024"].map(year => <button key={year} type="button" className="btn btn-xs" onClick={() => onChange(policy.mode === "all" ? {mode: "whitelist", list: sourcesOfEdition(sources, year)} : {...policy, list: addSources(policy.list, sourcesOfEdition(sources, year))})}>{t("party.sources.year", {year})}</button>)}
			<button type="button" className="btn btn-xs" onClick={() => onChange({...policy, list: []})}>{t("party.sources.none")}</button>
			<span className="small muted">{t("party.sources.count", {n: policy.list.length})}</span>
			<span className="grow" />
			<BlocklistImport knownIds={(idx?.sources || []).map(s => s.id)} plan={planImport} />
		</div>
		{policy.mode !== "all" ? <div className="sources-list">{groups.map(([g, list]) => <div key={g}>
			<div className="sources-group">{groupLabel[g] || g}</div>
			{list.map(s => <label key={s.id} title={s.id}><input type="checkbox" checked={set.has(s.id.toLowerCase())} onChange={() => toggle(s.id)} /> {s.name} <span className="small muted">{s.id}{s.edition ? ` · ${s.edition}` : ""}</span></label>)}
		</div>)}</div> : null}
	</div>;
}

export function PartiesPage () {
	const t = useT();
	const {toast} = useApp();
	const [parties, setParties] = useState(null);
	const [chars, setChars] = useState([]);
	const [create, setCreate] = useState({name: "", ruleset: "2024"});
	const [join, setJoin] = useState({code: "", characterId: ""});
	const load = useCallback(async () => {
		const [p, c] = await Promise.all([get("/api/parties"), get("/api/characters")]);
		setParties(p.parties);
		setChars(c.characters);
	}, []);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	if (!parties) return <Spinner label={t("common.loading")} />;
	return <div>
		<h2 className="section-title">{t("party.title")}</h2>
		<div className="cards mb">{parties.map(p => <div key={p.id} className="card">
			<div className="card__body">
				<div className="card__name"><a href={`#/party/${p.id}`}>{p.name}</a></div>
				<div className="card__sub">{p.role === "dm" ? t("party.youAreDm") : t("party.dm", {name: p.dm})} · {p.members} {t("party.members").toLowerCase()} · {p.ruleset}</div>
				<div className="card__actions"><button className="btn btn-xs btn-primary" onClick={() => navigate(`/party/${p.id}`)}>{t("common.open")}</button>{p.role === "dm" ? <button className="btn btn-xs" onClick={() => navigate(`/party/${p.id}/initiative`)}>{t("party.initiative")}</button> : null}</div>
			</div>
		</div>)}</div>
		<div className="row" style={{alignItems: "flex-start"}}>
			<form className="panel grow" onSubmit={async e => {
				e.preventDefault();
				try {
					const res = await post("/api/parties", {name: create.name, ruleset: create.ruleset, sourcePolicy: {mode: "whitelist", list: defaultCoreSources(create.ruleset)}});
					navigate(`/party/${res.party.id}/settings`);
				} catch (err) {
					toast(err.message, "error");
				}
			}}>
				<div className="panel__head"><h3 className="panel__title">{t("party.create")}</h3></div>
				<div className="panel__body">
					<div className="field"><label htmlFor="pc-name">{t("party.name")}</label><input id="pc-name" type="text" maxLength={80} required value={create.name} onChange={e => setCreate({...create, name: e.target.value})} /></div>
					<div className="field"><label htmlFor="pc-rules">{t("party.ruleset")}</label><select id="pc-rules" value={create.ruleset} onChange={e => setCreate({...create, ruleset: e.target.value})}><option value="2024">{t("new.ruleset.2024")}</option><option value="2014">{t("new.ruleset.2014")}</option></select></div>
					<button className="btn btn-primary">{t("party.create")}</button>
				</div>
			</form>
			<form className="panel grow" onSubmit={async e => {
				e.preventDefault();
				try {
					const res = await post("/api/parties/join", join);
					navigate(`/party/${res.party.id}`);
				} catch (err) {
					toast(err.message, "error");
				}
			}}>
				<div className="panel__head"><h3 className="panel__title">{t("party.join")}</h3></div>
				<div className="panel__body">
					<div className="field"><label htmlFor="pj-code">{t("party.inviteCode")}</label><input id="pj-code" type="text" maxLength={8} required value={join.code} onChange={e => setJoin({...join, code: e.target.value.toUpperCase()})} style={{textTransform: "uppercase", letterSpacing: 2}} /></div>
					<div className="field"><label htmlFor="pj-char">{t("party.selectCharacter")}</label><select id="pj-char" required value={join.characterId} onChange={e => setJoin({...join, characterId: e.target.value})}>
						<option value="">{"—"}</option>
						{chars.filter(c => !c.partyId).map(c => <option key={c.id} value={c.id}>{c.name} ({c.ruleset})</option>)}
					</select></div>
					<button className="btn btn-primary">{t("party.join")}</button>
				</div>
			</form>
		</div>
	</div>;
}

function MemberCard ({m, isDm, onKick, t}) {
	const s = m.summary || {};
	const st = m.state || {};
	const max = s.hpMax || 0;
	const cur = st.hp?.current ?? max;
	const pct = max ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
	return <div className="member">
		<div className="member__head">
			<CharPortrait id={m.characterId} has={m.portrait} name={m.name} summary={m.summary} crest={m.crest} size={44} />
			<div className="grow">
				<div className="card__name" style={{fontSize: 16}}><a href={`#/c/${m.characterId}/sheet`}>{m.name}</a></div>
				<div className="card__sub">{s.species} · {s.classes} · {m.player}</div>
			</div>
		</div>
		<div className="hp-bar" title={`${cur}/${max}`}><span className={pct <= 25 ? "crit" : pct <= 50 ? "low" : ""} style={{width: `${pct}%`}} /></div>
		<div className="member__stats">
			<div><div className="label">HP</div><div className="value">{cur}/{max}{st.hp?.temp ? `+${st.hp.temp}` : ""}</div></div>
			<div><div className="label">AC</div><div className="value">{s.ac}</div></div>
			<div><div className="label">Init</div><div className="value">{fmtMod(s.initiative || 0)}</div></div>
			<div><div className="label">PP</div><div className="value">{s.passivePerception}</div></div>
		</div>
		<div className="small mt member__info">
			{s.spellDc ? <span>DC {s.spellDc} · </span> : null}
			{(s.slots || []).some(n => n) ? <span>Slots {(s.slots || []).map((n, i) => (n ? `${i + 1}:${Math.max(0, n - (st.slotsUsed?.[i] || 0))}/${n}` : null)).filter(Boolean).join(" ")} · </span> : null}
			{(s.resources || []).map(r => `${r.name} ${Math.max(0, r.max - r.used)}/${r.max}`).join(", ")}
		</div>
		<div className={st.conditions?.length || st.exhaustion || st.concentration ? "row mt" : undefined}>{(st.conditions || []).map(c => <span key={c} className="cond-chip">{c.split("|")[0]}</span>)}{st.exhaustion ? <span className="cond-chip">exhaustion {st.exhaustion}</span> : null}{st.concentration ? <span className="pill">C: {st.concentration.split("|")[0]}</span> : null}</div>
		<div className={isDm ? "row mt" : undefined}>{isDm ? <><a className="btn btn-xs" href={`#/c/${m.characterId}/sheet`}>{t("party.viewSheet")}</a><button className="btn btn-xs" onClick={onKick}>{t("party.remove")}</button></> : null}</div>
	</div>;
}

export function PartyPage ({id}) {
	const t = useT();
	const {toast, pushRoll, setRollTarget} = useApp();
	const [party, setParty] = useState(null);
	const [log, setLog] = useState([]);
	const [kick, setKick] = useState(null);
	const [treasury, setTreasury] = useState(null);
	// A live update or a response may arrive late: only a newer version replaces the shown one.
	const showTreasury = useCallback(next => setTreasury(cur => (cur && next.version < cur.version ? cur : next)), []);
	const load = useCallback(async () => {
		try {
			const [p, l, tr] = await Promise.all([get(`/api/parties/${id}`), get(`/api/parties/${id}/log`), get(`/api/parties/${id}/treasury`)]);
			setParty(p.party);
			setLog(l.log.slice().reverse());
			setTreasury(tr.treasury);
		} catch (e) {
			toast(e.message, "error");
		}
	}, [id, toast]);
	useEffect(() => {
		load();
	}, [load]);
	useEffect(() => {
		if (!party) return undefined;
		setRollTarget({partyId: party.id, partyName: party.name, characterId: party.role === "dm" ? null : party.myCharacters[0] || null});
		return () => setRollTarget(null);
	}, [party?.id, party?.role, party?.name, setRollTarget]);
	const connected = usePartyEvents(id, {
		character: e => setParty(p => (p ? {...p, members: p.members.map(m => (m.characterId === e.id ? {...m, name: e.name, summary: e.summary, state: e.state, crest: e.crest} : m))} : p)),
		roll: e => {
			setLog(l => [e, ...l.filter(x => x.id !== e.id)].slice(0, 200));
			pushRoll(e);
		},
		party: e => {
			if (e.deleted) navigate("/parties");
			else load();
		},
		treasury: showTreasury,
	});
	if (!party) return <Spinner label={t("common.loading")} />;
	const isDm = party.role === "dm";
	return <div>
		<div className="section-title"><span className="grow">{party.name}</span>
			<span className={`pill${connected ? " pill--ok" : " pill--warn"}`}>{connected ? t("party.live") : t("party.offline")}</span>
			<span className="small muted">{isDm ? t("party.youAreDm") : t("party.dm", {name: party.dm})} · {party.ruleset}</span>
			<a className="btn btn-sm" href={`#/party/${id}/initiative`}>{t("party.initiative")}</a>
			<a className="btn btn-sm" href={`#/party/${id}/notes`}>{t("pnotes.title")}</a>
			{isDm ? <a className="btn btn-sm" href={`#/party/${id}/settings`}>{t("party.settings")}</a> : null}
		</div>
		{isDm ? <div className="alert alert-info">{t("party.inviteCode")}: <b style={{letterSpacing: 2}}>{party.inviteCode}</b> <button className="btn btn-xs" onClick={async () => {
			const r = await post(`/api/parties/${id}/invite`);
			setParty({...party, inviteCode: r.inviteCode});
		}}>{t("party.newCode")}</button></div> : null}
		{isDm && party.members.length ? <div className="row wrap mb party-signals" role="group" aria-label={t("signal.group")}>
			<span className="small muted">{t("signal.group")}:</span>
			{["short", "long", "level"].map(kind => <button key={kind} type="button" className="btn btn-sm" title={t("signal.help")} onClick={async () => {
				try {
					await post(`/api/parties/${id}/signal`, {kind});
					toast(t(`signal.sent.${kind}`), "info");
				} catch (e) {
					toast(e.message, "error");
				}
			}}>{t(`signal.send.${kind}`)}</button>)}
		</div> : null}
		{party.members.length ? <div className="party-grid mb">{party.members.map(m => <MemberCard key={m.characterId} m={m} isDm={isDm} t={t} onKick={() => setKick(m)} />)}</div> : <p className="muted">{t("party.noMembers")}</p>}
		{isDm ? <LootDrops key={party.id} party={party} onTreasury={showTreasury} /> : null}
		<Treasury party={party} treasury={treasury} onChange={showTreasury} />
		<h3 className="section-title">{t("party.log")}</h3>
		<div className="panel"><div className="panel__body" style={{maxHeight: 320, overflowY: "auto"}}>{log.length ? log.map(e => <div key={e.id} className="roll small">
			<b>{e.characterName || e.username}</b>: {e.label || e.result.expression} = <b>{e.result.total}</b> <span className="muted">({e.result.expression}{e.result.mode !== "normal" ? `, ${e.result.mode}` : ""}){e.secret ? " · secret" : ""} · {new Date(e.at).toLocaleTimeString()}</span>
		</div>) : <p className="muted">{t("dice.empty")}</p>}</div></div>
		{party.myCharacters.length && !isDm ? <button className="btn btn-sm mt" onClick={async () => {
			for (const cid of party.myCharacters) await post(`/api/parties/${id}/leave`, {characterId: cid}).catch(e => toast(e.message, "error"));
			navigate("/parties");
		}}>{t("party.leave")}</button> : null}
		{kick ? <Confirm message={`${t("party.remove")}: ${kick.name}?`} onNo={() => setKick(null)} onYes={async () => {
			const m = kick;
			setKick(null);
			await post(`/api/parties/${id}/leave`, {characterId: m.characterId}).catch(e => toast(e.message, "error"));
			load();
		}} /> : null}
	</div>;
}

export function PartySettingsPage ({id}) {
	const t = useT();
	const {toast} = useApp();
	const [party, setParty] = useState(null);
	const [confirm, setConfirm] = useState(false);
	useEffect(() => {
		get(`/api/parties/${id}`).then(r => setParty(r.party)).catch(e => toast(e.message, "error"));
	}, [id, toast]);
	if (!party) return <Spinner label={t("common.loading")} />;
	if (party.role !== "dm") return <div className="alert alert-warning">DM only.</div>;
	return <div>
		<h2 className="section-title">{party.name}: {t("party.settings")}</h2>
		<form className="panel" onSubmit={async e => {
			e.preventDefault();
			try {
				const res = await put(`/api/parties/${id}`, {name: party.name, sourcePolicy: party.sourcePolicy, ruleset: party.ruleset, playersAddItems: party.playersAddItems});
				setParty({...party, ...res.party});
				toast(t("common.saved"), "success");
			} catch (err) {
				toast(err.message, "error");
			}
		}}>
			<div className="panel__body">
				<div className="row">
					<div className="field grow"><label htmlFor="ps-name">{t("party.name")}</label><input id="ps-name" type="text" maxLength={80} value={party.name} onChange={e => setParty({...party, name: e.target.value})} /></div>
					<div className="field"><label htmlFor="ps-rules">{t("party.ruleset")}</label><select id="ps-rules" value={party.ruleset} disabled={party.members.length > 0} onChange={e => setParty({...party, ruleset: e.target.value})}><option value="2024">{t("new.ruleset.2024")}</option><option value="2014">{t("new.ruleset.2014")}</option></select></div>
				</div>
				<label className="row small mb"><input type="checkbox" checked={party.playersAddItems !== false} onChange={e => setParty({...party, playersAddItems: e.target.checked})} /> {t("party.playersAddItems")}</label>
				<p className="small muted">{t("party.playersAddItemsHint")}</p>
				<h3 className="section-title">{t("party.sources")}</h3>
				<SourcePicker policy={party.sourcePolicy} ruleset={party.ruleset} onChange={sp => setParty({...party, sourcePolicy: sp})} />
				<div className="row mt">
					<button className="btn btn-primary">{t("common.save")}</button>
					<a className="btn" href={`#/party/${id}`}>{t("common.back")}</a>
					<span className="grow" />
					<button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>{t("party.deleteParty")}</button>
				</div>
			</div>
		</form>
		{confirm ? <Confirm message={t("common.confirmDelete", {name: party.name})} onNo={() => setConfirm(false)} onYes={async () => {
			await del(`/api/parties/${id}`).catch(e => toast(e.message, "error"));
			navigate("/parties");
		}} /> : null}
	</div>;
}
