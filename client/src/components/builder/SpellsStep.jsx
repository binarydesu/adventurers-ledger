// The builder step "Spells".
import {useT} from "../../i18n/index.js";
import {isExtra, stepOf} from "../../lib/builder-steps.js";
import {fmtMod} from "@shared/util.js";
import {ChoiceList, PoolCard} from "./Choices.jsx";

export function SpellsStep ({ctx}) {
	const t = useT();
	const {char, update, result} = ctx;
	const own = p => !p.optional && stepOf(p) === "spells";
	const hasAny = result.pools.some(own) || result.choices.some(c => stepOf(c) === "spells" && !isExtra(c));
	const extras = result.pools.filter(p => p.optional);
	const sc = result.sheet.spellcasting;
	const numbers = block => {
		const attack = block.ability
			? `${t("sheet.spellDc")} ${block.dc}, ${t("sheet.spellAttack")} ${fmtMod(block.attackDice ?? block.attack)}`
			: null;
		const level = block.maxLevel ? `max level ${block.maxLevel}` : null;
		return [attack, level].filter(Boolean).join(", ");
	};
	return <>
		{sc.classes.map(b => <p key={b.classKey} className="small"><b>{b.className}</b>: {numbers(b)}</p>)}
		{hasAny
			? <ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "spells" && !isExtra(c)} poolFilter={own} classFirst
				sourcePolicy={ctx.policy} />
			: <p className="muted">{t("builder.spellsNone")}</p>}
		<section className="extras" data-testid="extras">
			<h3 className="section-title">{t("builder.extras")}</h3>
			<p className="small muted">{t("builder.extras.hint")}</p>
			<div className="choices">{extras.map(p => <PoolCard key={p.id} pool={p} char={char} onChange={update} sourcePolicy={ctx.policy} />)}</div>
			{result.choices.some(isExtra) ? <div className="mt">
				<ChoiceList result={result} char={char} onChange={update} filter={isExtra} sourcePolicy={ctx.policy} />
			</div> : null}
		</section>
	</>;
}
