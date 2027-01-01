// Wild Shape for the character sheet. The rules are in shared/engine/companions.js. This file only shows them and writes
// the play state.
import {useCallback, useMemo, useState} from "react";
import {storage} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal, IntField} from "../ui.jsx";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
import {MonsterModal, NoStat} from "../MonsterStat.jsx";
import {castingText} from "./reason-text.js";
import {useMonsterStat} from "../../lib/monster-stats.js";
import {useFavorites} from "./Favorites.jsx";
import {wildShapePreset} from "../../lib/monster-list.js";
import {takeDamage} from "./take-damage.js";
import {countersNamed, spendUses, usesLeft} from "@shared/engine/counters.js";
import {wildShapeInfo, formProblems, startWildShape, endWildShape, damageWildShape, healWildShape} from "@shared/engine/companions.js";
import {MonsterBrowser} from "../MonsterBrowser.jsx";
import {FavoriteMonsters} from "./FavoriteMonsters.jsx";
import {MonsterActions} from "./MonsterActions.jsx";
import {ruleFor} from "@shared/engine/rule-differences.js";

const PROBLEM_KEYS = {type: "comp.ws.problem.type", cr: "comp.ws.problem.cr", fly: "comp.ws.problem.fly", swim: "comp.ws.problem.swim"};

function limitText (info, t) {
	if (!info.limit) return t("comp.ws.noLimits");
	const l = info.limit;
	const parts = [t("comp.ws.maxCr", {cr: l.crText})];
	if (l.noFly) parts.push(t("comp.ws.noFly"));
	if (l.noSwim) parts.push(t("comp.ws.noSwim"));
	return t("comp.ws.limits", {level: info.classLevel, limits: parts.join(", ")});
}

/**
 * Whether the hit points of a form are a pool of their own: the last choice of the player, for the next form and for the favorites. The
 * first choice is the one of the rules version.
 */
const poolKey = ruleset => (ruleset === "2024" ? "ledger.formPool.2024" : "ledger.formPool");
const hasOwnPool = ruleset => storage.get(poolKey(ruleset), ruleFor(ruleset, "wildShape").hasOwnHitPoints) !== false;
const formHp = m => Math.max(0, Math.min(9999, m.hp ?? 1));
/** The counter of Wild Shape, or undefined when the character can change without a limit. */
const wildShapeUses = (result, info) => countersNamed(result.sheet.resources, info.name || "Wild Shape").find(r => !r.unlimited);

function FormPicker ({info, result, sources, onPick, onClose, t}) {
	const {ruleset} = result;
	const [chosen, setChosen] = useState(null);
	const [hpMax, setHpMax] = useState(1);
	const [pool, setPool] = useState(() => hasOwnPool(ruleset));
	const [spend, setSpend] = useState(true);
	const [reading, setReading] = useState(false);
	const resource = wildShapeUses(result, info);
	const {formTempHp: temp} = result.sheet;
	const presetFor = useCallback(() => wildShapePreset(info), [info]);
	// A form beyond the limits has a mark, whatever the filters show.
	const marksFor = useCallback(m => formProblems(m, info).map(p => <span key={p} className="pill pill--warn">{t(PROBLEM_KEYS[p])}</span>), [info, t]);
	const choose = ({entry: m}) => {
		if (chosen?.k === m.k) return;
		setChosen(m);
		setHpMax(formHp(m));
	};
	return <>
		<Modal title={t("comp.ws.choose")} onClose={onClose} variant="picker" footer={<>
			<div className="picker__chosen">{chosen ? <>
				<b className="picker__name">{chosen.name}</b>
				{marksFor(chosen)}
				<button type="button" className="btn btn-xs picker__read" onClick={() => setReading(true)}>{t("comp.fullEntry")}</button>
			</> : <span className="small muted">{t("comp.ws.pickFirst")}</span>}</div>
			{chosen ? <>
				<label className="row small">{t("comp.ws.formHp")} <IntField min={0} max={9999} value={hpMax} onCommit={setHpMax} style={{width: 72}} /></label>
				<label className="row small"><input type="checkbox" checked={pool} onChange={e => {
					setPool(e.target.checked);
					storage.set(poolKey(ruleset), e.target.checked);
				}} /> {t("comp.ws.pool")}</label>
				{resource ? <label className="row small">
					<input type="checkbox" checked={spend} onChange={e => setSpend(e.target.checked)} />{" "}
					{t("comp.ws.spend")}
				</label> : null}
				{temp ? <span className="small muted">{t("comp.ws.tempHp", {n: temp.value, name: temp.name})}</span> : null}
			</> : null}
			<button type="button" className="btn btn-primary picker__assume" disabled={!chosen}
				onClick={() => onPick({m: chosen, hpMax, pool, spend: Boolean(resource) && spend, resource})}>{t("comp.ws.assume")}</button>
		</>}>
			<p className="small muted picker__limits">{limitText(info, t)}</p>
			<MonsterBrowser ruleset={ruleset} sources={sources} favorites="form" presetFor={presetFor}
				presetLabel={t("comp.ws.myLimits")} clearLabel={t("comp.ws.showAll")}
				marksFor={marksFor}
				initialSort="cr" pickOnShow emptyText={t("comp.ws.noResults")}
				action={{label: () => t("common.select"), active: r => chosen?.k === r.key, onClick: choose}} />
		</Modal>
		{reading && chosen ? <MonsterModal k={chosen.k} name={chosen.name} onClose={() => setReading(false)} /> : null}
	</>;
}

