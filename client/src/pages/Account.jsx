import {useState} from "react";
import {post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT, useLang, LANGUAGES} from "../i18n/index.js";

export function AccountPage () {
	const t = useT();
	const {session, toast} = useApp();
	const [f, setF] = useState({current: "", next: ""});
	const [lang, setLang] = useLang();
	return <div style={{maxWidth: 480}}>
		<h2 className="section-title">{t("nav.account")}: {session.user.username}</h2>
		{Object.keys(LANGUAGES).length > 1 ? <div className="panel panel__body">
			<div className="field"><label htmlFor="ac-lang">{t("account.language")}</label>
				<select id="ac-lang" value={lang} onChange={e => setLang(e.target.value)}>
					{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
				</select>
			</div>
		</div> : null}
		<form className="panel panel__body" onSubmit={async e => {
			e.preventDefault();
			try {
				await post("/api/account/password", f);
				toast(t("auth.passwordChanged"), "success");
				setF({current: "", next: ""});
			} catch (err) {
				toast(err.message, "error");
			}
		}}>
			<h3>{t("auth.changePassword")}</h3>
			<div className="field">
				<label htmlFor="ac-cur">{t("auth.passwordCurrent")}</label>
				<input id="ac-cur" type="password" autoComplete="current-password" value={f.current}
					onChange={e => setF({...f, current: e.target.value})} required />
			</div>
			<div className="field">
				<label htmlFor="ac-new">{t("auth.passwordNew")}</label>
				<input id="ac-new" type="password" autoComplete="new-password" value={f.next} onChange={e => setF({...f, next: e.target.value})} required
					minLength={10} maxLength={200} />
				<span className="hint">{t("auth.passwordHint")}</span>
			</div>
			<button className="btn btn-primary">{t("common.save")}</button>
		</form>
	</div>;
}
