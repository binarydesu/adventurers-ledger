import {Component} from "react";

/** Shows an error instead of a blank page when rendering fails. */
export class ErrorBoundary extends Component {
	constructor (props) {
		super(props);
		this.state = {error: null};
	}

	static getDerivedStateFromError (error) {
		return {error};
	}

	componentDidCatch (error, info) {
		console.error("[ledger] render error", error, info?.componentStack);
	}

	render () {
		if (!this.state.error) return this.props.children;
		return <div className="login-box panel"><div className="panel__body">
			<div className="alert alert-danger">Something went wrong: {String(this.state.error?.message || this.state.error)}</div>
			<button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
		</div></div>;
	}
}
