// The user accounts, for admins: who may sign up, and the accounts themselves.
import {useCallback, useEffect, useState} from "react";
import {get, post, put, patch} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {PageWait} from "../components/ui.jsx";

export function UsersPage () {
	const t = useT();
	const {session, toast} = useApp();
	const [users, setUsers] = useState(null);
	const [newUser, setNewUser] = useState("");
	// Temporary passwords by username. Each shows only in the row of its user, until the admin hides it.
	const [temp, setTemp] = useState({});
	const [reg, setReg] = useState({registration: "closed", registrationCode: "", homebrewUploads: "admins"});
	const ask = useCallback(async () => {
		const [status, list] = await Promise.all([get("/api/admin/status"), get("/api/admin/users")]);
		setUsers(list.users);
		setReg(r => ({...r, registration: status.registration, homebrewUploads: status.homebrewUploads}));
	}, []);
	const {load, error} = usePageLoad(ask);
	const admin = session?.user?.role === "admin";
	useEffect(() => {
		if (admin) load();
	}, [admin, load]);
	if (!admin) return <p>{t("users.adminOnly")}</p>;
	if (!users) return <PageWait error={error} retry={load} />;
	const act = async (fn, message) => {
		try {
			const res = await fn();
			if (message) toast(message, "success");
			await load();
			return res;
		} catch (e) {
			toast(e.message, "error");
		}
	};
	/** A choice saves itself. When the server refuses it, the page loads the stored values. */
	const saveSettings = async part => {
		setReg(r => ({...r, ...part}));
		if (!await act(() => put("/api/admin/settings", part), t("common.saved"))) load();
	};
	// "With a code" counts only with the code, so it waits for the button beside it.
	const chooseRegistration = registration => (registration === "code" ? setReg({...reg, registration}) : saveSettings({registration}));
	const hide = name => setTemp(current => {
		const next = {...current};
		delete next[name];
		return next;
	});
	return <div>
		<h2 className="section-title">{t("admin.users")}</h2>
		<div className="panel">
			<div className="panel__head"><h3 className="panel__title">{t("admin.registration")}</h3></div>
			<form className="panel__body row" onSubmit={e => {
				e.preventDefault();
				saveSettings({registration: "code", registrationCode: reg.registrationCode});
			}}>
				<label className="row small">{t("admin.registration")}
					<select value={reg.registration} onChange={e => chooseRegistration(e.target.value)}>
						{["closed", "code", "open"].map(r => <option key={r} value={r}>{t(`admin.registration.${r}`)}</option>)}
					</select>
				</label>
				{reg.registration === "code" ? <>
					<input type="text" placeholder={t("admin.registrationCode")} aria-label={t("admin.registrationCode")} value={reg.registrationCode}
						onChange={e => setReg({...reg, registrationCode: e.target.value})} minLength={8} required />
					<button className="btn btn-primary btn-sm">{t("admin.saveCode")}</button>
				</> : null}
				<label className="row small">{t("admin.homebrewUploads")}
					<select value={reg.homebrewUploads} onChange={e => saveSettings({homebrewUploads: e.target.value})}>
						{["admins", "users"].map(r => <option key={r} value={r}>{t(`admin.homebrewUploads.${r}`)}</option>)}
					</select>
				</label>
			</form>
		</div>
		<div className="panel">
			<div className="panel__head"><h3 className="panel__title">{t("users.accounts", {n: users.length})}</h3></div>
			<div className="panel__body">
				<form className="row mb" onSubmit={async e => {
					e.preventDefault();
					const res = await act(() => post("/api/admin/users", {username: newUser}));
					if (res?.tempPassword) {
						setTemp(current => ({...current, [res.user.username]: res.tempPassword}));
						setNewUser("");
					}
				}}>
					<input type="text" placeholder={t("auth.username")} value={newUser} onChange={e => setNewUser(e.target.value)} required maxLength={32} />
					<button className="btn btn-sm btn-primary">{t("admin.addUser")}</button>
				</form>
				<table className="table"><tbody>{users.map(u => <tr key={u.id}>
					<td>{u.username}{u.disabled ? ` (${t("users.disabled")})` : ""}
						{temp[u.username] ? <div className="row small temp-password" role="status" data-testid="temp-password">
							<span>{t("admin.tempPasswordRow")} <code>{temp[u.username]}</code></span>
							<button type="button" className="btn btn-xs" onClick={() => hide(u.username)}>{t("admin.hideTempPassword")}</button>
						</div> : null}
					</td>
					<td className="muted">{u.role}</td>
					<td className="right">
						{u.id !== session.user.id ? <>
							<button className="btn btn-xs"
								onClick={() => act(() => patch(`/api/admin/users/${u.id}`, {role: u.role === "admin" ? "user" : "admin"}))}>
								{u.role === "admin" ? t("admin.makeUser") : t("admin.makeAdmin")}
							</button>{" "}
							<button className="btn btn-xs" onClick={() => act(() => patch(`/api/admin/users/${u.id}`, {disabled: !u.disabled}))}>
								{u.disabled ? t("admin.enable") : t("admin.disable")}
							</button>{" "}
							<button className="btn btn-xs" onClick={async () => {
								const res = await act(() => patch(`/api/admin/users/${u.id}`, {resetPassword: true}));
								if (res?.tempPassword) setTemp(current => ({...current, [u.username]: res.tempPassword}));
							}}>{t("admin.resetPassword")}</button>
						</> : null}
					</td>
				</tr>)}</tbody></table>
			</div>
		</div>
	</div>;
}
