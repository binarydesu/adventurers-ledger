// The cover of the character, in the dialog of "+ Effect". It is a part of the play state, see shared/engine/sheet/cover.js.
import {COVER} from "@shared/engine/sheet/cover.js";
import {useT} from "../../i18n/index.js";

/** One chip for each kind of cover. A second click takes it away. `sheet.cover` can also come from a feature. */
export function CoverPicker ({value, given, setState}) {
	const t = useT();
	return <section data-testid="cover">
		<h4 className="section-title">{t("cover.title")}</h4>
		<div className="chips">{[...COVER].map(([kind, bonus]) => {
			const on = value === kind;
			return <button key={kind} type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => setState(s => {
				if (on) delete s.cover;
				else s.cover = kind;
			})}>{`${t(`cover.${kind}`)} +${bonus}`}</button>;
		})}</div>
		{given?.by ? <p className="small">{t("cover.given", {kind: t(`cover.${given.kind}`), name: given.by})}</p> : null}
		<p className="small muted">{t("cover.help")}</p>
	</section>;
}
