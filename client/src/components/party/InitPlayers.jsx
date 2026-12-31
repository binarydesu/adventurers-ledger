// The initiative view of a player: the own value, and the list as the players see it.
import {useState} from "react";
import {post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {isAway, useTable} from "../../lib/table.js";
import {memberInitiative} from "../../lib/character.js";
import {d20Expr} from "@shared/dice.js";
import {fmtMod} from "@shared/util.js";
import {isRunning, readInit} from "@shared/initiative.js";
import {DieIcon} from "../ui.jsx";
import {Token} from "../Token.jsx";
import {Conditions} from "./InitConditions.jsx";

/** A combatant as a player sees it. */
function ViewRow ({c, current, member}) {
	const t = useT();
	let what = t("init.player");
	if (c.kind !== "pc") {
		const temp = c.tempHp ? ` +${c.tempHp} ${t("sheet.tempHpShort")}` : "";
		const hp = c.sidekickId && c.hpMax != null ? `${t("init.hpOf", {n: `${c.hp}/${c.hpMax}`})}${temp}` : null;
		what = [hp, c.status ? t(`party.status.${c.status}`) : null].filter(Boolean).join(" · ");
	}
	return <div className={`init-row init-row--view${current ? " current" : ""}`} aria-current={current ? "true" : undefined}>
		<b className="init-row__number">{c.init ?? "–"}</b>
		<span className="init-row__who"><Token path={c.token} /><b>{c.name}</b></span>
		<span className="small muted">{what}</span>
		<Conditions c={c} member={member} />
	</div>;
}

/**
 * The own value of a player: typed after a roll at the table, or rolled in the app. In a running fight, the form of a player
 * who has a value is folded: it is rarely of use then. `who` is the character or the sidekick for the server.
 */
function OwnValue ({party, name, bonus, who, value, closed, running}) {
	const t = useT();
	const {toast, roll} = useApp();
	const [text, setText] = useState("");
	const send = async n => {
		try {
			await post(`/api/parties/${party.id}/initiative/submit`, {...who, value: n});
			setText("");
			toast(t("init.sent", {name, n}), "success");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const typed = readInit(text);
	const submit = e => {
		e.preventDefault();
		if (typed != null) send(typed);
	};
	const rollMine = async () => {
		const e = await roll({expression: d20Expr(bonus), label: `${name}: initiative`, kind: "initiative"});
		if (e) await send(e.result.total);
	};
	const form = <form className="init-mine" onSubmit={submit}>
		<b className="grow">{name}{value != null ? <span className="small muted"> {t("init.mine", {n: value})}</span> : null}</b>
		<label className="init-field"><span>{t("init.total", {bonus: fmtMod(bonus)})}</span>
			<input type="number" inputMode="numeric" min={-20} max={60} value={text} onChange={e => setText(e.target.value)} /></label>
		<button className="btn btn-primary" disabled={typed == null || closed}>{t("init.submit")}</button>
		<span className="init-mine__roll">
			<span className="small muted">{t("init.or")}</span>{" "}
			<button type="button" className="btn" disabled={closed} onClick={rollMine}><DieIcon /> {t("init.rollInit")} ({fmtMod(bonus)})</button>
		</span>
	</form>;
	return running && value != null ? <details className="init-mine-fold"><summary>{t("init.changeMine", {name, n: value})}</summary>{form}</details> : form;
}

export function PlayerView ({party, sidekicks, init}) {
	const t = useT();
	const [table] = useTable(party.id);
	const mine = party.members.filter(m => party.myCharacters.includes(m.characterId));
	const running = isRunning(init);
	const current = init.combatants.find(c => c.id === init.currentId);
	const turn = running && current ? <span>{t("init.turnOf", {name: current.name})}</span> : null;
	return <>
		<div className="init-bar">
			<span className="init-bar__state"><b>{running ? t("init.round", {n: init.round || 1}) : t("init.before")}</b>{turn}</span>
		</div>
		{mine.map(m => <OwnValue key={m.characterId} party={party} name={m.name} bonus={memberInitiative(party, m)} who={{characterId: m.characterId}}
			value={init.combatants.find(c => c.characterId === m.characterId)?.init} closed={isAway(table)} running={running} />)}
		{sidekicks.map(x => <OwnValue key={x.id} party={party} name={x.name} bonus={x.init || 0} who={{sidekickId: x.id}}
			value={init.combatants.find(c => c.sidekickId === x.id)?.init} closed={isAway(table)} running={running} />)}
		<div className="panel init-list"><div className="panel__body" style={{padding: 0}}>
			{init.combatants.length
				? init.combatants.map(c => <ViewRow key={c.id} c={c} current={c.id === init.currentId}
					member={party.members.find(m => m.characterId === c.characterId)} />)
				: <p className="muted" style={{padding: 10}}>{t("init.empty")}</p>}
		</div></div>
	</>;
}
