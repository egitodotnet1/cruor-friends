"use strict";
// predict.js - PREDICT mode (0.2.0): while no typed rotation is being followed and the player fights by hand, the best READY ability on
// the bar in use gets the GOLD frame and the almost-as-good one the PURPLE frame. It never presses anything: it reads the bar's pixels
// (the reader's looks) and draws on top of the game.
// The choosing part (PRIORITY, ULTS, pick) is a line-for-line port of CRUOR's own predictor (its pure pick(), 12-04 v3), checked
// against the Python answers by dev/test_predict.js. Its live inputs here come from pixels only:
//   - ready = the slot's icon is lit (at least LIT of its own brightest look) and shows no new countdown number;
//   - adrenaline = read from the bar by adren.js (0.2.1); when the bar is not found, the old estimate: the game greys an ability the
//     bar cannot pay, so a lit spender proves the bar holds its cost (the largest cost a lit slot proves; a lit ultimate = a full bar);
//   - style = the combat style with the most lit abilities on the marked bars.
(function () {
	const CR = (window.CR = window.CR || {});
	const FULL = 94, BASIC_GAIN = 9.0, LIGHT_BUFFER = 2, GCD = 1.8;
	const BBF_FIRST = "stacks_at_least:pe:3&effect_off:balance_by_force";
	const WSPEC_OK = "effect_off:balance_by_force";
	// [name, adrenaline needed, condition]. Conditions: not_ready:<name> | effect_off:<effect> | stacks_at_least:<what>:<n> |
	// partner:<name>:<adr> (kept only RIGHT before <name>); several joined by '&' must all hold; an unknown one never lets a press through.
	const PRIORITY = {
		magic: [
			["Greater Sunshine", FULL], ["Tsunami", 100, "not_ready:Greater Sunshine"], ["Weapon special", 50, WSPEC_OK],
			["Greater Concentrated Blast", 0], ["Asphyxiate", 25], ["Combust", 0], ["Greater chain", 0, "partner:Omnipower:54"],
			["Omnipower", 54], ["EoF special", 30], ["Greater sonic wave", 0], ["Wild magic", 25], ["Dragon breath", 0],
			["Corruption Blast", 0], ["Magma Tempest", 0], ["Greater chain", 0], ["Impact", 0], ["Magic basic", 0],
		],
		melee: [
			["Berserk", FULL], ["Meteor strike", 60], ["Chaos roar", 0, "partner:Overpower:60"], ["Overpower", 60],
			["Weapon special", 30, WSPEC_OK], ["EoF special", 50], ["Rend", 0], ["Dismember", 0], ["Hurricane", 25],
			["Greater flurry", 25], ["Adaptive strike", 0], ["Greater fury", 0], ["Assault", 25],
			["Pulverise", 60], ["Backhand", 0], ["Greater barge", 0], ["Melee basic", 0],
		],
		ranged: [
			["Weapon special", 30, BBF_FIRST], ["Imbue Shadows", 40], ["Greater Ricochet", 0], ["Greater Death's Swiftness", FULL],
			["Weapon special", 30, WSPEC_OK], ["EoF special", 30], ["Galeshot", 0], ["Rapid Fire", 25], ["Deadshot", 60],
			["Snipe", 0], ["Snap shot", 25], ["Shadow Tendrils", 0], ["Piercing shot", 0], ["Binding shot", 0], ["Ranged basic", 0],
		],
	};
	const ULTS = { magic: ["Greater Sunshine", "Tsunami"], melee: ["Berserk", "Meteor strike"], ranged: ["Greater Death's Swiftness"] };
	// the book's "basic" rows among the names above, and its many-hit set (what the necklace's Split Soul wants next)
	const BASIC = new Set(["adaptive strike", "backhand", "binding shot", "chaos roar", "combust", "dragon breath", "galeshot",
		"greater concentrated blast", "greater ricochet", "greater barge", "greater chain", "greater fury", "greater sonic wave", "impact",
		"magic basic", "melee basic", "piercing shot", "ranged basic", "rend"]);
	const MANY_HIT = new Set(["corruption shot", "deadshot", "rapid fire", "snap shot"]);
	const PAIRS = {};
	for (const lst of Object.values(PRIORITY)) {
		for (const e of lst) { if (e[2] && e[2].includes("partner:")) { const p = e[2].split("partner:")[1].split("&")[0]; PAIRS[e[0]] = p.slice(0, p.lastIndexOf(":")); } }
	}
	// what CRUOR's SUPER_STATE holds; from pixels alone none of it is known, so these are the defaults (nothing on, no stacks)
	const blankSup = () => ({ bbf: false, pe: null, effects: {}, fire0: null, eof_want: null, death_swiftness: false, light_need: null });
	const isBasic = (nm) => BASIC.has(String(nm).toLowerCase());

	function effectOn(sup, effect, k) {
		if (sup[effect === "balance_by_force" ? "bbf" : effect]) { return true; }
		const end = (sup.effects || {})[effect];
		return !!(end && sup.fire0 != null && end > sup.fire0 + k * GCD);
	}
	function wantOk(sup, want, rdy, a, used, k) {
		if (!want) { return true; }
		for (const w of String(want).split("&")) {
			const i = w.indexOf(":"), kind = i < 0 ? w : w.slice(0, i), arg = i < 0 ? "" : w.slice(i + 1);
			if (kind === "not_ready") { if (rdy(arg)) { return false; } }
			else if (kind === "effect_off") { if (effectOn(sup, arg, k)) { return false; } }
			else if (kind === "stacks_at_least") {
				const j = arg.indexOf(":"), what = arg.slice(0, j), n = Number(arg.slice(j + 1));
				if (Number(sup[what] || 0) < n) { return false; }
			} else if (kind === "partner") {
				const j = arg.lastIndexOf(":"), nm = arg.slice(0, j), need = Number(arg.slice(j + 1));
				if (used.has(nm) || !rdy(nm) || a < need) { return false; }
			} else { return false; }
		}
		return true;
	}
	function nextOk(sup, nm, i, out) {
		const nxt = i + 1 < out.length ? out[i + 1] : null;
		if (Object.prototype.hasOwnProperty.call(PAIRS, nm)) { return nxt === PAIRS[nm]; }
		if (nm === "EoF special" && sup.eof_want === "many_hit_next") { return !!sup.death_swiftness || (nxt != null && MANY_HIT.has(nxt.toLowerCase())); }
		return true;
	}
	function lightAfter(nm, cost, ln) {
		if (ln == null) { return null; }
		if (isBasic(nm)) { return Math.max(0, ln - 1); }
		return cost > 0 ? LIGHT_BUFFER : ln;
	}
	const needOf = (needs, nm, def) => (needs && Object.prototype.hasOwnProperty.call(needs, nm) ? Number(needs[nm]) : Number(def));
	// ready(name, k): may `name` be press k (0 = the next one). Same inputs, same answer as CRUOR's _pick.
	function pickRaw(style, ready, adr, n, exclude, needs, first, sup) {
		const out = [], used = new Set(), lst = PRIORITY[style] || [];
		let a = Number(adr), ln = sup.light_need, k0 = 0;
		if (first) {
			const e0 = lst.find((e) => e[0] === first);
			const cost = needOf(needs, first, e0 ? e0[1] : 0);
			if (ln != null && ln > 0 && cost > 0) { return []; }
			out.push(first); used.add(first);
			a = cost > 0 ? Math.max(0, a - cost) : Math.min(100, a + BASIC_GAIN);
			ln = lightAfter(first, cost, ln);
			k0 = 1;
		}
		for (let k = k0; k < n; k++) {
			let choice = null, cost = 0;
			for (const e of lst) {
				const nm = e[0], need = needOf(needs, nm, e[1]), cond = e[2] || null;
				if (used.has(nm) || exclude.includes(nm) || a < need || !ready(nm, k)) { continue; }
				if (ln != null && ln > 0 && need > 0) { continue; }
				if (cond && !wantOk(sup, cond, (x) => !used.has(x) && ready(x, k), a, used, k)) { continue; }
				choice = nm; cost = need;
				break;
			}
			if (choice == null) { break; }
			out.push(choice); used.add(choice);
			a = cost > 0 ? Math.max(0, a - cost) : Math.min(100, a + BASIC_GAIN);
			ln = lightAfter(choice, cost, ln);
		}
		return out;
	}
	function pick(style, ready, adr, opts) {
		const o = opts || {}, n = o.n == null ? 3 : o.n, exclude = o.exclude || [], sup = Object.assign(blankSup(), o.sup || {});
		const out = pickRaw(style, ready, adr, n, exclude, o.needs || null, o.first || null, sup);
		if (n > 1) {
			for (let i = 0; i < out.length; i++) {
				if (!nextOk(sup, out[i], i, out)) {
					if (i === 0 && o.first) { return []; }
					return pick(style, ready, adr, Object.assign({}, o, { exclude: exclude.concat([out[i]]) }));
				}
			}
		}
		return out;
	}
	// the ultimates usable right now, in list order
	function options(style, ready, adr) {
		const out = [], ults = ULTS[style] || [];
		for (const e of PRIORITY[style] || []) {
			if (ults.includes(e[0]) && !out.includes(e[0]) && Number(adr) >= Number(e[1]) && ready(e[0], 0)) { out.push(e[0]); }
		}
		return out;
	}
	// gold, the presses after it, and the purple: the best press for the same moment if the gold is not taken (when the gold is an
	// ultimate, the best that is not an ultimate)
	function choose(style, ready, adr, opts) {
		const o = opts || {};
		const names = pick(style, ready, adr, Object.assign({}, o, { n: o.n || 3 }));
		if (!names.length) { return { names, alt: null }; }
		const ults = ULTS[style] || [];
		const alt = pick(style, ready, adr, Object.assign({}, o, { n: 1, first: null, exclude: ults.includes(names[0]) ? ults.slice() : [names[0]] }));
		return { names, alt: alt[0] || null };
	}
	// a held gold that is a basic lets go at a full bar when the fresh pick is a spender
	function rule7(held, fresh, adr, need) { return adr >= FULL && (need[held] || 0) <= 0 && isBasic(held) && (need[fresh] || 0) > 0; }
	// "Greater Death's Swiftness" -> "greater_deaths_swiftness"; the two specials -> the app's own ids
	function idOf(nm) {
		const k = String(nm).toLowerCase();
		if (k === "weapon special") { return "wspec"; }
		if (k === "eof special") { return "eof"; }
		return k.replace(/'/g, "").replace(/\s+/g, "_");
	}
	CR.predictCore = { PRIORITY, ULTS, FULL, pick, options, choose, rule7, idOf };

	// ---- the live part: the reader's looks -> a state for the painter --------------------------------------------------------------------
	const LIT = 0.82, FLOOR = 18, COMBAT_S = 6.0, HOLD_S = 2.0, PRESS_HOLD_S = 2.5, DECAY = 0.9995;
	CR.Predictor = class {
		constructor(opts) {
			this.bars = []; this.lang = (opts && opts.lang) || (() => "en");
			this.peak = []; this.wpk = []; this.pressed = {}; this.sticky = null; this.last = null; this.lastOk = -1e9;
		}
		// bars as stored ({ x, y, size, pitch, slots: [{ ab, key, pic }] }), in the reader's slot order
		setBars(bars) {
			this.bars = bars || []; this.slots = [];
			this.bars.forEach((b, bi) => b.slots.forEach((s, c) => this.slots.push({ bar: bi, col: c, ab: s.ab || null, key: s.key || "", pic: s.pic || null, rect: CR.slotRect(b, c) })));
			this.peak = new Float32Array(this.slots.length); this.wpk = new Int16Array(this.slots.length);
			this.pressed = {}; this.sticky = null; this.last = null; this.lastOk = -1e9;
		}
		// the reader named the slot a press came from: that ability is not the gold again for a moment
		onIdent(ts, abId) { if (abId) { this.pressed[abId] = ts; } }
		// which slot holds `id` (its greater / base partner answers for it too)
		slotFor(id) {
			let fam = -1;
			const f = CR.family ? CR.family(id) : id;
			for (let i = 0; i < this.slots.length; i++) {
				const a = this.slots[i].ab;
				if (!a) { continue; }
				if (a === id) { return i; }
				if (fam < 0 && CR.family && CR.family(a) === f) { fam = i; }
			}
			return fam;
		}
		// one look: lit[i] / cooling[i] from the reader's newest look against each slot's own brightest
		readSlots(reader) {
			const s = reader.samples[reader.samples.length - 1], n = this.slots.length;
			if (!s || s.lum.length !== n) { return null; }
			const lit = new Uint8Array(n);
			for (let i = 0; i < n; i++) {
				const v = s.lum[i];
				if (v >= this.peak[i] * DECAY) { this.wpk[i] = this.peak[i] > 0 ? Math.min(this.wpk[i], s.white[i]) : s.white[i]; this.peak[i] = v; } else { this.peak[i] *= DECAY; }
				// lit: bright against its own best, and no countdown number grown on it (Rapid Fire's own picture has some white of its own)
				lit[i] = this.peak[i] >= 2 * FLOOR && v >= LIT * this.peak[i] && 10 * s.white[i] < 17 * this.wpk[i] + 60 ? 1 : 0;
			}
			return { lit, t: s.t };
		}
		styleOf(lit) {
			const n = { magic: [0, 0], ranged: [0, 0], melee: [0, 0] };
			this.slots.forEach((s, i) => { const a = s.ab && CR.ability(s.ab); if (a && n[a.style]) { n[a.style][1]++; if (lit[i]) { n[a.style][0]++; } } });
			let best = null;
			for (const st of ["magic", "ranged", "melee"]) { if (n[st][1] && (!best || n[st][0] > n[best][0] || (n[st][0] === n[best][0] && n[st][1] > n[best][1]))) { best = st; } }
			return best;
		}
		// the state the painter draws, or null (not fighting, nothing to say)
		state(reader, now, adrRead) {
			if (!this.slots || !this.slots.length) { return null; }
			const rd = this.readSlots(reader);
			const fighting = rd && reader.lastSweep > -1e8 && now - reader.lastSweep <= COMBAT_S;
			if (!fighting) { this.sticky = null; this.last = null; return null; }
			const inGcd = now - reader.lastSweep < GCD;
			const due = inGcd ? reader.lastSweep + GCD : now;
			if (inGcd && this.last) { return Object.assign({}, this.last, { tick_epoch: due, steps: this.last.steps.map((x, i) => Object.assign({}, x, { fire: due + i * GCD })) }); }
			const lit = rd.lit, style = this.styleOf(lit);
			if (!style) { return null; }
			const lst = PRIORITY[style], need = {};
			for (const e of lst) { if (!(e[0] in need)) { need[e[0]] = e[1]; } }
			let adr = 0;
			const readOk = typeof adrRead === "number" && Number.isFinite(adrRead);
			for (const e of readOk ? [] : lst) {
				const i = this.slotFor(idOf(e[0]));
				if (i >= 0 && lit[i]) { adr = Math.max(adr, (ULTS[style] || []).includes(e[0]) || e[1] >= FULL ? 100 : e[1]); }
			}
			if (readOk) { adr = adrRead; }
			const ready = (nm, k) => {
				const id = idOf(nm), i = this.slotFor(id);
				if (i < 0 || !lit[i]) { return false; }
				return !(k === 0 && this.pressed[id] != null && now - this.pressed[id] < PRESS_HOLD_S);
			};
			let names = pick(style, ready, adr, { n: 3 });
			if (!names.length) { return this.hold(now); }
			// the gold stays until pressed (or it can no longer be pressed)
			// a press since it became gold ends the hold: a basic or a special shows no countdown number, so "which one" is not always
			// known, and holding past any press kept a basic gold while better abilities lit up (seen on his recording in the stand-in)
			if (this.sticky && reader.lastSweep > this.sticky.t) { this.sticky = null; }
			const sk = this.sticky;
			if (sk && sk.style === style && sk.name !== names[0]) {
				const pressed = this.pressed[idOf(sk.name)] != null && this.pressed[idOf(sk.name)] >= sk.t - 0.2;
				let held = [];
				if (!pressed && ready(sk.name, 0) && adr >= (need[sk.name] || 0)) { held = pick(style, ready, adr, { n: 3, first: sk.name }); }
				if (held.length && rule7(sk.name, names[0], adr, need)) { held = []; }
				if (held.length) { names = held; }
			}
			if (!sk || sk.style !== style || sk.name !== names[0]) { this.sticky = { style, name: names[0], t: now }; }
			const ults = ULTS[style] || [];
			const altN = pick(style, ready, adr, { n: 1, exclude: ults.includes(names[0]) ? ults.slice() : [names[0]] })[0] || null;
			const stepOf = (nm, i) => {
				const id = idOf(nm), si = this.slotFor(id), s = si >= 0 ? this.slots[si] : null, a = CR.ability(id);
				return { name: a ? CR.abilityName(a, this.lang()) : nm, kind: "ab", ab: id, rect: s ? s.rect : null, key: s ? s.key : "", pic: s ? s.pic : null,
					icon: a && a.icon ? `icons/${a.icon}` : null, fire: due + i * GCD, gear: null, tag: id === "wspec" || id === "eof" ? CR.specLabel({ kind: id }) : null, ult: ults.includes(nm) };
			};
			const steps = names.map(stepOf), alt = altN ? stepOf(altN, 0) : null;
			const sname = { magic: "Magic", ranged: "Ranged", melee: "Melee" }[style];   // ui.js puts the words in the player's language
			this.last = { active: true, mode: "predict", plan: "Predict", title: sname, idx: 0, n: 0,
				style, steps, alt: alt && steps[0].ult ? { name: alt.name, rect: alt.rect } : null, swaps: [], extras: [], tick_epoch: due, adr, adrRead: readOk };
			this.lastOk = now;
			return this.last;
		}
		hold(now) {
			if (this.last && now - this.lastOk < HOLD_S) { return this.last; }
			this.last = null; this.sticky = null;
			return null;
		}
	};
})();
