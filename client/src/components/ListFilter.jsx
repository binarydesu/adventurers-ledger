// The filter of a list (FilterList.jsx): its state, its button, the summary of what is active, and the filter of the rules
// version. Each edition has its own `useListFilter` with this interface, see client/src/edition.
import {useDeferredValue, useMemo} from "react";
import {useT} from "../i18n/index.js";
import {FilterButton, FilterPills, RangeFilter, useFilters} from "./Filters.jsx";
import {rowMatches} from "../lib/filter-logic.js";
import {rulesDefault, rulesFilter, withoutRules} from "../lib/version-filter.js";

/** The filter groups with the one of the rules version, the state at the start, and the one of the preset. */
function useRulesGroups (rows, filters, preset, ruleset) {
	const t = useT();
	const ruleGroup = useMemo(() => rulesFilter(rows, t, ruleset), [rows, t, ruleset]);
	const groups = useMemo(() => [...ruleGroup, ...filters], [ruleGroup, filters]);
	const startState = useMemo(() => rulesDefault(ruleset), [ruleset]);
	const presetState = useMemo(() => (preset ? {...preset.state, ...startState} : null), [preset, startState]);
	return {groups, presetState, startState};
}

/** The number of filters that the user picked. The rules that the list starts with are no choice of the user. */
function userFilters (f, groups, ruleset) {
	const picked = Object.keys(f.state.rules || {});
	const atStart = groups.some(g => g.id === "rules") && picked.length === 1 && f.state.rules[ruleset] === "in";
	return f.count - (atStart ? 1 : 0);
}

/** The ranges that stand above the list. */
function InlineRanges ({ranges, f}) {
	return ranges.map(x => <div key={x.id} className="flist__range">
		<b className="small">{x.label}</b>
		<RangeFilter filter={x} state={f.state} setState={f.setState} />
	</div>);
}

/**
 * The filter of the Ledger itself. It takes what `FilterList` gets: {rows, filters, preset, ruleset}. The answer is the
 * interface of every list filter:
 * view:       a new object whenever the filter lets other rows through
 * passes:     whether the filter lets a row through, all but the rules version
 * rules:      the picked rules versions, for matchesRules
 * picked:     the number of filters that the user picked, or 0
 * atPreset, atAll: whether the preset or no filter is active
 * toStart, toPreset, toAll, toAllRules: change the filter
 * hasGroups:  whether there is something to filter
 * button(shown), summary, ranges: what the list shows of it. `shown` is the number of rows in the list
 */
export function useOwnFilter ({rows, filters, preset, ruleset}) {
	const {groups, presetState, startState} = useRulesGroups(rows, filters, preset, ruleset);
	const f = useFilters(groups, presetState || startState);
	// The list follows after the dialog has answered.
	const state = useDeferredValue(f.state);
	const {modes, combine} = f;
	const ranges = useMemo(() => groups.filter(x => x.inline), [groups]);
	const view = useMemo(() => {
		const others = withoutRules(state);
		const inRanges = Object.fromEntries(ranges.map(({id}) => [id, state[id] || {}]));
		return {passes: row => rowMatches(row, others, modes, combine), passesRanges: row => rowMatches(row, inRanges, modes, "and")};
	}, [state, modes, combine, ranges]);
	return {
		view, passes: view.passes, rules: state.rules, picked: userFilters(f, groups, ruleset), atPreset: f.atPreset, atAll: !f.count,
		toStart: () => f.reset(startState), toPreset: () => f.reset(presetState), toAll: () => f.reset(), toAllRules: () => f.setState(withoutRules),
		hasGroups: groups.length > 0,
		button: (shown, more) => <FilterButton f={f} shown={shown} {...more} />,
		summary: <FilterPills f={f} />,
		ranges: <InlineRanges ranges={ranges} f={f} />,
		// For a filter that takes over from this one (edition/site.jsx).
		groups, state: f.state, presetState, startState, count: f.count, passesRanges: view.passesRanges,
	};
}
