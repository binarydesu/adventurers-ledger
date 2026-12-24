import {useApp} from "./lib/app.jsx";
import {useRoute, navigate} from "./lib/router.js";
import {post} from "./lib/api.js";
import {HOSTED, IN_SITE, STATIC} from "./lib/edition.js";
import {useT} from "./i18n/index.js";
import {Toasts, Spinner, DieIcon, Icon} from "./components/ui.jsx";
import {ErrorBoundary} from "./components/ErrorBoundary.jsx";
import {DataFormatNotice} from "./components/DataFormatNotice.jsx";
import {DiceLog} from "./components/DiceLog.jsx";
import {EntityPopover} from "./components/EntityView.jsx";
import {LoginPage, SetupPage, ForcePasswordPage} from "./pages/Auth.jsx";
import {RosterPage} from "./pages/Roster.jsx";
import {NewCharacterPage} from "./pages/NewCharacter.jsx";
import {BuilderPage} from "./pages/Builder.jsx";
import {SheetPage} from "./pages/Sheet.jsx";
import {LevelUpPage} from "./pages/LevelUp.jsx";
import {PlanPage} from "./pages/Plan.jsx";
import {PrintPage} from "./pages/Print.jsx";
import {PartiesPage, PartyPage, PartySettingsPage} from "./pages/Party.jsx";
import {PartyNotesPage} from "./pages/PartyNotes.jsx";
import {InitiativePage} from "./pages/Initiative.jsx";
import {HomebrewPage} from "./pages/Homebrew.jsx";
import {ToolsPage} from "./pages/Tools.jsx";
import {AdminPage, DataSourceForm} from "./pages/Admin.jsx";
import {AccountPage} from "./pages/Account.jsx";
import {UsersPage} from "./pages/Users.jsx";
import {HostedPage} from "./pages/Hosted.jsx";

const NAV_ICONS = {roster: "sheet", parties: "users", tools: "search", homebrew: "star", users: "lock", admin: "build", data: "download"};

function Nav ({route}) {
	const t = useT();
	const {session, reloadSession, night, setNight, setDiceOpen, diceOpen, setIdx} = useApp();
	const link = (href, name, label) => <a href={`#${href}`} className={route.name === name ? "active" : ""} aria-current={route.name === name ? "page" : undefined}><Icon name={NAV_ICONS[name]} size={16} /> {label}</a>;
	return <nav className="page__nav app-nav no-print">
		{/* The hosted edition has nothing to show before the user selects a data source. */}
		{HOSTED && session?.data === "unconfigured" ? null : <>
			{link("/", "roster", t("nav.roster"))}
			{link("/parties", "parties", t("nav.parties"))}
			{IN_SITE ? null : link("/tools", "tools", t("nav.tools"))}
			{HOSTED ? link("/data", "data", t("nav.data")) : null}
		</>}
		{STATIC ? null : link("/homebrew", "homebrew", t("nav.homebrew"))}
		{session?.user?.role === "admin" ? <>{link("/users", "users", t("nav.users"))}{link("/admin", "admin", t("nav.admin"))}</> : null}
		<span className="spacer" />
		<button className="nav-btn" aria-expanded={diceOpen === "all"} onClick={() => setDiceOpen(diceOpen === "all" ? false : "all")}><DieIcon /> {t("nav.dice")}</button>
		{IN_SITE ? null : <button className="nav-btn" onClick={() => setNight(!night)}>{night ? t("nav.day") : t("nav.night")}</button>}
		{STATIC ? null : <><a href="#/account" className={route.name === "account" ? "active" : ""}>{session?.user?.username}</a>
		<button className="nav-btn" onClick={async () => {
			await post("/api/logout").catch(() => {});
			setIdx(null);
			await reloadSession();
			navigate("/");
		}}>{t("nav.logout")}</button></>}
	</nav>;
}

