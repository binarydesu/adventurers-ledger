// Parties: list/create/join, live dashboard (DM view), settings with source white/blacklists.
import {useCallback, useEffect, useMemo, useState} from "react";
import {get, post, put, del} from "../lib/api.js";
import {STATIC} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {refreshSummary} from "../lib/character.js";
import {usePartyEvents} from "../lib/live.js";
import {useNarrow} from "../lib/narrow.js";
import {Spinner, Confirm, Icon, Modal} from "../components/ui.jsx";
import {MoreMenu} from "../components/SheetTop.jsx";
import {PartyMembers} from "../components/PartyMembers.jsx";
import {InviteInput, inviteLabel} from "../components/InviteInput.jsx";
import {blockedText} from "../components/BlockedParts.jsx";
import {PlayerName, TableBox, usePlayerName} from "../components/TableBox.jsx";
import {isAway, useTable, waitingInvite} from "../lib/table.js";
import {blockedParts} from "@shared/engine/blocked-parts.js";
import {CharPortrait} from "./Roster.jsx";
import {Treasury} from "../components/Treasury.jsx";
import {LootDrops} from "../components/LootDrops.jsx";
import {Encounters} from "../components/Encounters.jsx";
import {LevelsDialog, isGated} from "../components/Levels.jsx";
import {BlocklistImport, countText} from "../components/BlocklistImport.jsx";
import {defaultCoreSources, sourcesOfEdition, addSources} from "@shared/engine/sources.js";
import {mergeIntoSourcePolicy} from "@shared/engine/blocklist.js";

/** The groups of sources that 5etools knows. A source of any other group is in "Other". */
const GROUP_LABELS = {core: "Core", supplement: "Supplements", setting: "Settings", "setting-alt": "Other settings", "supplement-alt": "Other supplements", adventure: "Adventures", ua: "Unearthed Arcana", other: "Other", homebrew: "Homebrew"};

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
			const g = s.homebrew ? "homebrew" : Object.hasOwn(GROUP_LABELS, s.group || "") ? s.group : "other";
			if (!out.has(g)) out.set(g, []);
			out.get(g).push(s);
		}
		return [...out.entries()];
	}, [sources]);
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
			<div className="sources-group">{GROUP_LABELS[g]}</div>
			{list.map(s => <label key={s.id} title={s.id}><input type="checkbox" checked={set.has(s.id.toLowerCase())} onChange={() => toggle(s.id)} /> {s.name} <span className="small muted">{s.abbreviation || s.id}{s.edition ? ` · ${s.edition}` : ""}</span></label>)}
		</div>)}</div> : null}
	</div>;
}

