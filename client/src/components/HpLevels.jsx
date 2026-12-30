// The hit points that each level gave: the average or a roll. The first level always has the most.
import {useT} from "../i18n/index.js";
import {cryptoRandInt} from "@shared/dice.js";
import {averageHp} from "@shared/engine/hit-points.js";
import {DieIcon} from "./ui.jsx";

/** `averageOnly`: the party allows no rolls, so the table only shows the values. */
export function HpLevels ({char, sheet, update, averageOnly = false}) {
	const t = useT();
	const {classes} = sheet;
	const setHp = (i, hp) => update({...char, levels: char.levels.map((x, j) => (j === i ? {...x, hp} : x))});
	const nameOf = l => (classes.length > 1 ? classes.find(c => c.key === l.classKey)?.name : null);
	const picker = (l, i) => <select value={char.levels[i]?.hp ?? ""} aria-label={t("sheet.hpOfLevel", {n: l.level})}
		onChange={e => setHp(i, e.target.value ? Number(e.target.value) : null)}>
		<option value="">{t("sheet.average")} ({averageHp(l.faces)})</option>
		{Array.from({length: l.faces}, (_, n) => <option key={n + 1} value={n + 1}>{n + 1}</option>)}
	</select>;
	return <table className="table"><tbody>{sheet.hp.levels.map((l, i) => {
		const isFixed = i === 0 || averageOnly;
		return <tr key={i}>
			<td>{t("common.level")} {l.level} {nameOf(l) ? <span className="muted">{nameOf(l)}</span> : null}</td>
			<td>d{l.faces}</td>
			<td>{isFixed ? l.value : picker(l, i)}</td>
			<td>{isFixed ? null
				: <button className="btn btn-xs" onClick={() => setHp(i, cryptoRandInt(l.faces))}><DieIcon /> {t("sheet.rollHp")}</button>}</td>
		</tr>;
	})}</tbody></table>;
}