/** The pages that need the server. */
function ServerPage ({route}) {
	switch (route.name) {
		case "homebrew": return <HomebrewPage />;
		case "users": return <UsersPage />;
		case "admin": return <AdminPage />;
		case "account": return <AccountPage />;
		default: return <NotFound />;
	}
}

const NotFound = () => <p>Not found. <a href="#/">Back</a></p>;

function Page ({route}) {
	switch (route.name) {
		case "roster": return <RosterPage />;
		case "new": return <NewCharacterPage route={route} />;
		case "build": return <BuilderPage id={route.params.id} step={route.params.step || "class"} />;
		case "sheet": return <SheetPage id={route.params.id} />;
		case "levelup": return <LevelUpPage id={route.params.id} />;
		case "plan": return <PlanPage id={route.params.id} />;
		case "print": return <PrintPage id={route.params.id} />;
		case "parties": return <PartiesPage />;
		case "party": return <PartyPage key={route.params.id} id={route.params.id} />;
		case "partySettings": return <PartySettingsPage id={route.params.id} />;
		case "partyNotes": return <PartyNotesPage id={route.params.id} />;
		case "initiative": return <InitiativePage id={route.params.id} />;
		// A 5etools site has its own tools.
		case "tools": return IN_SITE ? <NotFound /> : <ToolsPage />;
		case "data": return HOSTED ? <HostedPage /> : <NotFound />;
		// The invite link of the editions without a server.
		case "join": return STATIC ? <PartiesPage key={route.params.invite} invite={route.params.invite} /> : <NotFound />;
		default: return STATIC ? <NotFound /> : <ServerPage route={route} />;
	}
}

function DataError ({message, onRetry}) {
	const t = useT();
	return <div className="alert alert-danger">{message} <button className="btn btn-sm" onClick={onRetry}>{t("common.retry")}</button>{HOSTED ? <> <a href="#/data">{t("source.change")}</a></> : null}</div>;
}

export function App () {
	const t = useT();
	const route = useRoute();
	const {session, idx, dataError, loadData, reloadSession} = useApp();

	let content;
	if (!session) content = <Spinner label={t("common.loading")} />;
	else if (HOSTED && session.data === "unconfigured") content = <HostedPage first />;
	// The file with all characters must also be there when the data source fails. The page stays the same one when the data
	// arrive: a file dialog can be open.
	else if (HOSTED && route.name === "data") content = <HostedPage />;
	else if (STATIC) content = idx ? <Page route={route} /> : dataError ? <DataError message={dataError} onRetry={loadData} /> : <Spinner label={t("data.loading")} />;
	else if (!session.user && session.unreachable) content = <div className="alert alert-warning" role="alert">{t("app.unreachable")} <button className="btn btn-sm" onClick={reloadSession}>{t("common.retry")}</button></div>;
	else if (!session.user && session.needsSetup) content = <SetupPage />;
	else if (!session.user) content = <LoginPage />;
	else if (session.user.mustChangePassword) content = <ForcePasswordPage />;
	else if (session.data === "unconfigured") content = session.user.role === "admin" ? <div className="login-box"><DataSourceForm /></div> : <div className="alert alert-warning">{t("data.unconfigured")}</div>;
	else if (!["admin", "users", "account"].includes(route.name) && !idx) content = dataError ? <DataError message={dataError} onRetry={session.data === "error" ? reloadSession : loadData} /> : <Spinner label={t("data.loading")} />;
	else content = <Page route={route} />;

	return <>
		{IN_SITE ? null : <header className="page__header no-print">
			<h1 className="page__title" onClick={() => navigate("/")}>{t("app.name")}</h1>
			<span className="page__subtitle">{t("app.tagline")}</span>
		</header>}
		{session?.user && !session.user.mustChangePassword ? <Nav route={route} /> : null}
		{/* A page that fails must not take the menu with it. Another page starts anew. */}
		<main>{session?.user ? <DataFormatNotice /> : null}<ErrorBoundary key={JSON.stringify(route)}>{content}</ErrorBoundary></main>
		<DiceLog />
		<EntityPopover />
		<Toasts />
	</>;
}
