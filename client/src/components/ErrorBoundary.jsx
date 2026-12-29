import {Component} from "react";
import {t} from "../i18n/index.js";

/** Shows an error instead of a blank page when rendering fails. Another `where`, the address of the page, tries again. */
export class ErrorBoundary extends Component {
	constructor (props) {
		super(props);
		this.state = {error: null};
	}

	static getDerivedStateFromError (error) {
		return {error};
	}

	componentDidUpdate (before) {
		if (this.state.error && before.where !== this.props.where) this.setState({error: null});
	}

	componentDidCatch (error, info) {
		console.error("[ledger] render error", error, info?.componentStack);
	}

	render () {
		if (!this.state.error) return this.props.children;
		return <div className="login-box panel"><div className="panel__body">
			<div className="alert alert-danger">{t("common.error", {message: String(this.state.error?.message || this.state.error)})}</div>
			<button className="btn btn-primary" onClick={() => window.location.reload()}>{t("common.reload")}</button>
		</div></div>;
	}
}
