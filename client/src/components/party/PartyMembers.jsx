// The characters of a party, one row each: hit points, the values that the DM asks for, spell slots,
// resources and conditions. On a phone the same row stands in short lines.
import {useT} from "../../i18n/index.js";
import {CharPortrait} from "../portrait/CharPortrait.jsx";
import {navigate} from "../../lib/router.js";
import {markText} from "../sheet/MasteryMarks.jsx";
import {MoreMenu} from "../sheet/SheetTop.jsx";
import {Bonus, Icon} from "../ui.jsx";
import {memberReady, xpText} from "./Levels.jsx";
import {currentHp} from "../../lib/hp-input.js";
import {memberInitiative} from "../../lib/character.js";
import {HpBar} from "../HpBar.jsx";
import {countedXp} from "@shared/leveling.js";
import {pointPool, spentPoints} from "@shared/engine/spell-points.js";
import {moreAbilities} from "@shared/engine/more-abilities.js";
import {COVER} from "@shared/engine/sheet/cover.js";

const nameOf = key => String(key).split("|")[0];
const left = (max, used) => Math.max(0, max - (used || 0));

/** The state of a character in one word, or null while more than half of the hit points are left. */
export function statusOf (state, max) {
	const cur = currentHp(state, max);
	if (!max || cur * 2 > max) return null;
	if (cur > 0) return "bloodied";
	if ((state.deathSaves?.fail || 0) >= 3) return "dead";
	return (state.deathSaves?.success || 0) >= 3 ? "stable" : "down";
}

/** Free and used spell slots of one level as dots. */
function Slots ({label, name, max, used}) {
	const t = useT();
	const free = left(max, used);
	return <span className="crew-slots" role="img" aria-label={t("party.slots", {name, free, max})} title={t("party.slots", {name, free, max})}>
		<span className="crew-slots__level">{label}</span>{Array.from({length: max}, (_, i) => <i key={i} className={i < free ? "" : "used"} />)}
	</span>;
}

