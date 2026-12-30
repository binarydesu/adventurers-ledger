// A new browser loaded a file with the address of the rules data. The file can be from anybody, so the user decides.
import {useState} from "react";
import {chooseAddress} from "../../backend/static/hosted-source.js";
import {useT} from "../../i18n/index.js";
import {errorText} from "../../lib/source-error.js";
import {LoginFields, NO_LOGIN} from "./LoginFields.jsx";

/** `address` is {url, images, login}. `onDone()` runs after the browser read the first file from there. */
export function AddressOfFile ({address, onDone}) {
	const t = useT();
	const [login, setLogin] = useState(NO_LOGIN);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const lacksLogin = address.login && !login.user && !login.pass;
	const take = async e => {
		e.preventDefault();
		setBusy(true);
		setError(null);
		try {
			await chooseAddress(address.url, address.images, {login});
			onDone();
		} catch (problem) {
			setError(errorText(t, problem));
			setBusy(false);
		}
	};
	return <form className="alert alert-info" data-testid="address-of-file" onSubmit={take}>
		<p>{t("source.file.address")}</p>
		<p><b className="wrap-any">{address.url}</b></p>
		{address.login ? <><p>{t("source.file.login")}</p><LoginFields value={login} onChange={setLogin} required /></> : null}
		{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
		<button className="btn btn-primary" disabled={busy || lacksLogin}>{t("source.file.use")}</button>
	</form>;
}
