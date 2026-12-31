// The dialog behind the speed: the speeds, the jumps, what the character can carry, and a fall with its damage. Each value
// has its reasons. The rules are in @shared/engine/sheet/movement.js and load.js.
import {useState} from "react";
import {conditionChoices} from "@shared/engine/conditions.js";
import {fall, fallDamage} from "@shared/engine/sheet/movement.js";
import {displayName} from "@shared/util.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {DieIcon, IntField, Modal} from "../ui.jsx";
import {loadReasons, partsText} from "./reason-text.js";
import {takeDamage} from "./take-damage.js";

function Row ({name, value, why}) {
	return <li className="number-row number-row--wide">
		<span className="number-row__name">{name}</span>
		<b className="number-row__total">{value}</b>
		<span className="number-row__why small muted">{why}</span>
	</li>;
}

function Speeds ({sheet}) {
	const t = useT();
	const others = Object.entries(sheet.speed).filter(([kind, feet]) => kind !== "walk" && feet);
	return <ul className="list-plain number-list">
		<Row name={t("movement.walk")} value={t("common.feet", {n: sheet.speed.walk})} why={partsText(t, sheet.speedParts, {isTotal: true})} />
		{others.map(([kind, feet]) => <Row key={kind} name={displayName(kind)} value={feet === true ? "" : t("common.feet", {n: feet})} />)}
	</ul>;
}

function Jumps ({jumps: {long, high, runUp, runUpBy, by}}) {
	const t = useT();
	const row = (key, {run, stand, parts}) => <Row name={t(`movement.${key}`)} value={t("common.feet", {n: run})}
		why={`${partsText(t, parts, {isTotal: true})} · ${t("movement.standing", {n: stand})}`} />;
	return <>
		<ul className="list-plain number-list">{row("longJump", long)}{row("highJump", high)}</ul>
		<p className="small muted">{[
			runUp ? t(runUpBy ? "movement.runUpBy" : "movement.runUp", {n: runUp, name: runUpBy}) : t("movement.noRunUp", {name: runUpBy}),
			by ? t("movement.jumpBy", {name: by}) : "",
			t("movement.jumpCost"),
		].filter(Boolean).join(" ")}</p>
	</>;
}

function Load ({carry}) {
	const t = useT();
	const pounds = n => t("movement.pounds", {n});
	return <>
		<ul className="list-plain number-list">
			<Row name={t("movement.carried")} value={pounds(carry.weight)} why={carry.coins ? t("movement.coins", {n: carry.coins}) : ""} />
			<Row name={t("movement.capacity")} value={pounds(carry.capacity)} why={loadReasons(t, carry)} />
			<Row name={t("movement.lifts")} value={pounds(carry.lifts)} why={t("movement.liftsHelp")} />
		</ul>
		{carry.isOver ? <p className="small carry-over text-danger">{t("movement.over")}</p> : null}
	</>;
}

/** What a feature does at a fall, for its switch. */
function fallText (t, {none, upTo, half, lessFeet, less, reaction}) {
	const texts = [
		none ? t(upTo ? "movement.fall.noneUpTo" : "movement.fall.none", {n: upTo}) : null,
		half ? t("movement.fall.half") : null,
		lessFeet ? t("movement.fall.lessFeet", {n: lessFeet}) : null,
		less ? t("movement.fall.less", {n: less}) : null,
		reaction ? t("movement.fall.reaction") : null,
	];
	return texts.filter(Boolean).join(", ");
}

/** A fall from a height: the dice, what makes it softer, and the damage. The player can leave out what does not help now. */
function Fall ({char, sheet, idx, policy, roll, setState}) {
	const t = useT();
	const {toast} = useApp();
	const [height, setHeight] = useState(10);
	const [off, setOff] = useState([]);
	const [rolled, setRolled] = useState(null);
	const [isProne, setIsProne] = useState(true);
	const rules = sheet.falls.filter(({name}) => !off.includes(name));
	const now = fall(height, rules);
	const damage = rolled === null ? null : fallDamage(rolled, now);
	const change = fn => value => {
		setRolled(null);
		fn(value);
	};
	const rollFall = async () => {
		const entry = await roll({expression: now.dice, label: t("movement.fall.label", {n: height}), kind: "damage"});
		if (entry) setRolled(entry.result.total);
	};
	const prone = conditionChoices(idx, {ruleset: char.ruleset, policy, value: char.state.conditions}).find(({name}) => name === "Prone");
	const take = () => {
		takeDamage({st: char.state, sheet, setState, t, toast}, {kind: "damage", n: damage, type: "bludgeoning"});
		if (isProne && prone) setState(s => {
			if (!s.conditions.includes(prone.key)) s.conditions = [...s.conditions, prone.key];
		});
		setRolled(null);
	};
	return <>
		<div className="row fall-row">
			<label>{t("movement.fall.height")} <IntField min={0} max={9999} value={height} onCommit={change(setHeight)} /> {t("common.ft")}</label>
			<button type="button" className="btn btn-sm" disabled={!now.dice} onClick={rollFall}><DieIcon /> {now.dice || t("movement.fall.noDamage")}</button>
		</div>
		{sheet.falls.map(rule => <label key={rule.name} className="row small fall-rule">
			<input type="checkbox" checked={!off.includes(rule.name)}
				onChange={e => change(setOff)(e.target.checked ? off.filter(name => name !== rule.name) : [...off, rule.name])} />
			<span><b>{rule.name}</b>: {fallText(t, rule)}</span>
		</label>)}
		{damage === null ? null : <div className="row fall-row" role="status" data-testid="fall-damage">
			<span>{t(now.less || now.half ? "movement.fall.reduced" : "movement.fall.rolled", {total: rolled, damage, names: now.by.join(", ")})}</span>
			{setState && damage > 0 ? <>
				{prone ? <label>
					<input type="checkbox" checked={isProne} onChange={e => setIsProne(e.target.checked)} /> {t("movement.fall.prone")}
				</label> : null}
				<button type="button" className="btn btn-sm btn-primary" onClick={take}>{t("movement.fall.take", {n: damage})}</button>
			</> : null}
		</div>}
		<p className="small muted fall-help">{t("movement.fall.help")}</p>
	</>;
}

/** `char` has the play state of now. `setState` is null for a viewer who cannot change it. */
export function MovementDialog ({char, sheet, idx, policy, roll, setState, onClose}) {
	const t = useT();
	return <Modal title={t("movement.title")} onClose={onClose}
		footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		<h4 className="section-title">{t("sheet.speed")}</h4>
		<Speeds sheet={sheet} />
		<h4 className="section-title">{t("movement.jumps")}</h4>
		<Jumps jumps={sheet.jumps} />
		<h4 className="section-title">{t("movement.fall.title")}</h4>
		<Fall char={char} sheet={sheet} idx={idx} policy={policy} roll={roll} setState={setState} />
		<h4 className="section-title">{t("movement.load")}</h4>
		<Load carry={sheet.carry} />
	</Modal>;
}