/** `invite` comes from an invite link of the static edition. */
export function PartiesPage ({invite = ""}) {
	const t = useT();
	const {toast} = useApp();
	const [parties, setParties] = useState(null);
	const [chars, setChars] = useState([]);
	const [create, setCreate] = useState({name: "", ruleset: "2024"});
	const {idx} = useApp();
	const player = usePlayerName();
	const [join, setJoin] = useState({code: invite || waitingInvite.get(), characterId: ""});
	const [joinError, setJoinError] = useState(null);
	const [joining, setJoining] = useState(false); // the way to the table of the DM can take some seconds
	const [joined, setJoined] = useState(null); // {party, parts}: joined, but the party does not allow some parts
	// A player of the party opens the link again, or the party has a new address.
	useEffect(() => {
		if (invite) post("/api/local/invite", {code: invite}).then(r => r.partyId && navigate(`/party/${r.partyId}`), () => {});
	}, [invite]);
	const load = useCallback(async () => {
		const [p, c] = await Promise.all([get("/api/parties"), get("/api/characters")]);
		setParties(p.parties);
		setChars(c.characters);
	}, []);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	if (!parties) return <Spinner label={t("common.loading")} />;
	// Without a party, both forms are open. Later they stay folded below the list.
	const first = !parties.length;
	const free = chars.filter(c => !c.partyId);
	const hasInvite = Boolean(join.code) && STATIC;
	return <div>
		<h2 className="section-title">{t("party.title")}</h2>
		{STATIC ? <PlayerName player={player} /> : null}
		{first ? <p className="muted">{t(STATIC ? "table.none" : "party.none")}</p> : <div className="cards party-cards mb">{parties.map(p => <div key={p.id} className="card card--link">
			<div className="card__body">
				<div className="card__name"><a className="card__link" href={`#/party/${p.id}`}>{p.name}</a></div>
				<div className="card__sub">{p.role === "dm" ? t("party.youAreDm") : t("party.dm", {name: p.dm})} · {t("party.rules", {ruleset: p.ruleset})}</div>
				<div className="party-faces" role="img" aria-label={t("party.count", {n: p.members})}>
					{p.faces.map(f => <span key={f.characterId} title={f.name}><CharPortrait id={f.characterId} char={f} size={36} /></span>)}
					{p.members > p.faces.length ? <span className="muted">+{p.members - p.faces.length}</span> : null}
					{p.members ? null : <span className="small muted">{t("party.count", {n: 0})}</span>}
				</div>
				<div className="card__actions"><a className="btn btn-sm" href={`#/party/${p.id}/initiative`}>{t("party.initiative")}</a><a className="btn btn-sm" href={`#/party/${p.id}/notes`}>{t("pnotes.title")}</a></div>
			</div>
		</div>)}</div>}
		<div className="party-forms">
			<details className="panel" open={first && !hasInvite}><summary className="panel__head"><span className="panel__title">{t("party.create")}</span></summary>
			<form onSubmit={async e => {
				e.preventDefault();
				if (STATIC && !player.check()) return;
				try {
					if (STATIC) await player.save();
					const res = await post("/api/parties", {name: create.name, ruleset: create.ruleset, sourcePolicy: {mode: "whitelist", list: defaultCoreSources(create.ruleset)}});
					navigate(`/party/${res.party.id}${STATIC ? "" : "/settings"}`);
				} catch (err) {
					toast(err.message, "error");
				}
			}}>
				<div className="panel__body">
					<div className="field"><label htmlFor="pc-name">{t("party.name")}</label><input id="pc-name" type="text" maxLength={80} required value={create.name} onChange={e => setCreate({...create, name: e.target.value})} /></div>
					<div className="field"><label htmlFor="pc-rules">{t("party.ruleset")}</label><select id="pc-rules" value={create.ruleset} onChange={e => setCreate({...create, ruleset: e.target.value})}><option value="2024">{t("new.ruleset.2024")}</option><option value="2014">{t("new.ruleset.2014")}</option></select></div>
					<button className="btn btn-primary">{t("party.create")}</button>
				</div>
			</form></details>
			<details className="panel" open={first || hasInvite}><summary className="panel__head"><span className="panel__title">{t("party.join")}</span></summary>
			<form onSubmit={async e => {
				e.preventDefault();
				if (joining || (STATIC && !player.check())) return;
				setJoinError(null);
				setJoining(true);
				try {
					const res = await post("/api/parties/join", {...join, ...(STATIC ? {name: player.name} : {})});
					waitingInvite.set("");
					const parts = blockedParts(await refreshSummary(join.characterId, res.party, idx), idx, res.party.sourcePolicy);
					if (parts.length) setJoined({party: res.party, parts});
					else navigate(`/party/${res.party.id}`);
				} catch (err) {
					setJoinError(err.message);
				} finally {
					setJoining(false);
				}
			}}>
				<div className="panel__body">
					<div className="field"><label htmlFor="pj-code">{inviteLabel(t)}</label><InviteInput id="pj-code" required value={join.code} onChange={code => setJoin({...join, code})} /></div>
					{free.length ? <div className="field"><label htmlFor="pj-char">{t("party.selectCharacter")}</label><select id="pj-char" required value={join.characterId} onChange={e => setJoin({...join, characterId: e.target.value})}>
						<option value="">{"—"}</option>
						{free.map(c => <option key={c.id} value={c.id}>{c.name} ({c.ruleset})</option>)}
					</select></div> : <div className="field"><p>{t(STATIC && join.code ? "party.needCharacterInvite" : "party.needCharacter")}</p>
						<a className="btn btn-primary" href="#/new" onClick={() => waitingInvite.set(STATIC ? join.code : "")}><Icon name="plus" size={16} /> {t("roster.new")}</a></div>}
					{STATIC ? <p className="small muted">{t("table.address")}</p> : null}
					{joinError ? <div className="field-error" role="alert">{joinError}</div> : null}
					{free.length ? <button className="btn btn-primary" disabled={joining}>{t(joining ? "party.joining" : "party.join")}</button> : null}
				</div>
			</form></details>
		</div>
		{joined ? <Modal title={t("blocked.title", {party: joined.party.name})} onClose={() => navigate(`/party/${joined.party.id}`)} footer={<>
			<button type="button" className="btn" onClick={async () => {
				await post(`/api/parties/${joined.party.id}/leave`, {characterId: join.characterId}).catch(e => toast(e.message, "error"));
				setJoined(null);
				load().catch(e => toast(e.message, "error"));
			}}>{t("blocked.leave")}</button>
			<button type="button" className="btn btn-primary" onClick={() => navigate(`/party/${joined.party.id}`)}>{t("blocked.stay")}</button>
		</>}>
			<p>{blockedText(t, joined.parts, idx)}</p>
			<p>{t("blocked.hint")}</p>
		</Modal> : null}
	</div>;
}

