// The question after a time without a connection: the own changes or those of the server.
import {useT} from "../../i18n/index.js";

const MAX_NAMES = 6;

/** The own changes and those of the server hit the same values while there was no connection. The DM says which ones count. */
export function Clash ({clash: {names, turn, order}, onChoose}) {
	const t = useT();
	const all = [...names, ...(turn ? [t("init.clash.turn")] : []), ...(order ? [t("init.clash.order")] : [])];
	const shown = all.length > MAX_NAMES ? [...all.slice(0, MAX_NAMES), t("init.clash.more", {n: all.length - MAX_NAMES})] : all;
	return <div className="alert alert-warning init-arriving" role="alert">
		<span className="init-arriving__text">{t("init.clash", {names: shown.join(", ")})}</span>
		<span className="row wrap">
			<button type="button" className="btn btn-sm" onClick={() => onChoose(true)}>{t("init.clash.mine")}</button>
			<button type="button" className="btn btn-sm" onClick={() => onChoose(false)}>{t("init.clash.theirs")}</button>
		</span>
	</div>;
}
