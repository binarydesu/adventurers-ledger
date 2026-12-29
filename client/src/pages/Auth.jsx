import {useState} from "react";
import {post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";

// User names, codes and tokens are not prose: no spell checking, auto-correction or writing assistants.
const NAME_INPUT = {
	spellCheck: false, autoCapitalize: "none", autoCorrect: "off", "data-gramm": "false", "data-gramm_editor": "false", "data-enable-grammarly": "false",
};

function useSubmit () {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const run = async fn => {
		setBusy(true);
		setError(null);
		try {
			await fn();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	};
	return {busy, error, run};
}

export function LoginPage () {
	const t = useT();
	const {reloadSession, session} = useApp();
	const [mode, setMode] = useState("login");
	const [f, setF] = useState({username: "", password: "", code: ""});
	const {busy, error, run} = useSubmit();
	const canRegister = session?.registration && session.registration !== "closed";
	return <div className="login-box panel">
		<div className="panel__head"><h2 className="panel__title">{mode === "login" ? t("auth.signIn") : t("auth.register")}</h2></div>
		<form className="panel__body" onSubmit={e => {
			e.preventDefault();
			run(async () => {
				if (mode === "login") await post("/api/login", {username: f.username, password: f.password});
				else await post("/api/register", {username: f.username, password: f.password, code: f.code || undefined});
				await reloadSession();
			});
		}}>
			{error ? <div className="alert alert-danger">{error}</div> : null}
			<div className="field">
				<label htmlFor="u">{t("auth.username")}</label>
				<input id="u" type="text" autoComplete="username" {...NAME_INPUT}
					value={f.username} onChange={e => setF({...f, username: e.target.value})} required
					maxLength={32} />
			</div>
			<div className="field">
				<label htmlFor="p">{t("auth.password")}</label>
				<input id="p" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={f.password}
					onChange={e => setF({...f, password: e.target.value})} required maxLength={200} />
				{mode !== "login" ? <span className="hint">{t("auth.passwordHint")}</span> : null}
			</div>
			{mode === "register" && session.registration === "code" ? <div className="field">
				<label htmlFor="c">{t("auth.registerCode")}</label>
				<input id="c" type="text" {...NAME_INPUT} value={f.code} onChange={e => setF({...f, code: e.target.value})} required />
			</div> : null}
			<div className="row">
				<button className="btn btn-primary" disabled={busy}>{mode === "login" ? t("auth.signIn") : t("auth.register")}</button>
				{canRegister ? <button type="button" className="btn btn-link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
					{mode === "login" ? t("auth.register") : t("auth.signIn")}
				</button> : null}
			</div>
			{!canRegister ? <p className="small muted mt">{t("auth.noAccount")}</p> : null}
		</form>
	</div>;
}

export function SetupPage () {
	const t = useT();
	const {reloadSession, session} = useApp();
	const [f, setF] = useState({username: "", password: "", token: ""});
	const {busy, error, run} = useSubmit();
	return <div className="login-box panel">
		<div className="panel__head"><h2 className="panel__title">{t("auth.setupTitle")}</h2></div>
		<form className="panel__body" onSubmit={e => {
			e.preventDefault();
			run(async () => {
				await post("/api/setup", f);
				await reloadSession();
			});
		}}>
			<p>{t("auth.setupIntro")}</p>
			{error ? <div className="alert alert-danger">{error}</div> : null}
			{session?.setupNeedsToken ? <div className="field">
				<label htmlFor="tok">{t("auth.setupToken")}</label>
				<input id="tok" type="text" {...NAME_INPUT} value={f.token} onChange={e => setF({...f, token: e.target.value})} required />
				<span className="hint">{t("auth.setupTokenHint")}</span>
			</div> : null}
			<div className="field">
				<label htmlFor="su">{t("auth.username")}</label>
				<input id="su" type="text" autoComplete="username" {...NAME_INPUT}
					value={f.username} onChange={e => setF({...f, username: e.target.value})} required
					maxLength={32} />
			</div>
			<div className="field">
				<label htmlFor="sp">{t("auth.password")}</label>
				<input id="sp" type="password" autoComplete="new-password" value={f.password} onChange={e => setF({...f, password: e.target.value})} required
					minLength={10} maxLength={200} />
				<span className="hint">{t("auth.passwordHint")}</span>
			</div>
			<button className="btn btn-primary" disabled={busy}>{t("auth.register")}</button>
		</form>
	</div>;
}

export function ForcePasswordPage () {
	const t = useT();
	const {reloadSession} = useApp();
	const [f, setF] = useState({current: "", next: ""});
	const {busy, error, run} = useSubmit();
	return <div className="login-box panel">
		<div className="panel__head"><h2 className="panel__title">{t("auth.changePassword")}</h2></div>
		<form className="panel__body" onSubmit={e => {
			e.preventDefault();
			run(async () => {
				await post("/api/account/password", f);
				await reloadSession();
			});
		}}>
			<div className="alert alert-info">{t("auth.mustChange")}</div>
			{error ? <div className="alert alert-danger">{error}</div> : null}
			<div className="field">
				<label htmlFor="cur">{t("auth.passwordCurrent")}</label>
				<input id="cur" type="password" autoComplete="current-password" value={f.current}
					onChange={e => setF({...f, current: e.target.value})} required />
			</div>
			<div className="field">
				<label htmlFor="new">{t("auth.passwordNew")}</label>
				<input id="new" type="password" autoComplete="new-password" value={f.next} onChange={e => setF({...f, next: e.target.value})} required
					minLength={10} maxLength={200} />
				<span className="hint">{t("auth.passwordHint")}</span>
			</div>
			<button className="btn btn-primary" disabled={busy}>{t("common.save")}</button>
		</form>
	</div>;
}