/** The kinds of a signal to the group, with their icons. */
const SIGNALS = [["short", "hourglass"], ["long", "moon"], ["level", "levelup"]];

function RollLog ({log}) {
	const t = useT();
	return <section className="panel" aria-label={t("party.tab.rolls")}><div className="panel__body roll-log">{log.length ? log.map(e => <div key={e.id} className="roll-log__row">
		<b className="roll-log__total">{e.result.total}</b>
		<div><b>{e.characterName || e.username}</b> <span>{e.label || e.result.expression}</span>
			<div className="small muted">{e.result.expression}{e.result.mode !== "normal" ? ` · ${e.result.mode}` : ""}{e.secret ? ` · ${t("party.secretRoll")}` : ""}</div></div>
		<span className="small muted">{new Date(e.at).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})}</span>
	</div>) : <p className="muted">{t("dice.empty")}</p>}</div></section>;
}

export function PartyPage ({id}) {
	const t = useT();
	const {toast, pushRoll, setRollTarget} = useApp();
	const [party, setParty] = useState(null);
	const [log, setLog] = useState([]);
	const [kick, setKick] = useState(null);
	const [leaving, setLeaving] = useState(false);
	const [renewing, setRenewing] = useState(false);
	const [levels, setLevels] = useState(false);
	const [tab, setTab] = useState(null);
	const narrow = useNarrow();
	const [treasury, setTreasury] = useState(null);
	const [table, setTable] = useTable(id);
	const [drops, setDrops] = useState([]);
	const [openedDrop, setOpenedDrop] = useState(null);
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
		character: e => setParty(p => (p ? {...p, members: p.members.map(m => (m.characterId === e.id ? {...m, name: e.name, summary: e.summary, state: e.state, level: e.level ?? m.level, ...e.look} : m))} : p)),
		roll: e => {
			setLog(l => [e, ...l.filter(x => x.id !== e.id)].slice(0, 200));
			pushRoll(e);
		},
		party: e => {
			if (e.gone) toast(t("table.gone", {party: e.gone}));
			if (e.deleted) navigate("/parties");
			else load();
		},
		treasury: showTreasury,
	});
	if (!party) return <Spinner label={t("common.loading")} />;
	const isDm = party.role === "dm";
	const members = party.members.length ? <PartyMembers members={party.members} leveling={party.leveling} isHere={m => (table?.online && m.userId !== party.dmId ? table.online.includes(m.userId) : null)} onKick={isDm ? setKick : null} /> : <p className="muted">{t(STATIC ? "table.noMembers" : "party.noMembers")}</p>;
	// On a phone the group is a tab like the others. On a wide window it always shows, above the tabs.
	const tabs = [...(narrow ? ["group"] : []), "treasury", ...(isDm ? ["encounters", "loot"] : []), "rolls"];
	const shown = tabs.includes(tab) ? tab : tabs[0];
	const newCode = async () => {
		setRenewing(false);
		try {
			const r = await post(`/api/parties/${id}/invite`);
			setParty(p => ({...p, inviteCode: r.inviteCode}));
			toast(t("party.codeChanged"), "success");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const signal = async kind => {
		try {
			await post(`/api/parties/${id}/signal`, {kind});
			toast(t(`signal.sent.${kind}`), "info");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const leave = async () => {
		setLeaving(false);
		for (const cid of party.myCharacters) await post(`/api/parties/${id}/leave`, {characterId: cid}).catch(e => toast(e.message, "error"));
		navigate("/parties");
	};
	const canLeave = !isDm && party.myCharacters.length > 0;
	return <div>
		<header className="party-head">
			<div className="party-head__who">
				<h2 className="party-head__name">{party.name}</h2>
				<div className="small muted party-head__sub">
					{table?.role === "dm" ? <span className={`live-dot${table.state === "open" ? "" : " live-dot--off"}`}>{t(table.state === "open" ? "table.dot.open" : "table.dot.closed")}</span>
						: isAway(table) ? <span className="live-dot live-dot--off">{t(table.state === "connecting" ? "party.offline" : "table.dot.closed")}</span>
							: <span className={`live-dot${connected ? "" : " live-dot--off"}`}>{connected ? t("party.live") : t("party.offline")}</span>}
					<span>{isDm ? t("party.youAreDm") : t("party.dm", {name: party.dm})}</span>
					<span>{t("party.rules", {ruleset: party.ruleset})}</span>
					{isDm && STATIC && party.sourcePolicy.mode === "whitelist" ? <span>{t("table.books", {n: party.sourcePolicy.list.length})} <a href={`#/party/${id}/settings`}>{t("table.booksChange")}</a></span> : null}
					{isDm && !STATIC ? <span>{t("party.inviteCode")}: <b className="invite-code" data-testid="invite-code">{party.inviteCode}</b></span> : null}
				</div>
			</div>
			<div className="party-head__actions">
				<a className="btn btn-sm btn-primary" href={`#/party/${id}/initiative`}>{t("party.initiative")}</a>
				<a className="btn btn-sm" href={`#/party/${id}/notes`}>{t("pnotes.title")}</a>
				{isDm ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setLevels(true)}>{t("levels.button")}</button> : null}
				{isDm && party.members.length ? <MoreMenu label={t("signal.group")}>
					{/* With a rule for the levels, the game master releases them. A signal would only promise one. */}
					{SIGNALS.filter(([kind]) => kind !== "level" || !isGated(party.leveling)).map(([kind, icon]) => <button key={kind} type="button" title={t("signal.help")} onClick={() => signal(kind)}><Icon name={icon} />{t(`signal.send.${kind}`)}</button>)}
					<p className="small muted more-menu__note">{t("signal.help")}</p>
				</MoreMenu> : null}
				{/* The table box of the static edition has the button for a new link, so the menu would have one entry only. */}
				{isDm && STATIC ? <a className="btn btn-sm" href={`#/party/${id}/settings`}>{t("party.settings")}</a> : null}
				{isDm && !STATIC ? <MoreMenu>
					<a href={`#/party/${id}/settings`}><Icon name="build" />{t("party.settings")}</a>
					<button type="button" onClick={() => setRenewing(true)}><Icon name="shuffle" />{t("party.newCode")}</button>
				</MoreMenu> : null}
				{canLeave ? <button type="button" className="btn btn-sm" onClick={() => setLeaving(true)}>{t("party.leave")}</button> : null}
			</div>
		</header>
		{STATIC ? <TableBox partyId={id} table={table} onTable={setTable} /> : null}
		{narrow ? null : members}
		<div className="sheet-tabs party-tabs no-print"><div className="tabs" role="tablist">{tabs.map(k => <button key={k} type="button" role="tab" aria-selected={shown === k} className={shown === k ? "active" : ""} onClick={() => setTab(k)}>
			{t(`party.tab.${k}`)}{k === "treasury" && treasury?.items.length ? <span className="tab-count" aria-hidden="true">{treasury.items.length}</span> : null}
		</button>)}</div></div>
		{narrow && shown === "group" ? members : null}
		{/* The other parts stay on the page while their tab is closed, so that half filled forms keep their text. */}
		<div hidden={shown !== "treasury"}><Treasury party={party} treasury={treasury} closed={isAway(table)} onChange={showTreasury} /></div>
		{isDm ? <div hidden={shown !== "encounters"}><Encounters key={party.id} party={party} onParty={setParty} active={shown === "encounters"} drops={drops} onDrop={(dropId, show) => {
			setOpenedDrop({id: dropId});
			if (show) setTab("loot");
		}} /></div> : null}
		{isDm ? <div hidden={shown !== "loot"}><LootDrops key={party.id} party={party} onTreasury={showTreasury} onDrops={setDrops} opened={openedDrop} /></div> : null}
		<div hidden={shown !== "rolls"}><RollLog log={log} /></div>
		{levels ? <LevelsDialog party={party} onParty={setParty} onClose={() => setLevels(false)} /> : null}
		{renewing ? <Confirm action={t("party.newCode")} message={t("party.newCodeConfirm")} onNo={() => setRenewing(false)} onYes={newCode} /> : null}
		{leaving ? <Confirm action={t("party.leave")} message={t("party.leaveConfirm", {party: party.name})} onNo={() => setLeaving(false)} onYes={leave} /> : null}
		{kick ? <Confirm action={t("party.remove")} message={`${t("party.remove")}: ${kick.name}?`} onNo={() => setKick(null)} onYes={async () => {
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
