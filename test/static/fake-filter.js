// A small stand-in for the filters and the texts of a 5etools site: what "static/site-filter.js" and "static/site-text.js" use.
// A group has pills as buttons, and the site hides an entry with a newer print at the start. `testEntries` has the entries of
// the site: page -> [entry]. The unit tests and the browser tests use the same file.
(() => {
	const CRS = ["0", "1/8", "1/4", "1/2", ...Array.from({length: 30}, (_, i) => String(i + 1))];
	const same = (a, b) => a.toLowerCase() === b.toLowerCase();

	/** A group of values. `_deselFn` and `_selFn` say what is active at the start, as on the site. */
	class Filter {
		constructor ({header, items = [], selFn = null, deselFn = null}) {
			Object.assign(this, {header, items: [], _selFn: selFn, _deselFn: deselFn, state: {}});
			for (const item of items) this.addItem(item);
		}

		addItem (item) {
			for (const one of [item].flat()) {
				if (one == null || this.items.includes(one)) continue;
				this.items.push(one);
				this.state[one] = this.startOf(one);
			}
		}

		startOf (item) {
			return this._deselFn?.(item) ? 2 : this._selFn?.(item) ? 1 : 0;
		}

		getChildFilters () {
			return [];
		}

		reset () {
			for (const item of this.items) this.state[item] = this.startOf(item);
		}

		setFromValues (values) {
			if (!values[this.header]) return;
			for (const item of this.items) this.state[item] = values[this.header][item] || 0;
		}

		getValues () {
			return {[this.header]: {...this.state, _isActive: Object.values(this.state).some(Boolean)}};
		}

		toDisplay (values, entry) {
			const has = [entry].flat();
			const sides = Object.entries(values[this.header]).filter(([key]) => key !== "_isActive");
			const wanted = sides.filter(([, side]) => side === 1).map(([item]) => item);
			if (sides.some(([item, side]) => side === 2 && has.some(x => String(x) === item))) return false;
			return !wanted.length || wanted.some(item => has.some(x => String(x) === item));
		}
	}

	/** The challenge rating: the state has the places in `Parser.CRS`. */
	class RangeFilter extends Filter {
		constructor (header) {
			super({header});
			this.reset();
		}

		addItem () {}

		reset () {
			this.range = {curMin: 0, curMax: CRS.length - 1};
		}

		setFromValues () {}

		getSaveableState () {
			return {[this.header]: {state: {...this.range}}};
		}

		setStateFromLoaded (saved) {
			this.range = {...saved[this.header].state};
		}

		getValues () {
			const {curMin, curMax} = this.range;
			return {[this.header]: {
				isMinVal: curMin === 0, isMaxVal: curMax === CRS.length - 1, min: curMin, max: curMax, _isActive: curMin > 0 || curMax < CRS.length - 1,
			}};
		}

		toDisplay (values, entry) {
			return CRS.indexOf(entry) >= values[this.header].min && CRS.indexOf(entry) <= values[this.header].max;
		}
	}

	class FilterBox {
		constructor ({filters, wrpMiniPills, namespace}) {
			Object.assign(this, {filters, wrpMiniPills, namespace, listeners: []});
		}

		on (name, fn) {
			this.listeners.push(fn);
		}

		fireChangeEvent () {
			this.render(); // the pills of the site follow each change
			for (const fn of this.listeners) fn();
		}

		reset () {
			for (const filter of this.filters) filter.reset();
			this.fireChangeEvent();
		}

		setFromValues (values) {
			for (const filter of this.filters) filter.setFromValues(values);
			this.fireChangeEvent();
		}

		getValues () {
			return Object.assign({_filtersActive: Object.fromEntries(this.filters.map(f => [f.header, f.getValues()[f.header]._isActive]))}, ...this.filters.map(f => f.getValues()));
		}

		/** As on the site, a value belongs to a group by its place. */
		toDisplay (values, ...entry) {
			if (entry.length !== this.filters.length) throw new Error("The numbers of groups and values are not the same");
			return this.filters.every((filter, i) => !values._filtersActive[filter.header] || filter.toDisplay(values, entry[i]));
		}

		render () {
			this.wrpMiniPills.textContent = this.filters.flatMap(f => f.items.filter(item => f.state[item]).map(item => `${f.state[item] === 2 ? "not " : ""}${item}`)).join(", ");
		}

		/** The window: a click on a pill goes from "off" to "with" to "without". */
		async show () {
			this.window = Object.assign(document.createElement("div"), {id: "site-filter"});
			Object.assign(this.window.style, {position: "fixed", inset: "20px", zIndex: 1000, overflow: "auto", background: "#fff"});
			for (const filter of this.filters) {
				const group = document.createElement("section");
				group.ariaLabel = filter.header;
				for (const item of filter.items) {
					const pill = document.createElement("button");
					pill.innerHTML = item; // the site does this too
					pill.onclick = () => {
						filter.state[item] = (filter.state[item] + 1) % 3;
					};
					group.append(pill);
				}
				this.window.append(group);
			}
			const save = Object.assign(document.createElement("button"), {textContent: "Save", onclick: () => this.close()});
			this.window.append(save);
			document.body.append(this.window);
			save.focus();
			globalThis.testWindow = this;
		}

		close () {
			this.window.remove();
			globalThis.testWindow = null;
			this.fireChangeEvent();
		}

		teardown () {
			this.window?.remove();
			this.isGone = true;
		}
	}

	class PageFilterBase {
		constructor () {
			this._sourceFilter = new Filter({header: "Source"});
			this._miscFilter = new Filter({header: "Miscellaneous", items: ["Reprinted"], deselFn: item => item === "Reprinted"});
		}

		static mutateForFilters (entry) {
			entry._fMisc = [entry.reprintedAs && "Reprinted", entry.familiar && "Familiar", entry.type?.swarmSize && "Swarm"].filter(Boolean);
		}

		addToFilters (entry) {
			this.parts().forEach(([filter, valueOf]) => filter.addItem(valueOf(entry)));
		}

		async _pPopulateBoxOptions (opts) {
			opts.filters = this.parts().map(([filter]) => filter);
		}

		async pInitFilterBox (opts) {
			await this._pPopulateBoxOptions(opts);
			globalThis.testBox = this._filterBox = new FilterBox(opts);
			return this._filterBox;
		}

		trimState () {}

		toDisplay (values, entry) {
			return this._filterBox.toDisplay(values, ...this.parts().map(([, valueOf]) => valueOf(entry)));
		}

		parts () {
			return [[this._sourceFilter, e => e.source], ...this.own(), [this._miscFilter, e => e._fMisc]];
		}
	}

	class PageFilterSpells extends PageFilterBase {
		level = new Filter({header: "Level"});
		school = new Filter({header: "School"});

		static mutateForFilters (entry) {
			super.mutateForFilters(entry);
			entry._fV = entry.components.v; // an entry without components breaks it, as on the site
		}

		own () {
			return [[this.level, e => e.level], [this.school, e => e.school]];
		}
	}

	class PageFilterItems extends PageFilterBase {
		rarity = new Filter({header: "Rarity"});

		own () {
			return [[this.rarity, e => e.rarity]];
		}
	}

	class PageFilterBestiary extends PageFilterBase {
		type = new Filter({header: "Type"});
		cr = new RangeFilter("Challenge Rating");
		speed = new Filter({header: "Speed Type", items: ["walk", "fly", "swim"]});

		own () {
			return [[this.type, e => e.type.type || e.type], [this.cr, e => e.cr], [this.speed, e => Object.keys(e.speed)]];
		}
	}

	const entriesOf = page => globalThis.testEntries?.[page] || [];
	Object.assign(globalThis, {
		Filter, FilterBox, PageFilterBase, PageFilterSpells, PageFilterItems, PageFilterBestiary, FILTER_BOX_EVNT_VALCHANGE: "valchange",
		veE: ({ele}) => ele,
		Parser: {CRS, numberToCr: n => ({0.125: "1/8", 0.25: "1/4", 0.5: "1/2"})[n] || String(n)},
		UiUtil: {isAnyModalOpen: () => Boolean(globalThis.testWindow)},
		UrlUtil: {URL_TO_HASH_BUILDER: Object.fromEntries(["spells.html", "items.html"].map(page => [page, ({name, source}) => encodeURIComponent(`${name}_${source}`.toLowerCase())]))},
	});
	globalThis.DataLoader = class {
		static pCacheAndGetAllSite = async page => entriesOf(page);
		static pCacheAndGet = async (page, source, hash) => entriesOf(page).find(e => same(`${e.name}_${e.source}`, decodeURIComponent(hash)) && same(e.source, source)) || null;
	};
	globalThis.Renderer ||= {};
	globalThis.Renderer.hover = {...globalThis.Renderer.hover, getHoverContent_stats: (page, {name, siteText}) => {
		const text = document.createElement("div");
		text.innerHTML = siteText;
		text.dataset.page = page;
		text.dataset.name = name;
		return text;
	}};
})();
