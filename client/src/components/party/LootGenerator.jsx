// Suggests loot from the treasure tables of the game data. The rules are in shared/engine/loot-generator.js. Nothing is
// stored before the DM keeps the result, and a kept result is a normal loot drop that can be changed.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {useGameTables} from "../../lib/game-tables.js";
import {DieIcon, Spinner} from "../ui.jsx";
import {CoinName, COIN_ORDER} from "../Coins.jsx";
import {EntryName} from "./LootEntry.jsx";
import {THEMES, carriedLoot, hoardLoot, lootTables} from "@shared/engine/loot-generator.js";
import {makeSourceFilter} from "@shared/engine/sources.js";
import {ruleFor} from "@shared/engine/rule-differences.js";

const bandOf = (bands, cr) => Math.max(0, bands.findIndex(b => cr >= b.min && cr <= b.max));
const levelOf = party => {
	const levels = party.members.map(m => m.summary?.level).filter(Boolean);
	return levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 1;
};

/**
 * `monsters` are the monsters of an encounter as [{cr, count, carries}] with a number as `cr`. Without them, only a
 * hoard is possible. `onKeep` gets {coins, entries} and returns true when they are stored.
 */
export function LootGenerator ({party, monsters = null, cr = null, level = levelOf(party), onKeep}) {
	const t = useT();
	const {idx} = useApp();
	const {tables} = useGameTables();
	const [kind, setKind] = useState("hoard");
	const [band, setBand] = useState(null);
	const [theme, setTheme] = useState("");
	const [loot, setLoot] = useState(null);
	const [busy, setBusy] = useState(false);
	if (!tables || !idx) return <p><Spinner label={t("common.loading")} /></p>;
	const found = lootTables(tables, party.ruleset);
	if (!found?.hoard.length) return <p className="small muted">{t("gen.noTables")}</p>;

	const bands = found.hoard;
	const at = band ?? bandOf(bands, cr ?? level);
	const themed = found.magic.some(([id]) => id.startsWith("arcana."));
	const base = {tables, ruleset: party.ruleset, idx, allowSource: makeSourceFilter(party.sourcePolicy)};
	const carried = Boolean(monsters) && kind === "carried";
	const roll = () => setLoot(carried
		? carriedLoot(base, monsters.filter(m => m.carries))
		: hoardLoot(base, {cr: bands[at].min, level, theme: theme || null}));
	const tier = ruleFor(party.ruleset, "hasItemsByTier") ? tables.itemsByTier?.find(x => level >= x.from && level <= x.to) : null;
	const money = loot ? COIN_ORDER.filter(c => loot.coins[c] > 0) : [];
	return <div className="gen">
		<div className="row wrap gen__form">
			{monsters ? <label className="init-field"><span>{t("gen.kind")}</span><select value={kind} onChange={e => {
				setKind(e.target.value);
				setLoot(null);
			}}><option value="hoard">{t("gen.hoard")}</option><option value="carried">{t("gen.carried")}</option></select></label> : null}
			{carried ? null : <label className="init-field"><span>{t("gen.band")}</span><select value={at} onChange={e => setBand(Number(e.target.value))}>
				{bands.map((b, i) => <option key={b.min} value={i}>{i === bands.length - 1
					? t("gen.bandLast", {min: b.min})
					: t("gen.bandOf", {min: b.min, max: b.max})}</option>)}
			</select></label>}
			{themed && !carried ? <label className="init-field"><span>{t("gen.theme")}</span><select value={theme} onChange={e => setTheme(e.target.value)}>
				<option value="">{t("gen.theme.any")}</option>{THEMES.map(x => <option key={x} value={x}>{t(`gen.theme.${x}`)}</option>)}
			</select></label> : null}
			<button type="button" className="btn btn-dice" onClick={roll}><DieIcon /> {loot ? t("gen.again") : t("gen.roll")}</button>
		</div>
		{loot ? <div className="gen__result" role="group" aria-label={t("gen.result")}>
			{money.length ? <p className="row wrap gen__coins">{money.map(c => <span key={c}>
				<b>{loot.coins[c].toLocaleString()}</b>{" "}
				<CoinName type={c} />
			</span>)}</p> : null}
			{loot.entries.length ? <ul className="list-plain gen__list">{loot.entries.map((e, i) => <li key={i}>
				<span className="gen__qty">{e.qty}×</span>
				<div><EntryName entry={e} /></div>
			</li>)}</ul> : null}
			{money.length || loot.entries.length ? <button type="button" className="btn btn-primary" disabled={busy} onClick={async () => {
				setBusy(true);
				const kept = await onKeep({coins: loot.coins, entries: loot.entries});
				setBusy(false);
				if (kept) setLoot(null);
			}}>{t("gen.keep")}</button> : <p className="muted">{t("gen.nothing")}</p>}
		</div> : null}
		{tier && !carried
			? <p className="small muted">{t("gen.pace", {
				from: tier.from, to: tier.to, n: tier.counts.reduce((a, b) => a + b, 0), rare: tier.counts.slice(2).reduce((a, b) => a + b, 0)
			})}</p>
			: null}
	</div>;
}
