// The user name and the password for an address with Basic Auth.
import {useId} from "react";
import {useT} from "../../i18n/index.js";

export const NO_LOGIN = {user: "", pass: ""};

export function LoginFields ({value, onChange, required = false}) {
	const t = useT();
	const id = useId(); // a page can have two of these forms
	return <div className="row">{["user", "pass"].map(key => <div key={key} className="field grow">
		<label htmlFor={`${id}-${key}`}>{t(`source.${key}${required ? "" : ".optional"}`)}</label>
		<input id={`${id}-${key}`} type={key === "pass" ? "password" : "text"} autoComplete={key === "pass" ? "new-password" : "off"}
			autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} value={value[key]}
			onChange={e => onChange({...value, [key]: e.target.value})} />
	</div>)}</div>;
}
