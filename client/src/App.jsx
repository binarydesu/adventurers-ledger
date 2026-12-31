import {useRef} from "react";
import {useApp} from "./lib/app.jsx";
import {useOwnMessages} from "./lib/own-messages.js";
import {PARTY_VIEWS, inviteOf, useRoute, navigate} from "./lib/router.js";
import {post} from "./lib/api.js";
import {DEMO, HOSTED, IN_SITE, STATIC, TEST_PAGE} from "./lib/edition.js";
import {useT} from "./i18n/index.js";
import {Toasts, Spinner, DieIcon, Icon} from "./components/ui.jsx";
import {ErrorBoundary} from "./components/ErrorBoundary.jsx";
import {DataFormatNotice, NewDataNotice} from "./components/DataFormatNotice.jsx";
import {DemoLine} from "./components/DemoLine.jsx";
import {AppFoot} from "./components/AppFoot.jsx";
import {DiceLog} from "./components/DiceLog.jsx";
import {EntityPopover} from "./components/EntityView.jsx";
import {LoginPage, SetupPage, ForcePasswordPage} from "./pages/Auth.jsx";
import {RosterPage} from "./pages/Roster.jsx";
import {MoreMenu} from "./components/sheet/SheetTop.jsx";
import {usePhone} from "./lib/narrow.js";
import {SheetPage} from "./pages/Sheet.jsx";
import {lazyComponent, part} from "./lib/parts.jsx";

// The roster and the sheet come with the app. The browser loads the other pages in these groups.
const making = part(() => import("./pages/making.js"));
const NewCharacterPage = lazyComponent(making, "NewCharacterPage");
const BuilderPage = lazyComponent(making, "BuilderPage");
const LevelUpPage = lazyComponent(making, "LevelUpPage");
const PlanPage = lazyComponent(making, "PlanPage");
const PrintPage = lazyComponent(part(() => import("./pages/Print.jsx")), "PrintPage");
const party = part(() => import("./pages/Party.jsx"));
const PartiesPage = lazyComponent(party, "PartiesPage");
const PartyPage = lazyComponent(party, "PartyPage");
const ToolsPage = IN_SITE ? null : lazyComponent(part(() => import("./pages/Tools.jsx")), "ToolsPage");
const server = STATIC ? null : part(() => import("./pages/server-pages.js"));
const HomebrewPage = STATIC ? null : lazyComponent(server, "HomebrewPage");
const AdminPage = STATIC ? null : lazyComponent(server, "AdminPage");
const DataSourceForm = STATIC ? null : lazyComponent(server, "DataSourceForm");
const AccountPage = STATIC ? null : lazyComponent(server, "AccountPage");
const UsersPage = STATIC ? null : lazyComponent(server, "UsersPage");
const GameDataPage = HOSTED ? lazyComponent(part(() => import("./pages/GameData.jsx")), "GameDataPage") : null;

const NAV_ICONS = {roster: "sheet", parties: "users", tools: "search", homebrew: "star", data: "star", users: "lock", admin: "build"};

