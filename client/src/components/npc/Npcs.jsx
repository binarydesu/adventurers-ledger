// The NPCs of the DM on the page "Prepare": the list, the monster browser for a copy, and the form (NpcForm.jsx).
// They belong to the DM and not to the party, so each party of this DM shows the same list.
import {useEffect, useState} from "react";
import {del, get, post, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {useSavedList} from "../../lib/saved-list.js";
import {nextName} from "../../lib/npc-form.js";
import {Confirm, Icon, Modal, NoList, Spinner} from "../ui.jsx";
import {MonsterBrowser} from "../MonsterBrowser.jsx";
import {BrowserFavorites} from "../sheet/Favorites.jsx";
import {MoreMenu} from "../sheet/SheetTop.jsx";
import {NpcForm} from "./NpcForm.jsx";
import {monsterPicture} from "./NpcPicture.jsx";
import {useTokens} from "../Token.jsx";
import {SidekickDialog} from "./SidekickDialog.jsx";
import {NPC_LIMITS, emptyNpc, npcFromStat, statRuleset} from "@shared/npc/npc.js";
import {levelBehind} from "@shared/npc/sidekick.js";

const LONG = 8; // from this number of NPCs, the list has a search

/** `onChange` gets a call after each change of the list. */
export function Npcs ({active, party, onChange}) {
	// The list loads when the DM opens the page for the first time.
	const [seen, setSeen] = useState(active);
	if (active && !seen) setSeen(true);
	return seen || active ? <NpcList active={active} party={party} onChange={onChange} /> : null;
}

function NpcList ({active, party, onChange}) {
	const t = useT();
	const {toast, idx} = useApp();
	const tokenOf = useTokens();
	const {list, failed, latest, queue, reload} = useSavedList("/api/npcs", "npcs", onChange);
	const [find, setFind] = useState("");
	const [picking, setPicking] = useState(false);
	const [form, setForm] = useState(null); // {npc: {id, version, data}}, without an id for a new one
	const [leveling, setLeveling] = useState(null); // the NPC in the dialog for the next level of a sidekick
	const [busy, setBusy] = useState(false);
	const [removing, setRemoving] = useState(null);
	// A dialog of this page closes with the page. The form asks before that when it has changes.
	useEffect(() => {
		if (active) return;
		setPicking(false);
		setForm(null);
		setLeveling(null);
	}, [active]);

	const run = async job => {
		setBusy(true);
		try {
			await job();
		} catch (e) {
			toast(e.message, "error");
			reload();
		} finally {
			setBusy(false);
		}
	};
	const open = id => run(async () => setForm(await get(`/api/npcs/${id}`)));
	const openLevel = id => run(async () => setLeveling((await get(`/api/npcs/${id}`)).npc));
	// The stored NPC gets the level. When it has changed in the meantime, the server refuses it, and the list says so.
	const applyLevel = data => run(async () => {
		await queue(() => put(`/api/npcs/${leveling.id}`, {version: leveling.version, data}));
		setLeveling(null);
	});
	const copy = k => run(async () => {
		const [{monster}, token] = await Promise.all([get(`/api/data/monster?k=${encodeURIComponent(k)}`), monsterPicture(k)]);
		const versions = [statRuleset(monster), idx?.sourceById.get(monster.source.toLowerCase())?.edition, party.ruleset];
		setForm({
			npc: {id: null, version: 0, data: {...npcFromStat(monster, {ruleset: versions.find(x => ["2014", "2024"].includes(x))}), ...(token ? {token} : {})}}
		});
		setPicking(false);
	});
	const duplicate = id => run(async () => {
		const {npc} = await get(`/api/npcs/${id}`);
		const name = nextName(npc.data.name, latest.current.map(x => x.name), NPC_LIMITS.name);
		await queue(() => post("/api/npcs", {data: {...npc.data, name}}));
	});

	/** Ask before an NPC goes. The question names the encounters that have it, in all parties of the DM. */
	const askRemove = npc => run(async () => setRemoving({...npc, encounters: (await get(`/api/npcs/${npc.id}/encounters`)).encounters}));

	const words = find.toLowerCase().split(/\s+/).filter(Boolean);
	const shown = (list || []).filter(x => words.every(w => `${x.name} ${x.type}`.toLowerCase().includes(w)));
	const hint = x => {
		const average = levelBehind(x.sidekick, party, idx);
		return average ? <span className="small npcs__hint">
			<span>{t("side.behind", {party: party.name, n: average})}</span>
			<button type="button" className="btn btn-sm" disabled={busy} aria-haspopup="dialog" onClick={() => openLevel(x.id)}>{t("side.behind.step", {
				name: x.name, n: x.sidekick.level + 1
			})}</button>
		</span> : null;
	};
	return <section className="panel npcs" aria-label={t("npc.title")}>
		<div className="panel__head">
			<h3 className="panel__title">{t("npc.title")}</h3>
			<span className="grow" />
			<span className="pill">{t("loot.private")}</span>
		</div>
		<div className="panel__body">
			<p className="small muted">{t("npc.intro")}</p>
			<div className="row mb">
				<MoreMenu label={t("npc.new")} variant="btn-primary" disabled={!list || busy}>
					<button type="button" onClick={() => setPicking(true)}>{t("npc.new.monster")}</button>
					<button type="button" onClick={() => setForm({npc: {id: null, version: 0, data: emptyNpc(party.ruleset)}})}>{t("npc.new.empty")}</button>
				</MoreMenu>
				{list?.length > LONG ? <input type="search" className="grow npcs__find" value={find} placeholder={t("npc.find")} aria-label={t("npc.find")}
					onChange={e => setFind(e.target.value)} /> : null}
			</div>
			{failed ? <NoList retry={reload} /> : !list ? <p><Spinner label={t("common.loading")} /></p> : shown.length ? <table className="table npcs__table">
				<colgroup>
					<col />
					<col className="npcs__number" />
					<col className="npcs__number" />
					<col className="npcs__number" />
					<col className="npcs__tools" />
				</colgroup>
				<thead><tr><th>{t("npc.one")}</th><th>{t("comp.cr")}</th><th>{t("comp.ac")}</th><th>{t("comp.hp")}</th><th /></tr></thead>
				<tbody>{shown.map(x => <tr key={x.id}>
					<td><span className="with-token">{tokenOf(x.token)}<span>
						<button type="button" className="rd__ref" disabled={busy} aria-haspopup="dialog" onClick={() => open(x.id)}>{x.name}</button>
						<span className="small muted npcs__type">
							{[
								[x.size, x.type].filter(Boolean).join(" "), x.sidekick && t("side.classLevel", {name: x.sidekick.name, n: x.sidekick.level})
							].filter(Boolean).join(" · ")}
							{x.ruleset !== party.ruleset ? <> <span className="pill">{t("party.rules", {ruleset: x.ruleset})}</span></> : null}
						</span>
						{x.playersName ? <span className="small muted npcs__type">{t("init.playersSee", {name: x.playersName})}</span> : null}
						{hint(x)}
					</span></span></td>
					<td>{x.cr ?? "–"}</td><td>{x.ac ?? "–"}</td><td>{x.hp ?? "–"}</td>
					<td><span className="npcs__buttons">
						<button type="button" className="btn btn-sm" disabled={busy} aria-label={t("npc.duplicate", {name: x.name})}
							title={t("npc.duplicate", {name: x.name})} onClick={() => duplicate(x.id)}><Icon name="clone" size={15} /></button>
						<button type="button" className="btn btn-sm" disabled={busy} aria-label={t("loot.deleteName", {name: x.name})}
							title={t("loot.deleteName", {name: x.name})} onClick={() => askRemove(x)}><Icon name="trash" size={15} /></button>
					</span></td>
				</tr>)}</tbody>
			</table> : <p className="small muted">{t(list.length ? "npc.noneFound" : "npc.empty")}</p>}
		</div>
		{active && picking ? <Modal title={t("npc.pickTitle")} onClose={() => setPicking(false)} variant="picker">
			<BrowserFavorites storeKey="ledger.monsterFavorites">
				<MonsterBrowser ruleset={party.ruleset} favorites="monster" forDm
					action={{label: () => t("npc.copy"), onClick: r => busy || copy(r.entry.k)}} />
			</BrowserFavorites>
		</Modal> : null}
		{active && form ? <NpcForm npc={form.npc} party={party} onClose={() => setForm(null)} onSaved={res => queue(() => res)} onGone={reload} /> : null}
		{active && leveling ? <SidekickDialog npc={leveling.data} party={party} busy={busy} onApply={applyLevel} onClose={() => setLeveling(null)} /> : null}
		{removing ? <Confirm
			message={[
				t("npc.deleteConfirm", {name: removing.name}),
				...(removing.encounters.length ? [t("npc.deleteIn", {names: removing.encounters.map(x => t("npc.inParty", x)).join(", ")})] : [])
			].join(" ")}
			onNo={() => setRemoving(null)} onYes={() => {
			queue(() => del(`/api/npcs/${removing.id}`));
			setRemoving(null);
		}} /> : null}
	</section>;
}
