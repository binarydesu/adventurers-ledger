// Small coin pictures for the five currencies, and the places that show amounts. The pictures are drawn
// here, so the app ships no artwork of others. Each metal has its own colour and its own mark, so that the
// coins differ in shape too, not only in colour. A picture is decoration: the text beside it says the same.
import {useState} from "react";
import {useT} from "../i18n/index.js";
import {IntField} from "./ui.jsx";
import {COIN_VALUES, formatCp, pay, receive, walletCp} from "@shared/engine/shop.js";

const METALS = {
	cp: {face: "#c8743a", rim: "#7a3f16", ink: "#4a2208"},
	sp: {face: "#c5ccd6", rim: "#6d7480", ink: "#39404b"},
	ep: {face: "#bcc77a", rim: "#67732f", ink: "#39420f"},
	gp: {face: "#f0bb22", rim: "#8a5a00", ink: "#5c3900"},
	pp: {face: "#b9dcf2", rim: "#3f6a8a", ink: "#1d4260"},
};
const MARKS = {
	cp: <circle cx="12" cy="12" r="3" />,
	sp: <path d="M14.6 8a4.6 4.6 0 1 0 0 8 3.8 3.8 0 0 1 0-8z" />,
	ep: <path d="M12 7l3.8 5-3.8 5-3.8-5z" />,
	gp: <path d="M12 6.8l1.5 3.2 3.5.4-2.6 2.4.7 3.5-3.1-1.8-3.1 1.8.7-3.5L7 10.4l3.5-.4z" />,
	pp: <path d="M7.6 16l-.8-7 3.1 2.8L12 7.4l2.1 4.4L17.2 9l-.8 7z" />,
};

/** The order of the coin fields, from the smallest to the largest. */
export const COIN_ORDER = ["cp", "sp", "ep", "gp", "pp"];

export function Coin ({type, size = 16}) {
	const metal = METALS[type];
	if (!metal) return null;
	return <svg className={`coin coin--${type}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
		<circle cx="12" cy="12" r="11" fill={metal.face} stroke={metal.rim} strokeWidth="1.6" />
		<circle cx="12" cy="12" r="8.2" fill="none" stroke={metal.rim} strokeWidth="0.9" opacity="0.55" />
		<path d="M4.6 10.2A7.8 7.8 0 0 1 10.2 4.6" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
		<g fill={metal.ink}>{MARKS[type]}</g>
	</svg>;
}

/** "Picture 12 gp" for each coin that has an amount, from the largest to the smallest. */
export function Coins ({amounts, zero = "gp"}) {
	const parts = [...COIN_ORDER].reverse().filter(coin => amounts?.[coin]);
	const shown = parts.length ? parts : [zero];
	return <span className="money">{shown.map((coin, i) => <span key={coin} className="money__part">
		{i ? " " : ""}
		<Coin type={coin} />
		{amounts?.[coin] || 0}{" "}
		{coin}
	</span>)}</span>;
}

/** An amount in copper pieces, shown in gold, silver and copper pieces. */
export const Money = ({cp}) => <Coins amounts={receive(null, cp)} />;

/** The name of a coin with its picture, for the label of a field. */
export function CoinName ({type}) {
	const t = useT();
	return <span className="coin-name" title={t(`coin.${type}`)}><Coin type={type} size={20} />{type.toUpperCase()}</span>;
}

/** Pay a sum in one kind of coin. The rules of the shop choose the coins and give the change. */
function PayForm ({currency, onPay}) {
	const t = useT();
	const [text, setText] = useState("");
	const [coin, setCoin] = useState("gp");
	const [note, setNote] = useState(null); // {ok, text} of the last payment
	const n = /^\d{1,7}$/.test(text.trim()) ? Number(text) : 0;
	return <form className="row coin-pay" onSubmit={e => {
		e.preventDefault();
		if (!n) return;
		const cp = n * COIN_VALUES[coin];
		const next = pay(currency, cp);
		if (!next) return setNote({ok: false, text: t("sheet.payShort", {sum: `${n} ${coin}`, owned: formatCp(walletCp(currency))})});
		onPay(next);
		setText("");
		setNote({ok: true, text: t("sheet.payDone", {sum: `${n} ${coin}`})});
	}}>
		<label className="row small">
			{t("sheet.payLabel")}{" "}
			<input type="text" inputMode="numeric" className="coin-pay__sum" maxLength={7} value={text} aria-label={t("sheet.paySum")} onChange={e => {
				setText(e.target.value);
				setNote(null);
			}} />
		</label>
		<select value={coin} aria-label={t("sheet.payCoin")} onChange={e => setCoin(e.target.value)}>
			{COIN_ORDER.map(c => <option key={c} value={c}>{c.toUpperCase()}</option>)}
		</select>
		<button className="btn btn-sm" disabled={!n}>{t("sheet.pay")}</button>
		{note ? <span className={`small ${note.ok ? "text-success" : "text-danger"}`} role={note.ok ? "status" : "alert"}>{note.text}</span> : null}
	</form>;
}

/** The coins of a character, with one field for each. */
export function MoneyPanel ({char, update, readOnly}) {
	const t = useT();
	const currency = char.currency || {};
	return <div className="panel" data-testid="money-panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.currency")}</h3><span className="grow" /><Coins amounts={currency} /></div>
		<div className="panel__body coin-fields">
			{COIN_ORDER.map(coin => <label key={coin} className="coin-field">
				<CoinName type={coin} />
				<IntField min={0} max={1e9} disabled={readOnly} value={currency[coin] || 0}
					onCommit={n => update({...char, currency: {...currency, [coin]: n}})} />
			</label>)}
			{readOnly ? null : <PayForm currency={currency} onPay={next => update({...char, currency: next})} />}
		</div>
	</div>;
}