function Nav ({route}) {
	const t = useT();
	const {session, reloadSession, night, setNight, setDiceOpen, diceOpen, setIdx, allSecret} = useApp();
	const phone = usePhone();
	const inside = Object.hasOwn(PARTY_VIEWS, route.name) ? "parties" : null; // a party is a part of "Parties"
	const link = (href, name, label) => {
		let current;
		if (route.name === name) current = "page";
		else if (inside === name) current = "true";
		return <a href={`#${href}`} className={[route.name, inside].includes(name) ? "active" : ""} aria-current={current}>
			<Icon name={NAV_ICONS[name]} size={16} /> {label}
		</a>;
	};
	const admin = session?.user?.role === "admin" ? <>{link("/users", "users", t("nav.users"))}{link("/admin", "admin", t("nav.admin"))}</> : null;
	const nightLabel = night ? t("nav.day") : t("nav.night");
	const tools = IN_SITE ? null : link("/tools", "tools", t("nav.tools"));
	const data = HOSTED && !DEMO ? link("/data", "data", t("nav.data")) : null;
	// A phone has no room for all entries, so the rare ones stand in a menu there. The demo has only one of them.
	const inMenu = phone && !IN_SITE && !DEMO;
	const onlyIcon = phone && DEMO;
	const rest = <>
		{IN_SITE ? null : <button className="nav-btn" aria-label={nightLabel} title={onlyIcon ? nightLabel : undefined} onClick={() => setNight(!night)}>
			{onlyIcon ? <Icon name={night ? "sun" : "moon"} size={18} /> : nightLabel}
		</button>}
		{STATIC ? null : <><a href="#/account" className={route.name === "account" ? "active" : ""}>{session?.user?.username}</a>
		<button className="nav-btn" onClick={async () => {
			await post("/api/logout").catch(() => {});
			setIdx(null);
			await reloadSession();
			navigate("/");
		}}>{t("nav.logout")}</button></>}
	</>;
	return <nav className="page__nav app-nav no-print">
		{link("/", "roster", t("nav.roster"))}
		{link("/parties", "parties", t("nav.parties"))}
		{inMenu ? null : tools}
		{STATIC ? null : link("/homebrew", "homebrew", t("nav.homebrew"))}
		{inMenu ? null : <>{data}{admin}</>}
		<span className="spacer" />
		<button className="nav-btn" aria-expanded={diceOpen === "all"} onClick={() => setDiceOpen(diceOpen === "all" ? false : "all")}>
			<DieIcon /> {t("nav.dice")}
			{allSecret ? <span role="img" aria-label={t("dice.secretOn")} title={t("dice.secretOn")}><Icon name="eyeoff" size={15} /></span> : null}
		</button>
		{inMenu ? <MoreMenu name={t("nav.more")}>{tools}{data}{admin}{rest}</MoreMenu> : rest}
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

function NotFound () {
	const t = useT();
	return <p>{t("app.notFound")} <a href="#/">{t("common.back")}</a></p>;
}

/** What makes another page. The parts of a party and the steps of the builder are one page, which keeps what it loaded. */
function pageKey (route) {
	if (Object.hasOwn(PARTY_VIEWS, route.name)) return `party/${route.params.id}`;
	return route.name === "build" ? `build/${route.params.id}` : JSON.stringify(route);
}

function Page ({route}) {
	if (Object.hasOwn(PARTY_VIEWS, route.name)) return <PartyPage key={route.params.id} id={route.params.id} view={PARTY_VIEWS[route.name]} />;
	switch (route.name) {
		case "roster": return <RosterPage />;
		case "new": return <NewCharacterPage route={route} />;
		case "build": return <BuilderPage id={route.params.id} step={route.params.step || "class"} />;
		case "sheet": return <SheetPage id={route.params.id} />;
		case "levelup": return <LevelUpPage id={route.params.id} />;
		case "plan": return <PlanPage id={route.params.id} />;
		case "print": return <PrintPage id={route.params.id} />;
		case "parties": return <PartiesPage />;
		// A 5etools site has these tools itself.
		case "tools": return IN_SITE ? <NotFound /> : <ToolsPage />;
		// The invite link of a table.
		case "join": return STATIC ? <PartiesPage key={inviteOf(route)} invite={inviteOf(route)} /> : <NotFound />;
		default: return STATIC ? <NotFound /> : <ServerPage route={route} />;
	}
}

function DataError ({message, onRetry}) {
	const t = useT();
	return <div className="alert alert-danger">
		{message} <button className="btn btn-sm" onClick={onRetry}>{t("common.retry")}</button>
		{HOSTED && !DEMO ? <> <a className="btn btn-sm" href="#/data">{t("source.other")}</a></> : null}
	</div>;
}

/** The way past the menu for the keyboard. The sheet has much above its tabs, so there it leads to the open tab. */
const toContent = main => (main.querySelector("[role=tab][aria-selected=true]") || main).focus();

export function App () {
	const t = useT();
	const route = useRoute();
	const {session, idx, dataError, loadData, reloadSession} = useApp();
	const main = useRef(null);
	useOwnMessages(t);

	let content;
	if (!session) content = <Spinner label={t("common.loading")} />;
	// This page needs no data: the user can change a source that is gone, and still save the characters.
	else if (HOSTED && !DEMO && (session.data === "unconfigured" || route.name === "data")) content = <GameDataPage />;
	else if (STATIC) {
		const waiting = dataError ? <DataError message={dataError} onRetry={loadData} /> : <Spinner label={t("data.loading")} />;
		content = idx ? <Page route={route} /> : waiting;
	}
	else if (!session.user && session.unreachable) {
		content = <div className="alert alert-warning" role="alert">
			{t("app.unreachable")} <button className="btn btn-sm" onClick={reloadSession}>{t("common.retry")}</button>
		</div>;
	}
	else if (!session.user && session.needsSetup) content = <SetupPage />;
	else if (!session.user) content = <LoginPage />;
	else if (session.user.mustChangePassword) content = <ForcePasswordPage />;
	else if (session.data === "unconfigured") {
		content = session.user.role === "admin"
			? <div className="login-box"><DataSourceForm /></div>
			: <div className="alert alert-warning">{t("data.unconfigured")}</div>;
	}
	else if (!["admin", "users", "account"].includes(route.name) && !idx) {
		const retry = session.data === "error" ? reloadSession : loadData;
		content = dataError ? <DataError message={dataError} onRetry={retry} /> : <Spinner label={t("data.loading")} />;
	}
	else content = <Page route={route} />;

	return <>
		<button type="button" className="skip-link no-print" onClick={() => toContent(main.current)}>{t("app.skip")}</button>
		{IN_SITE ? null : <header className="page__header no-print">
			<h1 className="page__title"><a href="#/">{t("app.name")}</a></h1>
			{TEST_PAGE
				? <span className="page__test">{t("app.testPage", {state: TEST_PAGE})}</span>
				: <span className="page__subtitle">{t("app.tagline")}</span>}
		</header>}
		{DEMO ? <DemoLine /> : null}
		{session?.user && !session.user.mustChangePassword && !(HOSTED && session.data === "unconfigured") ? <Nav route={route} /> : null}
		{/* A page that fails must not take the menu with it. Another page starts anew. */}
		<main ref={main} tabIndex={-1}>
			{session?.user ? <><DataFormatNotice /><NewDataNotice /></> : null}
			<ErrorBoundary key={pageKey(route)} where={JSON.stringify(route)}>{content}</ErrorBoundary>
			{session?.user ? <AppFoot /> : null}
		</main>
		<DiceLog />
		<EntityPopover />
		<Toasts />
	</>;
}
