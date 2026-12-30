// The variants of the rules in the settings of a party, and their names.
import {SKILL_VARIANTS} from "@shared/engine/curated.js";
import {variantsIn} from "@shared/engine/skills.js";
import {VARIANTS, variantKinds} from "@shared/variants.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";

const valueName = (t, kind, value) => (kind === "skills" ? SKILL_VARIANTS[value].name : t(`variant.${kind}.${value}`));

/** The names of the variants that a party plays, for the head of its page. */
export const variantNames = (t, {variants, ruleset}) => variantKinds(ruleset)
	.filter(kind => variants?.[kind])
	.map(kind => valueName(t, kind, variants[kind]));

/** One list for each kind that the version of the rules has. A book shows only when the data has it, or when the party plays it already. */
export function VariantFields ({variants, ruleset, onChange}) {
	const t = useT();
	const {idx} = useApp();
	const inData = variantsIn(idx?.skills);
	const kinds = variantKinds(ruleset)
		.map(kind => [kind, VARIANTS[kind].filter(v => kind !== "skills" || inData.includes(v) || variants?.skills === v)])
		.filter(([, values]) => values.length);
	if (!kinds.length) return null;
	return <section data-testid="variants">
		<h3 className="section-title">{t("variant.title")}</h3>
		<p className="small muted">{t("variant.hint")}</p>
		<div className="variant-fields">{kinds.map(([kind, values]) => <div key={kind} className="field">
			<label htmlFor={`variant-${kind}`}>{t(`variant.${kind}`)}</label>
			<select id={`variant-${kind}`} aria-describedby={`variant-${kind}-hint`} value={variants?.[kind] || ""} onChange={e => {
				const {[kind]: _, ...rest} = variants || {};
				onChange(e.target.value ? {...rest, [kind]: e.target.value} : rest);
			}}>
				<option value="">{t("variant.none")}</option>
				{values.map(v => <option key={v} value={v}>{valueName(t, kind, v)}</option>)}
			</select>
			<span id={`variant-${kind}-hint`} className="hint">{t(`variant.${kind}.hint`)}</span>
		</div>)}</div>
	</section>;
}