function Member ({m, leveling, variants, here, onKick, onSave}) {
	const t = useT();
	const s = m.summary || {};
	const st = m.state || {};
	const max = s.hpMax || 0;
	const cur = currentHp(st, max);
	const status = statusOf(st, max);
	const saves = st.deathSaves || {};
	const stats = [
		["ac", s.ac], ["initiative", <Bonus value={memberInitiative({variants}, m)} />], ["perception", s.passivePerception], ["insight", s.passiveInsight],
		["investigation", s.passiveInvestigation], ["spellDc", s.spellDc || "–"],
		...moreAbilities(variants).map(ab => [ab, s.more?.[ab]]),
	];
	const slots = (s.slots || []).map((n, i) => ({n, level: i + 1, used: st.slotsUsed?.[i]})).filter(x => x.n);
	const points = variants?.spells === "points" && s.slots ? pointPool(s.slots) : null;
	const hasTags = Boolean(status || st.wildShape || st.cover || st.conditions?.length || st.masteryMarks?.length || st.exhaustion || st.concentration);
	const resources = (s.resources || []).map(r => `${r.name} ${left(r.max, r.used)}/${r.max}`).join(" · ");
	return <article className={`crew-row${status ? ` crew-row--${status}` : ""}`} aria-label={m.name}>
		<CharPortrait id={m.characterId} char={m} size={48} />
		<div className="crew-who">
			<a className="crew-who__name" href={`#/c/${m.characterId}/sheet`}>{m.name}</a>
			<div className="small muted crew-who__sub">{[
				s.species, s.classes, m.player, leveling?.mode === "xp" ? xpText(t, countedXp(st.xp, m.level, leveling.steps), m.level, leveling.steps) : null
			].filter(Boolean).join(" · ")}</div>
			{here === null ? null : <span className={`small live-dot${here ? "" : " live-dot--off"}`}>{t(here ? "table.here" : "table.away")}</span>}
			{memberReady(m, leveling) ? <span className="pill pill--ok">{t("party.levelOpen")}</span> : null}
		</div>
		<div className="crew-hp">
			<div className="crew-hp__text">
				<Icon name="heart" size={14} />{" "}
				<b>{cur}</b>
				<span className="muted">/{max}</span>
				{st.hp?.temp ? <span className="crew-hp__temp" title={t("party.tempHp")}>+{st.hp.temp}</span> : null}
			</div>
			<HpBar cur={cur} max={max} temp={st.hp?.temp} />
		</div>
		<dl className="crew-stats" style={stats.length > 6 ? {"--stats": stats.length} : undefined}>{stats.map(([k, v]) => <div key={k}
			title={t(`party.stat.${k}`)}><dt>{t(`party.short.${k}`)}</dt><dd>{v ?? "–"}</dd></div>)}</dl>
		<div className="crew-more small">
			{hasTags ? <div className="crew-tags">
				{status ? <span className={`crew-status crew-status--${status}`}>
					{t(`party.status.${status}`)}
					{status === "down" && (saves.success || saves.fail)
						? ` ${t("party.deathSaves", {success: saves.success || 0, fail: saves.fail || 0})}`
						: ""}
				</span> : null}
				{st.wildShape ? <span className="cond-chip crew-cap">{t("comp.ws.inForm", {name: st.wildShape.name})}</span> : null}
				{COVER.has(st.cover) ? <span className="cond-chip" title={t("cover.gives", {n: COVER.get(st.cover)})}>
					{`${t(`cover.${st.cover}`)} +${COVER.get(st.cover)}`}
				</span> : null}
				{(st.conditions || []).map(c => <span key={c} className="cond-chip crew-cap">{nameOf(c)}</span>)}
				{(st.masteryMarks || []).map(m => <span key={m.id} className="cond-chip cond-chip--mark crew-cap" title={markText(t, m)}>
					{nameOf(m.mastery)}
				</span>)}
				{st.exhaustion ? <span className="cond-chip">{t("sheet.exhaustion")} {st.exhaustion}</span> : null}
				{st.concentration ? <span className="pill">
					{t("sheet.concentratingOn")}{" "}
					<span className="crew-cap">{nameOf(st.concentration)}</span>
				</span> : null}
			</div> : null}
			{slots.length || s.pact ? <div className="crew-tags">
				{points
					? <span className="crew-points" title={t("points.title")}>{t("points.left", {left: spentPoints(st, s.slots).left, max: points.max})}</span>
					: slots.map(x => <Slots key={x.level} label={x.level} name={t("party.slotLevel", {level: x.level})} max={x.n} used={x.used} />)}
				{s.pact ? <Slots label={t("party.pactShort", {level: s.pact.level})} name={t("sheet.pactSlots", {level: s.pact.level})} max={s.pact.count}
					used={st.pactUsed} /> : null}
			</div> : null}
			{resources ? <div className="crew-resources" title={resources}>{resources}</div> : null}
		</div>
		{onKick ? <MoreMenu label="⋯" name={t("party.memberMenu", {name: m.name})}>
			<button type="button" onClick={() => navigate(`/c/${m.characterId}/sheet`)}><Icon name="sheet" />{t("party.viewSheet")}</button>
			<button type="button" onClick={onSave}><Icon name="download" />{t("party.saveMember")}</button>
			<button type="button" onClick={onKick}><Icon name="leave" />{t("party.remove")}</button>
		</MoreMenu> : null}
	</article>;
}

/**
 * `onKick` and `onSave` get the member. Without `onKick`, the rows have no menu. `isHere(member)` says whether the player is connected,
 * or null when nobody knows. `variants` are those of the party.
 */
export function PartyMembers ({members, leveling, variants, isHere = () => null, onKick, onSave}) {
	const t = useT();
	return <section className={`crew${onKick ? " crew--menu" : ""}`} aria-label={t("party.members")}>
		{members.map(m => <Member key={m.characterId} m={m} leveling={leveling} variants={variants} here={isHere(m)} onKick={onKick ? () => onKick(m) : null}
			onSave={() => onSave(m)} />)}
	</section>;
}
