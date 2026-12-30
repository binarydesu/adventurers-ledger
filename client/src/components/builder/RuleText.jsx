// The text of the rule behind a decision: folded at the decision, or in a column beside the decisions.
import {useT} from "../../i18n/index.js";
import {ruleOf} from "@shared/engine/rule-text.js";
import {useApp} from "../../lib/app.jsx";
import {Entries} from "../Entries.jsx";

const RuleEntries = ({rule}) => <div className="body"><Entries entries={rule.entries} ctx={{label: rule.name}} /></div>;

/** `rule` comes from `ruleOf`. Without a rule, there is nothing to open. */
export function RuleFold ({rule}) {
	const t = useT();
	if (!rule) return null;
	return <details className="choice__rule">
		<summary>{t("choice.rule", {name: rule.name})}</summary>
		<RuleEntries rule={rule} />
	</details>;
}

/**
 * The column on a wide screen: the rule of the decision that the player works on, and below it the other new features.
 * `active` is the decision, or null.
 */
export function RuleColumn ({active, result, gained}) {
	const t = useT();
	const {idx} = useApp();
	const rule = active ? ruleOf(active, result, idx) : null;
	const others = gained.filter(f => f.name !== rule?.name);
	return <aside className="levelup-rules" aria-label={t("levelup.rules")} data-testid="levelup-rules">
		{active ? <div className="panel"><div className="panel__body">
			<h3>{rule ? t("choice.rule", {name: rule.name}) : t(active.labelKey, active.params)}</h3>
			{rule ? <RuleEntries rule={rule} /> : <p className="muted">{t("levelup.noRule")}</p>}
		</div></div> : null}
		{others.length ? <div className="panel"><div className="panel__body">
			<h3>{t("levelup.gains")}</h3>
			{others.map((f, i) => <details key={i} className="feature">
				<summary><span className="name">{f.name}</span></summary>
				<RuleEntries rule={f} />
			</details>)}
		</div></div> : null}
	</aside>;
}