/** Wild Shape panel on the Main tab: pick a form while none is active, the form and Revert while one is. */
export function WildShapePanel ({char, result, setState, roll, modeOf, canEditState, sources}) {
	const t = useT();
	const info = useMemo(() => wildShapeInfo(result), [result]);
	const st = char.state;
	const ws = st.wildShape;
	const {stat, error, retry} = useMonsterStat(ws?.form || null);
	const [picking, setPicking] = useState(false);
	const hasFavorites = useFavorites("form").length > 0;
	if (!info.available && !ws) return null;
	const own = st.hp.current ?? result.sheet.hp.max;
	const revert = () => setState(s => {
		Object.assign(s, endWildShape(s));
	});
	const assume = ({m, hpMax, pool, spend, resource}) => {
		setState(s => {
			Object.assign(s, startWildShape(s, {form: m.k, name: m.name, hpMax, pool, tempHp: result.sheet.formTempHp?.value}));
			if (spend && resource) spendUses(s, resource);
		});
		setPicking(false);
	};
	const resource = wildShapeUses(result, info);
	const spent = Boolean(resource) && usesLeft(st, resource) < 1;
	const checkForm = m => {
		const problems = formProblems(m, info);
		return {off: spent || problems.length > 0, note: problems.map(p => <span key={p} className="pill pill--warn">{t(PROBLEM_KEYS[p])}</span>)};
	};
	const assumeFavorite = m => assume({m, hpMax: formHp(m), pool: hasOwnPool(result.ruleset), spend: true, resource});
	const favoritesHint = () => {
		if (!hasFavorites) return "comp.ws.favoritesHint";
		if (spent) return "comp.ws.noUses";
		return resource ? "comp.ws.favoritesUse" : "comp.ws.favoritesFree";
	};
	/** What the form can do. Its other values are the ones of the sheet. */
	const statBlock = () => {
		if (stat) return <MonsterActions stat={stat} roll={roll} who={ws.name} modeOf={modeOf} own={result.sheet} />;
		return error ? <NoStat error={error} retry={retry} /> : <p className="small muted">{t("common.loading")}</p>;
	};
	return <div className="panel" data-testid="wild-shape">
		<div className="panel__head"><h3 className="panel__title">{t("comp.ws.title")}</h3>
			{ws ? <span className="pill pill--ok">{ws.name}</span> : null}
		</div>
		<div className="panel__body">
			{ws ? <>
				<div className="row">
					<span className="grow">
						{t("comp.ws.active", {name: ws.name})}{" "}
						<span className="small muted">{t("comp.ws.ownHp", {cur: own, max: result.sheet.hp.max})}</span>
					</span>
					{canEditState ? <button className="btn btn-sm" data-testid="ws-revert" onClick={revert}>{t("comp.ws.revert")}</button> : null}
				</div>
				{statBlock()}
				{!ws.pool ? <p className="small muted">{t("comp.ws.noPool")}</p> : null}
				<p className="small muted">{[t("comp.ws.items"), castingText(result.sheet.form, t)].filter(Boolean).join(" ")}</p>
			</> : <>
				<p className="small muted">{limitText(info, t)}</p>
				{canEditState ? <>
					<FavoriteMonsters kind="form" label={t("comp.ws.favorites")} action="comp.ws.assumeOne" sources={sources} check={checkForm}
						onPick={assumeFavorite} />
					<p className="small muted">{t(favoritesHint())}</p>
				</> : null}
				{canEditState
					? <button className="btn btn-sm" data-testid="ws-assume" onClick={() => setPicking(true)}>{t("comp.ws.assumeBtn")}</button>
					: null}
			</>}
		</div>
		{picking ? <FormPicker info={info} result={result} sources={sources} onPick={assume} onClose={() => setPicking(false)} t={t} /> : null}
	</div>;
}

/** Replaces the hit point box while a form with its own pool is active. The defenses of the sheet have the ones of the form. */
export function FormHpBox ({char, sheet, setState, t}) {
	const {toast} = useApp();
	const st = char.state;
	const ws = st.wildShape;
	const ownMax = sheet.hp.max;
	/** A typed new value corrects the pool: it is no hit, so nothing asks for a concentration save. */
	const correct = n => {
		const r = damageWildShape(st, n, ownMax);
		setState(s => {
			Object.assign(s, damageWildShape(s, n, ownMax).state);
		});
		if (r.ended) toast(t("comp.ws.ended", {carried: r.carried}), "info");
	};
	const heal = n => setState(s => {
		Object.assign(s, healWildShape(s, n));
	});
	// The same typed field as for the own hit points. A form has no temporary hit points of its own.
	const apply = op => {
		if (op.kind === "damage") takeDamage({st, sheet, setState, t, toast}, op);
		else if (op.kind === "heal") heal(op.n);
		else if (op.kind !== "set") return false;
		else if (op.n < ws.hp) correct(ws.hp - op.n);
		else heal(op.n - ws.hp);
		return true;
	};
	return <div className="stat hp-box" data-testid="form-hp-box">
		<div className="label">{t("comp.ws.formHp")}: {ws.name}</div>
		<div className="hp-fields">
			<span className="hp-field__row">
				<HpField value={ws.hp} label={t("sheet.hpCurrent")} title={t("sheet.hpInputHelp")} defense={sheet} onApply={apply} />
				<span className="hp-max">/ {ws.hpMax}</span>
			</span>
		</div>
		<HpBar cur={ws.hp} max={ws.hpMax} />
		<div className="sub">{t("comp.ws.ownHp", {cur: st.hp.current ?? ownMax, max: ownMax})}</div>
	</div>;
}
