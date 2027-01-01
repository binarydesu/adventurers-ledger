// The encounter planner of the DM: monsters against the group, how hard the fight is, suggestions, a note and
// loot. Only the DM sees it. The rules are in shared/engine/encounter.js.
import {useEffect, useState} from "react";
import {siteEncounters} from "@backend";
import {post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {AwardDialog} from "./Levels.jsx";
import {Confirm, NoList, Spinner} from "../ui.jsx";
import {MonsterModal} from "../MonsterStat.jsx";
import {useTokens} from "../Token.jsx";
import {BestiaryLists} from "./BestiaryLists.jsx";
import {EncounterCard} from "./EncounterCard.jsx";
import {AddMonsters} from "./EncounterMonsters.jsx";
import {withFacts} from "./encounter-monsters.js";
import {fightRuns, sendToInitiative} from "./encounter-to-initiative.js";
import {useEncounters} from "./useEncounters.js";
import {MAX_COMBATANTS} from "@shared/initiative.js";

/** `onReady()` says that the box has its place on the page: with its encounters, or with the reason why they are not there. */
export function Encounters ({active, ...props}) {
	// The monsters and the tables load when the DM opens the tab for the first time.
	const [seen, setSeen] = useState(active);
	if (active && !seen) setSeen(true);
	return seen || active ? <Planner {...props} /> : null;
}

function Planner ({party, sidekicks, onParty, npcsAt, drops, onDrop, onReady}) {
	const t = useT();
	const {toast} = useApp();
	const tokenOf = useTokens();
	const data = useEncounters(party.id, npcsAt);
	const {list, failed, npcs, npcsFailed, reloadNpcs, tables, tablesFailed, retryTables, entries, error, retry, byKey, npcById, save} = data;
	const [name, setName] = useState("");
	const [open, setOpen] = useState({});
	const [suggesting, setSuggesting] = useState({});
	const [adding, setAdding] = useState(null);
	const [reading, setReading] = useState(null);
	const [removing, setRemoving] = useState(null);
	const [joining, setJoining] = useState(null); // the encounter that waits for a yes, because a fight runs
	const [sending, setSending] = useState(false);
	const [award, setAward] = useState(null);
	const [fromSite, setFromSite] = useState(false); // the lists of the 5etools site are open

	const loading = !failed && !error && (!list || !tables || !entries);
	useEffect(() => {
		if (!loading) onReady();
	}, [loading, onReady]);

	const head = <div className="panel__head">
		<h3 className="panel__title">{t("enc.title")}</h3><span className="grow" /><span className="pill">{t("loot.private")}</span>
	</div>;
	if (failed) {
		return <section className="panel loot" aria-label={t("enc.title")}>{head}<div className="panel__body"><NoList retry={data.reloadAll} /></div></section>;
	}
	if (error) {
		return <div className="alert alert-danger" role="alert">
			{error} <button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button>
		</div>;
	}
	if (loading) return <p><Spinner label={t("common.loading")} /></p>;

	/** Make an encounter from a monster list of the 5etools site. */
	const take = async (title, monsters) => {
		const made = await data.create(title);
		if (!made) return;
		setFromSite(false);
		setOpen(o => ({...o, [made.id]: true}));
		await save(made.id, () => ({monsters}));
	};
	const create = async e => {
		e.preventDefault();
		if (!name.trim()) return;
		const made = await data.create(name.trim());
		if (!made) return;
		setName("");
		setOpen(o => ({...o, [made.id]: true}));
	};
	/** Put the characters and the monsters on the initiative list, next to what is there. */
	const toInitiative = async (encounter, {asked = false} = {}) => {
		setSending(true);
		try {
			if (!asked && await fightRuns(party)) return setJoining(encounter);
			const result = await sendToInitiative({party, sidekicks, encounter});
			if (result === "sent") navigate(`/party/${party.id}/initiative`);
			else toast(result === "full" ? t("init.full", {n: MAX_COMBATANTS}) : t("enc.busy"), "error");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setSending(false);
		}
	};
	/** Store the suggested loot as a prepared loot drop, and remember it in the encounter. */
	const keepLoot = async (encounter, loot) => {
		try {
			const known = new Set(drops.map(d => d.id));
			const res = await post(`/api/parties/${party.id}/loot`, {name: encounter.name, ...loot});
			const made = res.drops.findLast(d => !known.has(d.id));
			if (made) {
				await save(encounter.id, () => ({lootId: made.id}));
				onDrop(made.id, false);
			}
			toast(t("enc.lootKept"), "success");
			return true;
		} catch (e) {
			toast(e.message, "error");
			return false;
		}
	};
	const card = encounter => {
		const shown = open[encounter.id] ?? list.length === 1;
		return <EncounterCard key={encounter.id} encounter={encounter} data={data} party={party} sidekicks={sidekicks} tokenOf={tokenOf}
			drop={drops.find(d => d.id === encounter.lootId)} shown={shown} suggesting={suggesting[encounter.id]} sending={sending}
			onToggle={() => setOpen({...open, [encounter.id]: !shown})} onSuggest={on => setSuggesting({...suggesting, [encounter.id]: on})}
			onToInitiative={() => toInitiative(encounter)} onRemove={() => setRemoving(encounter)} onAdd={() => setAdding(encounter.id)}
			onAward={setAward} onRead={setReading} onDrop={onDrop} onKeepLoot={loot => keepLoot(encounter, loot)} />;
	};
	const editing = list.find(x => x.id === adding);
	const remove = () => {
		data.remove(removing.id);
		setRemoving(null);
	};
	return <section className="panel loot" aria-label={t("enc.title")}>
		{head}
		<div className="panel__body">
			<p className="small muted">{t("enc.intro")}</p>
			{tablesFailed ? <NoList retry={retryTables} message={t("enc.tablesNotLoaded")} /> : null}
			{npcsFailed ? <NoList retry={reloadNpcs} message={t("enc.npcsNotLoaded")} /> : null}
			<form className="row mb" onSubmit={create}>
				<input type="text" maxLength={80} required placeholder={t("enc.newPlaceholder")} aria-label={t("enc.newName")} value={name}
					onChange={e => setName(e.target.value)} className="grow" />
				<button className="btn btn-sm btn-primary">{t("enc.create")}</button>
				{siteEncounters ? <button type="button" className="btn btn-sm" onClick={() => setFromSite(true)}>{t("enc.fromBestiary")}</button> : null}
			</form>
			{list.length ? list.map(card) : <p className="small muted">{t("enc.empty")}</p>}
			<p className="small muted enc__credit">{t("enc.credit")}</p>
		</div>
		{editing ? <AddMonsters ruleset={party.ruleset} encounter={editing} monsters={editing.monsters.map(m => withFacts(m, byKey, npcById))} npcs={npcs}
			onAdd={m => data.addMonster(editing.id, m)} onClose={() => setAdding(null)} t={t} /> : null}
		{fromSite ? <BestiaryLists byKey={byKey} onTake={take} onClose={() => setFromSite(false)} /> : null}
		{reading ? <MonsterModal k={reading.k} npcId={reading.npcId} name={reading.name} forDm onClose={() => setReading(null)} /> : null}
		{award ? <AwardDialog party={party} start={award} onParty={onParty} onClose={() => setAward(null)} /> : null}
		{joining ? <Confirm action={t("enc.toInitiative")} message={t("enc.fightRuns", {name: joining.name})} onNo={() => setJoining(null)} onYes={() => {
			setJoining(null);
			toInitiative(joining, {asked: true});
		}} /> : null}
		{removing ? <Confirm message={t("enc.deleteConfirm", {name: removing.name})} onNo={() => setRemoving(null)} onYes={remove} /> : null}
	</section>;
}
