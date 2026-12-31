// The favorite monsters of the player as buttons, for a companion or a form.
import {useT} from "../../i18n/index.js";
import {useMonsterStat} from "../../lib/monster-stats.js";
import {Star, useFavorites} from "./Favorites.jsx";
import {allowedMonsters} from "../../lib/monster-list.js";
import {displayName} from "@shared/util.js";

/**
 * The favorite monsters as buttons, for a choice with one click. Those from a source that is not allowed stay out, as in
 * the list. `check(stat)` gives {off, note}: whether the button is off, and the text that says why.
 */
export function FavoriteMonsters ({kind, label, action, check, onPick, sources}) {
	const ids = allowedMonsters(useFavorites(kind).map(k => ({k, source: k.split("|")[1] || ""})), sources?.policy).map(x => x.k);
	return ids.length ? <div className="fav-monsters" role="group" aria-label={label}>
		{ids.map(k => <FavoriteMonster key={k} k={k} kind={kind} action={action} check={check} onPick={onPick} />)}
	</div> : null;
}

function FavoriteMonster ({k, kind, action, check, onPick}) {
	const t = useT();
	const {stat, error, retry} = useMonsterStat(k);
	const {off = false, note = null} = stat ? check?.(stat) || {} : {};
	const name = stat?.name || displayName(k.split("|")[0]);
	return <span className="fav-monster">
		{error === "failed" ? <button type="button" className="btn btn-sm" title={t("comp.notLoaded")} onClick={retry}>
			<b>{name}</b>{" "}
			<span className="small muted">{t("common.retry")}</span>
		</button>
			: <button type="button" className="btn btn-sm" disabled={!stat || off} aria-label={t(action, {name})} title={t(action, {name})}
				onClick={() => onPick(stat)}>
				<b>{name}</b>{" "}
				<span className="small muted">{error ? t("comp.notInData") : stat ? t("enc.cr", {cr: stat.cr ?? "—"}) : ""}</span>
			</button>}
		{note}
		<Star kind={kind} id={k} name={name} />
	</span>;
}
