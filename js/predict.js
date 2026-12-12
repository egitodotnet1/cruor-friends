"use strict";
// predict.js - PREDICT mode (0.2.0): while no typed rotation is being followed and the player fights by hand, the best READY ability on
// the bar in use gets the GOLD frame and the almost-as-good one the PURPLE frame. It never presses anything: it reads the bar's pixels
// (the reader's looks) and draws on top of the game.
// The choosing part (PRIORITY, ULTS, pick) is a line-for-line port of CRUOR's own predictor (its pure pick(), 12-04 v3), checked
// against the Python answers by dev/test_predict.js. Its live inputs here come from pixels only:
//   - ready = the slot's icon is lit (at least LIT of its own brightest look) and shows no new countdown number;
//   - adrenaline = read from the bar by adren.js (0.2.1); when the bar is not found, the old estimate: the game greys an ability the
//     bar cannot pay, so a lit spender proves the bar holds its cost (the largest cost a lit slot proves; a lit ultimate = a full bar);
//   - style = CRUOR's tick clock's bar style: each slot of the style bar votes by its icon's colour (0.3.0); on the look the bar flips to another
//     preset the held gold is dropped and the slots take that preset's abilities (recognised from the bundled pictures, then kept);
//   - 0.3.0 also: the server tick grid, channels, the unpaid spender, the life bar's blue rings and the decision log (CRUOR's own rules).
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
	// 0.4.17: ONE table of what an ability needs (adrenaline %), for everything outside CRUOR's own pick: the loop's purple and its
	// adrenaline-drop check (brain.js), the burst layer (magic.js) and the `needs` handed to pick(). CRUOR's list above stays the base
	// (his own numbers, 1:1 with CRUOR, never edited here). On top of it, what was read since:
	//   - the FSoA special needs 45 % on his accounts (measured on Felca 12-08: the RS Wiki's 50 % less the ring of vigour's 10 %);
	//   - the Legatus special in the necklace: 35 % (RS Wiki "Legatus's Emberstaff", read 12-09; not yet measured on his account);
	//   - Smoke Tendrils: 0 % (RS Wiki: -15 % -> 0 % on 2 March 2026); Natural Instinct: a full bar;
	//   - Tsunami: 100 % less 12 % per Glacial Embrace stack, 40 % at five (RS Wiki; = CRUOR's own rule).
	// omnipower: the game asks for 60 (wiki 12-09; his films: cast at 85, 94 and 100 %, never lower); CRUOR's list says 54
	const NEED_FIX = { magic: { wspec: 45, eof: 35, smoke_tendrils: 0, natural_instinct: 100, omnipower: 60 } };
	function needFor(style, id, ctx) {
		const fam = (x) => (CR.family ? CR.family(x) : x);
		if (fam(id) === "tsunami") { const g = ctx && typeof ctx.glacial === "number" ? Math.max(0, Math.min(5, ctx.glacial)) : 0; return Math.max(40, 100 - 12 * g); }
		const fix = NEED_FIX[style] || {};
		// 0.4.20: the two special attacks cost what the account's own gear makes them cost (store.js "gear"; his: 45 and 35, the
		// numbers of NEED_FIX, which stand wherever no account is loaded)
		if (style === "magic" && (id === "wspec" || id === "eof")) { const g = CR.store && CR.store.gear; if (g && typeof g[id] === "number") { return g[id]; } }
		if (Object.prototype.hasOwnProperty.call(fix, id)) { return fix[id]; }
		const inList = (lst) => { for (const e of lst || []) { const eid = idOf(e[0]); if (eid === id || fam(eid) === fam(id)) { return Number(e[1]) || 0; } } return null; };
		let n = inList(PRIORITY[style]);
		if (n == null) { for (const lst of Object.values(PRIORITY)) { n = inList(lst); if (n != null) { break; } } }
		// 0.4.18: FULL (94) is how CRUOR's own bar reader sees a full bar. This app reads the bar in real per cents and the game asks
		// for 100: at 94-99 % an ultimate was shown as payable while the game kept it dark.
		return n == null ? 0 : (n === FULL ? 100 : n);
	}
	CR.predictCore = { PRIORITY, ULTS, FULL, pick, options, choose, rule7, idOf, needFor };

	// outside a browser (Node test harnesses that load only this file): the icon reader comes with it. In Alt1 index.html loads both first.
	if (!CR.icons && typeof module === "object" && typeof require === "function") { try { require("./iconart.js"); require("./icons.js"); } catch (e) { /* run without pictures */ } }
	if (!CR.spellRules && typeof module === "object" && typeof require === "function") { try { require("./spells.js"); } catch (e) { /* run without the spell rules */ } }
	if (!CR.magicLayer && typeof module === "object" && typeof require === "function") { try { require("./magic.js"); } catch (e) { /* run without the magic layer */ } }
	// ---- the live part: the reader's looks -> a state for the painter (0.3.0: CRUOR's Predictor.compute, from pixels) --------------------
	const LIT = 0.82, FLOOR = 18, COMBAT_S = 6.0, HOLD_S = 2.0, PRESS_HOLD_S = 2.5, DECAY = 0.9995, TICK = 0.6, UNPAID_S = 1.5;
	// = CRUOR's predictor LIT_MIN / DIP_MIN (12-04 17:00, "predict's own lit check"): against the icon's own picture, not a fading peak
	const LIT_MIN = 0.82, DIP_MIN = 0.15, BOX = [0.176, 0.912, 0.088, 0.647];   // BOX = reader.js's looked-at part of an icon (x0, x1, y0, y1)
	// which brightness the lit check uses: "cruor" = CRUOR's own patch + luma (default; LIT_MIN / DIP_MIN were tuned on it), "reader" =
	// reader.js's looked-at box, mean of r + g + b (0.3.0's first port). Set CR.LIT_PATCH before predict starts to switch (A/B tests).
	const litPatch = () => (CR.LIT_PATCH === "reader" ? "reader" : "cruor");
	// 0.3.1 (the tester: reading all 28 slots in one look froze the page 256-520 ms, right when the next press was due): the bars are read
	// by picture a few slots a look, in turn, on clean looks only (CRUOR reads the whole frame every 3 s in its own thread; Alt1's page has
	// one thread). Each slot is still filed only on two same reads in a row.
	const READ_EVERY = 3.0, READ_MAX_PER_LOOK = 5, READ_STOP_MS = 35, READ_STEP = 6, WRONG_WINDOW_MIN = 4;   // = cruor_icons.PERIOD_S; slots a look at most; a look's hard stop
	const GUESS_SCORE = 0.65, GUESS_LEAD = 0.05, GUESS_ROUNDS = 3;   // the weaker read for slots with no name yet (see observeSlot)
	// 0.3.5, his ruling "the cycling is too fast now, it should wait 0.1ms longer before going to other skill": the gold moves to another
	// ability only after that ability has been the pick for GOLD_HOLD_S in a row, unless the gold itself was seen pressed (its number)
	// or can no longer be pressed. (Read as 0.1 s: 0.1 ms is shorter than one look.)
	const GOLD_HOLD_S = 0.1;
	const BAR_ON_S = 2;                                       // 0.4.17: a buff seen on the buff bar counts as on for this long (its time left is not known)
	// 0.3.8 (spec "wait to see the press go through"): after a press, the gold waits up to PENDING_S for its own number before it moves;
	// meanwhile it shows dimmed ("pressed?"). BEYOND CRUOR, like the magic layer and the buff timeline below.
	// 12-08 revision: nothing confirmed by PENDING_S = the press was refused: the gold moves on and that ability is left out PARK_S
	// (= CRUOR's refused-press rule, REFUSED_S 1.0 / PARK_S 8.0: no sweep REFUSED_S after the press was due = not taken, then parked 8 s). The app sees
	// no key press, so its clock starts at the sweep; a gold with no sweep at all is refused REFUSED_S + PENDING_S after it was due.
	const PENDING_S = 1.5, REFUSED_S = 1.0, PARK_S = 8.0;
	// 0.4.0 the self-buff timeline, from confirmed presses (their own number): seconds each lasts, and each ability's cooldown
	const BUFF_S = { greater_sunshine: 30, greater_deaths_swiftness: 30, berserk: 26, natural_instinct: 20.4, tsunami: 30.6, wspec: 30 };
	const COOL_S = { greater_sunshine: 60, greater_deaths_swiftness: 60, berserk: 60, natural_instinct: 120, tsunami: 60, wspec: 60 };
	// 0.3.8 BEYOND CRUOR (SONET's Felca runs: Tsunami, Wild Magic and Sunshine sat at 0.75-0.80 of the wiki picture's brightness while lit,
	// under CRUOR's 0.82, so they read "dark" and were never offered): the lit check's reference is the picture's own brightness, or the
	// brightest this slot has been (no countdown on it) when its icon is a darker version of the picture, down to LIT_REF_MIN of it
	const LIT_REF_MIN = 0.7;
	// a press with no number may stand for the gold only when the gold is one of these: abilities that show no number while they work
	// (his ruling "predict is supposed to work with revolution on": the game casts basics by itself, so a press with no number is never
	// taken for an ultimate or any other spender)
	const NO_NUMBER_GOLD = new Set(["greater_concentrated_blast", "concentrated_blast"]);
	// 0.4.1: the abilities Glacies has no picture of (ui.js asks for them by hand in My bars): their names come only from the player's hand
	// tags and can never be read back from the screen
	const NO_PICTURE = new Set(["wspec", "eof", "natural_instinct", "runic_charge"]);
	CR.NO_PICTURE = NO_PICTURE;                             // (for tools and tests; the app itself asks CR.icons.canName)
	// 0.4.6 (his Felca login 12-08 16:49 at 9.5 % adrenaline: Wild Magic, Asphyxiate, Tsunami, Sunshine and Omnipower sat greyed, read 13.9 to
	// 30.7 against an empty slot's 12.6, and lost their names 20 s after the page loaded; each then had to be read by picture again the
	// first time it lit): thresholds ("enhanced") and ultimates grey out whenever the bar cannot pay them, after every login and out of
	// combat, so on them darkness alone never means a name hopped there
	const greysWithoutAdren = (id) => { const a = CR.ability ? CR.ability(id) : null; return !!a && (a.k === "enhanced" || a.k === "ultimate"); };
	const msNow = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
	const ADR_KEEP = 1.8;                                      // a failed adrenaline read keeps the last good one 1 GCD, then 0 (no stale drift)
	// = the book's hold_s (a just-pressed basic is out of the next press for 1 s, everything else 2.5 s)
	const HOLD_BOOK = { magic_basic: 1.0, melee_basic: 1.0, ranged_basic: 1.0, snap_shot: 1.0, bombardment: 1.0 };
	// = CRUOR's CHANNEL_TICKS after the book's update (Rapid Fire 8, Asphyxiate 7, Assault 7: the book re-read the wiki; CRUOR's own table had 5)
	const CHANNEL_TICKS = { rapid_fire: 8, asphyxiate: 7, assault: 7 };
	// = CRUOR's extras: the blue rings
	const DEF_ORDER = { magic: ["devotion", "disruption_shield", "reflect", "barricade", "divert", "debilitate", "anticipation"],
		melee: ["devotion", "reflect", "barricade", "divert", "debilitate", "anticipation"], ranged: ["devotion", "reflect", "barricade", "divert", "debilitate", "anticipation"] };
	const BIG_HITS = new Set(["greater death's swiftness", "deadshot", "rapid fire", "snipe", "overpower", "meteor strike", "berserk", "omnipower",
		"greater sunshine", "tsunami", "weapon special", "eof special", "greater concentrated blast"]);
	const HP_GUARD = 50, HP_FOOD = 30, RUNIC_ON = new Set(["dragon breath", "greater sonic wave", "greater concentrated blast"]), RUNIC_ULTS = new Set(["greater sunshine", "tsunami"]);
	const pad2 = (x, n) => String(x).padStart(n || 2, "0");
	const clock = (t) => { const d = new Date(t * 1000); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };

	// = CRUOR's tick clock's style vote (_vote_slot_style) on one slot's mean colour (its bright pixels). null = no say.
	function voteColour(r, g, b) {
		if (g - r >= 7 && g - b >= 7) { return "ranged"; }
		if (b - r >= 10 && b >= g - 5) { return r > 95 && b > 130 && Math.abs(r - g) > 25 ? "necromancy" : "magic"; }
		if (r - b >= 18 && g - b >= 8) { return "melee"; }
		if (b > 105 && r > 85 && g < 85) { return "necromancy"; }
		return null;
	}

	// = CRUOR's tick clock's server-tick lock: the phase of the 0.6 s grid from the last 12 sweep onsets (a circular mean; with the onsets spread
	// out, the last one), and gcd_end_time: the global cooldown's end snapped onto that grid.
	class TickLock {
		constructor() { this.sweeps = []; this.phase = null; }
		addSweep(t) {
			this.sweeps.push(t);
			if (this.sweeps.length > 12) { this.sweeps.shift(); }
			let mx = 0, my = 0;
			for (const s of this.sweeps) { const a = 2 * Math.PI * ((((s % TICK) + TICK) % TICK) / TICK); mx += Math.cos(a); my += Math.sin(a); }
			mx /= this.sweeps.length; my /= this.sweeps.length;
			const p = Math.hypot(mx, my) >= 0.35 ? (Math.atan2(my, mx) / (2 * Math.PI)) * TICK : t;
			this.phase = ((p % TICK) + TICK) % TICK;
		}
		gcdEnd(now, ls) {
			if (!(ls > 0) || now - ls >= GCD - 0.03) { return now; }
			const raw = ls + GCD;
			return this.phase == null ? raw : this.phase + Math.round((raw - this.phase) / TICK) * TICK;
		}
	}
	CR.TickLock = TickLock;

	CR.Predictor = class {
		constructor(opts) {
			this.bars = []; this.lang = (opts && opts.lang) || (() => "en");
			this.recognise = (opts && opts.recognise) || null;          // (bar index) -> the ability on each of its slots, read from the screen now
			this.onFile = (opts && opts.onFile) || null;                // (bar, col, style, id): a slot read by picture twice the same
			this.onDecision = (opts && opts.onDecision) || null;        // a gold change, CRUOR's decision-log line
			this.ticks = new TickLock();
			this.setBars([]);
		}
		// bars as stored ({ x, y, size, pitch, slots: [{ ab, key, pic }] }), in the reader's slot order
		// (0.4.20: main = which bar is the style bar, when the caller knows it from the player's own tags. Without it: the bar with
		// the most combat abilities among the names given, as before. The review of 12-10: a planner started while the style bar
		// showed a set with nothing combat on it picked another bar, for good.)
		setBars(bars, auto, main) {
			this.hotBars = null;
			this.bars = bars || []; this.slots = [];
			this.bars.forEach((b, bi) => b.slots.forEach((s, c) => this.slots.push({ bar: bi, col: c, ab: s.ab || null, key: s.key || "", pic: s.pic || null, rect: CR.slotRect(b, c) })));
			this.peak = new Float32Array(this.slots.length); this.wpk = new Int16Array(this.slots.length);
			this.maxLum = new Float32Array(this.slots.length);
			this.patchPk = new Float32Array(this.slots.length); this.prevCool = new Uint8Array(this.slots.length); this.quietN = new Uint8Array(this.slots.length); this.looksN = 0;                // 0.3.8: the brightest patch luma seen with no countdown on it
			this.buffT = {}; this.coolT = {}; this.readySince = {}; this.lastSeenId = null; this.pendT = null; this.opener = null;                 // 0.3.5: the brightest each slot has ever been (an empty slot stays dark)
			// the pictures at this icon size are prepared here, once, not inside a look (the first look of 0.3.1's timing test spent 66 ms on it)
			if (CR.icons && CR.icons.has()) { for (const S of new Set(this.bars.map((b) => b.size))) { CR.icons.warm(S); } }
			this.pressed = {}; this.sticky = null; this.last = null; this.lastOk = -1e9; this.adrHist = []; this.chan = null; this.decKey = null;
			this.act = { adr: -1e9, life: -1e9, digits: -1e9 }; this.prevAdr = null; this.prevLife = null;
			this.standin = {}; this.parked = {}; this.refusedLs = -1e9; this.refusedLast = null; this.seen = {}; this.lastNoNumber = -1e9; this.cand = null; this.disagree = 0; this.roundReads = []; this.lastReads = []; this.wrongWindowAt = -1e9; this.firstLook = null; this.seenFor = 0;
			this.pend = new Map(); this.guess = new Map(); this.snap = null; this.snapT = -1e9; this.matchMs = 0; this.job = null; this.adrGood = null; this.lh = [];
			// the style bar = the marked bar with the most combat abilities (CRUOR's row 2, weapon-linked on his PC); its contents per style
			let best = this.bars.length ? 0 : -1, bestN = 0;              // none set (bars found on screen, not recognised yet): the first
			this.bars.forEach((b, bi) => { const n = b.slots.filter((s) => { const a = s.ab && CR.ability(s.ab); return a && PRIORITY[a.style]; }).length; if (n > bestN) { bestN = n; best = bi; } });
			if (Number.isInteger(main) && main >= 0 && main < this.bars.length) { best = main; }
			this.main = best;
			this.maps = [];
			this.style = null; this.flips = 0; this.flipT = null;
			if (best >= 0) {
				const abs = this.bars[best].slots.map((s) => s.ab || null);
				const st = this.majority(abs);
				// what the icon reader settled before, per style (= CRUOR's own auto map, laid over the hand map: where it settled a slot,
				// that wins); a style seen only by the reader gets its own map
				const am = (auto && auto[best]) || {};
				if (st) { this.maps.push({ style: st, sig: null, abs: abs.map((x, c) => (am[st] && am[st][c]) || x) }); }
				for (const [ost, oabs] of Object.entries(am)) { if (ost !== st && PRIORITY[ost] && oabs.some(Boolean)) { this.maps.push({ style: ost, sig: null, abs: oabs.slice() }); } }
				const m0 = this.maps.find((x) => x.style === st);
				if (m0) { this.slots.forEach((sl) => { if (sl.bar === best) { sl.ab = m0.abs[sl.col] || null; } }); }
			}
			// the other bars (no style of their own): what the reader settled on them
			Object.entries(auto || {}).forEach(([bi, m]) => { if (Number(bi) !== best && m._) { this.slots.forEach((sl) => { if (sl.bar === Number(bi) && m._[sl.col]) { sl.ab = m._[sl.col]; } }); } });
		}
		majority(abs) {
			const n = {};
			for (const id of abs) { const a = id && CR.ability(id); if (a && PRIORITY[a.style]) { n[a.style] = (n[a.style] || 0) + 1; } }
			let best = null;
			for (const k of Object.keys(n)) { if (!best || n[k] > n[best]) { best = k; } }
			return best;
		}
		// Fighting, without a press (0.3.0, his live test on another account: "waiting for a fight" in the middle of one). CRUOR's rule is
		// "an ability used in the last 6 s" (a sweep, or the game log, which Alt1 cannot read). Pixels that also say a fight is on: the
		// adrenaline bar rising, the life bar dropping, and a countdown number changing on a slot (that one only within 30 s of another sign:
		// cooldowns keep counting after a fight).
		noteAdr(v, now) { if (typeof v === "number") { if (this.prevAdr != null && v - this.prevAdr >= 0.8) { this.act.adr = now; } this.prevAdr = v; } }
		noteLife(v, now) { if (typeof v === "number") { if (this.prevLife != null && this.prevLife - v >= 0.5) { this.act.life = now; } this.prevLife = v; } }
		activity(reader, now) {
			const firm = Math.max(reader.lastSweep, this.act.adr, this.act.life);
			return firm;                                                       // 0.3.5: ticking countdowns no longer keep a fight on (12.4 s walk-off)
		}
		// 0.3.1: what the buff bar shows (buffs.js = CRUOR's buffs.py), into CRUOR's SUPER_STATE fields: "bbf" = Balance by Force on,
		// "death_swiftness" = Death's Swiftness on (compute :784, :795). Unknown (bar not found) = the defaults (off), as CRUOR without a frame.
		// Not read yet: Perfect Equilibrium stacks (pe), effect ends (effects), the worn necklace's want (eof_want), the light Revolution.
		setBuffs(b) { this.buffs = b || null; }
		// 0.3.4: Incite Fear / Exsanguinate (spells.js). glacial / tithe = stack counts or null; glacialRose / titheRose = when they last
		// rose (that spell was the active one then). The active spell is the one whose stacks rose last, within 20.4 s (their life); else unknown.
		setSpells(sp) { this.spells = Object.assign({}, this.spells || {}, sp || {}); }
		activeSpell(now) {
			const sp = this.spells || {}, gi = sp.glacialRose || -1e9, ti = sp.titheRose || -1e9;
			const t = Math.max(gi, ti);
			if (now - t > 20.4) { return null; }
			return gi >= ti ? "incite" : "exsanguinate";
		}
		superState(due) {
			const b = this.buffs || {};
			return { bbf: b.balance_by_force === true, death_swiftness: b.death_swiftness === true, fire0: due };
		}
		// the reader saw a sweep (an ability used): the tick grid learns it; a channel is cut by a press after it began
		onSweep(ts) {
			this.ticks.addSweep(ts);
			if (this.chan && ts > this.chan.start + 0.3 && ts < this.chan.end) { this.chan = null; }
		}
		// the reader named the slot a press came from: out of the next press for its hold; a channel starts
		// numbered = false: the press showed no new number on any slot. 0.3.4 STAND-IN (SONET's live run: the gold stayed 1.76 s on Greater
		// Concentrated Blast, which shows no number while it channels): such a press is taken as the gold being pressed (CRUOR knows it
		// from his key presses)
		onIdent(ts, abId, numbered) {
			if (!abId) {
				// numbered undefined: a caller that does not say (the tester's replays): taken as no number for releasing a held basic only
				if (numbered === undefined) { this.lastNoNumber = ts; }
				if (numbered === false) {
					this.lastNoNumber = ts;
					const g = this.last && this.last.steps && this.last.steps[0];
					if (g && g.ab && NO_NUMBER_GOLD.has(g.ab)) { this.pressed[g.ab] = ts; this.standin[g.ab] = ts; }
				}
				return;
			}
			// 0.3.5 (the GR replay: with every named slot watched, Sunshine's own glowing star was taken for a new number at a basic's press,
			// and Sunshine was booked as pressed): the press counts only if CRUOR's countdown reader sees a number on that slot now
			const si = this.slotFor(abId), rd = this.reader;
			if (si >= 0 && rd && rd.px && CR.icons) {
				const sl = this.slots[si], cd = CR.icons.countdown((x, y) => rd.px(x, y), sl.rect[0], sl.rect[1], sl.rect[2], sl.ab || abId);
				if (cd != null && cd < CR.icons.COUNTDOWN_MIN_PX) { return; }
			}
			this.confirm(ts, abId);
		}
		// a press of abId at ts, confirmed by its own number: the hold, the buff timeline, the channel, the unpaid cost
		confirm(ts, abId) {
			delete this.standin[abId];
			const fam = CR.family ? CR.family(abId) : abId;
			delete this.parked[fam];
			this.seen[abId] = ts;                                              // a press of it shown by its own number
			this.lastSeenId = fam;
			if (BUFF_S[fam]) {
				const dur = fam === "greater_sunshine"
					? (abId === "sunshine" ? 30 : 37.8)
					: (fam === "greater_deaths_swiftness" ? (abId === "deaths_swiftness" ? 30 : 37.8) : BUFF_S[fam]);
				this.buffT[fam] = ts + dur;
			}
			if (COOL_S[fam]) { this.coolT[fam] = ts + COOL_S[fam]; }
			if (fam === "asphyxiate") { this.buffT.might = ts + 4.8 + 9; this.mightFrom = ts + 4.8; }
			this.pressed[abId] = ts;
			if (CHANNEL_TICKS[abId]) { this.chan = { start: ts, end: ts + CHANNEL_TICKS[abId] * TICK }; }
			if (abId === "tsunami") { this.tsunamiAt = ts; }
		}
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
		// the style bar's style from its icons' colours (CRUOR's tick clock: bar_style: the slots' votes), and a signature of what sits on it
		barStyle(s) {
			if (this.main < 0 || !s.col) { return { style: null, sig: null }; }
			const n = {}, sig = [];
			for (let i = 0; i < this.slots.length; i++) {
				if (this.slots[i].bar !== this.main) { continue; }
				const v = s.coln[i] >= 24 ? voteColour(s.col[3 * i], s.col[3 * i + 1], s.col[3 * i + 2]) : null;
				sig.push(v ? v[0] : ".");
				if (v) { n[v] = (n[v] || 0) + 1; }
			}
			let best = null, tie = false;
			for (const k of Object.keys(n)) { if (!best || n[k] > n[best]) { best = k; tie = false; } else if (n[k] === n[best]) { tie = true; } }
			return { style: best && !tie && n[best] >= 2 ? best : null, sig: sig.join("") };
		}
		sigDiff(a, b) { let d = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { if (a[i] !== "." && b[i] !== "." && a[i] !== b[i]) { d++; } } return d; }
		// the bar flipped to another preset (weapon-linked bars, a hybrid switch): its slots now hold that style's abilities
		flip(style, sig, s, now) {
			let m = null, md = 1e9;
			for (const x of this.maps) { if (x.style !== style) { continue; } const d = x.sig ? this.sigDiff(x.sig, sig) : 0; if (d < md) { md = d; m = x; } }
			if (!m || md >= 3) {
				// the new bar's pictures, on this very look (cruor_icons reads every 3 s and files a slot on its second same read: here the
				// flip's own read is used at once and still needs a second same read before it is kept for good, see identify())
				const abs = this.recognise ? this.recognise(this.main) : this.readBar(this.main, this.reader);
				if (abs && this.majority(abs) === style) { m = { style, sig, abs }; this.maps.push(m); }
			}
			if (m && !m.sig) { m.sig = sig; }
			for (let i = 0; i < this.slots.length; i++) {
				if (this.slots[i].bar !== this.main) { continue; }
				this.slots[i].ab = m ? m.abs[this.slots[i].col] || null : null;    // no map for this style: nothing of the old style stays
				this.peak[i] = s.lum[i]; this.wpk[i] = s.white[i];                  // = CRUOR's tick clock: a style flip resets each slot's brightest
			}
			this.style = style; this.sig = sig; this.sticky = null; this.last = null; this.flips++; this.flipT = now; this.pend.clear(); this.guess.clear(); this.snap = null; this.job = null;
		}
		// cruor_icons.Matcher.read_row: what each slot of one bar shows, by picture (null = not sure)
		readBar(bi, reader) {
			if (!CR.icons || !CR.icons.has() || !reader || !reader.px) { return null; }
			const px = (x, y) => reader.px(x, y), out = [];
			for (const sl of this.slots) { if (sl.bar === bi) { out[sl.col] = CR.icons.matchSlot(px, sl.rect[0], sl.rect[1], sl.rect[2]).id; } }
			return out;
		}
		// = cruor_icons.start + Recognizer.observe (cruor_icons.py:436-459, :310-372): every PERIOD_S = 3 s one picture of the bars is read
		// (CRUOR: the tick clock's last frame, any phase of the global cooldown; "clean" there = no overlay in it, which every Alt1 look
		// already is). One look's pixels of every slot are kept as a SNAPSHOT on a fixed 3 s beat and matched over the next looks within a
		// time cap (Alt1's page has one thread); as each slot is read, CRUOR's rule is applied to it: read as nothing, or as what is filed ->
		// its pending name is dropped; first sight -> pending; the same name on the next snapshot -> filed. Unknown, dark and cooling slots
		// are simply read again next round. A beat that comes while a round is still running is skipped (never read late).
		identify(reader, now) {
			this.matchMs = 0;
			if (!CR.icons || !CR.icons.has() || !reader.pix || !this.slots.length) { return; }
			// the snapshots keep a fixed 3 s beat from the first one (CRUOR's reader runs on its own 3 s timer), so a slow round or uneven
			// looks do not let the beat drift (0.3.3: a drifting beat read hurricane's slot on the frames where its countdown hid it)
			if (this.snapT < -1e8) { this.snapT = now + READ_EVERY; }                 // = cruor_icons: the first read one period after the start
			// every beat takes its picture, as CRUOR's timer does; a round still running then is closed: its slots not read yet (mostly the ones
			// already filed: a round reads pending and unknown slots first) wait for this new picture
			if (now >= this.snapT - 0.001) {
				const pix = reader.pix;                                              // that look's pictures (they are never changed after)
				// 0.3.3: the order a round reads its slots in: a slot with a pending name first (its second read files it), then the
				// slots with nothing known, then the rest. Every slot is still read once a round, from the same picture.
				const order = this.slots.map((_sl, i) => i).sort((i, j) => this.rank(i) - this.rank(j) || i - j);
				this.snap = { px: (x, y) => { for (const q of pix) { const X = x - q.x, Y = y - q.y; if (X >= 0 && Y >= 0 && X < q.w && Y < q.h) { const i = (Y * q.w + X) * 4; return [q.bin.charCodeAt(i + 2), q.bin.charCodeAt(i + 1), q.bin.charCodeAt(i)]; } } return null; },
					order, next: 0, style: this.style };
				this.job = null;
				this.snapT += READ_EVERY;
			}
			const sn = this.snap;
			if (!sn) { return; }
			if (sn.style !== this.style) { this.snap = null; return; }
			if (this.firstLook == null) { this.firstLook = now; }
			this.seenFor = now - this.firstLook;               // the bar flipped meanwhile: that picture is another bar's
			// 0.3.5 (SONET: on a busy PC the time cap read fewer slots and Greater Barge was named 21 s late): how many slots this look reads
			// depends only on the looks left before the next beat, never on the clock's milliseconds: the round ends before the beat on any
			// PC. READ_STOP_MS (below) stops a look's picture reading between steps of a few pictures, on any PC
			if (this.lastLook != null && now > this.lastLook) { this.lookDt = this.lookDt ? 0.8 * this.lookDt + 0.2 * (now - this.lastLook) : now - this.lastLook; }
			this.lastLook = now;
			const looksLeft = Math.max(1, Math.floor((this.snapT - now) / Math.max(0.05, this.lookDt || 0.5) + 0.5));
			const perLook = Math.min(READ_MAX_PER_LOOK, Math.max(1, Math.ceil((sn.order.length - sn.next) / looksLeft)));
			const t0 = msNow();
			// 0.3.6 (SONET: 95-110 ms in one look with every core busy, because a slot, once started, had to finish): a slot is read in steps
			// of READ_STEP pictures (icons.js matchStart / matchStep / matchResult, the same answers as matchSlot), and a look stops between
			// steps once it has spent READ_STOP_MS; an unfinished slot carries on at the next look. The count above still sets how many
			// slots a look finishes normally.
			let done = 0;
			while (sn.next < sn.order.length && done < perLook) {
				const i = sn.order[sn.next], sl = this.slots[i];
				if (!this.job || this.job.slot !== i) { this.job = { slot: i, j: CR.icons.matchStart(sn.px, sl.rect[0], sl.rect[1], sl.rect[2], true) }; }
				let finished = false;
				while (!finished && msNow() - t0 < READ_STOP_MS) { finished = CR.icons.matchStep(this.job.j, READ_STEP); }
				if (!finished) { break; }
				const r = CR.icons.matchResult(this.job.j);
				this.job = null; sn.next++; done++;
				this.observeSlot(i, r.id, r);
			}
			this.matchMs = msNow() - t0;
			if (sn.next >= sn.order.length) {
				this.snap = null;
				if (this.disagree >= WRONG_WINDOW_MIN) { this.wrongWindowAt = now; this.lastReads = this.roundReads.slice(); }   // 0.3.7: ui asks "is this <other account>?"
				this.disagree = 0; this.roundReads = [];
			}
		}
		// ---- 0.4.20: a bar changes its SET (barsets.js, ui.js) ----
		// The review of 12-09: starting over (setBars) on every set change left the card on "standing by" until the next press, with
		// the buffs and cooldowns it had counted gone. So one bar's slots take their new names IN PLACE (slots = [{ ab, key, pic }]),
		// like flip() does for a change of style: when a press was last seen, the buffs, the cooldowns, what was pressed all stay.
		// auto = what the icon reader settled on this bar per style (ui.js autoFor); nothing for a bar on a set that is not its own.
		renameBar(bi, slots, auto) {
			if (!this.bars[bi] || !Array.isArray(slots)) { return false; }
			const rd = this.reader, s = rd && rd.samples && rd.samples.length ? rd.samples[rd.samples.length - 1] : null, live = !!s && s.lum.length === this.slots.length;
			const own = this.bars[bi].slots.map((_x, c) => { const x = slots[c]; return { ab: (x && x.ab) || null, key: (x && x.key) || "", pic: (x && x.pic) || null }; });
			// (a list of its own: the one handed to setBars is the caller's, often the player's marked bars themselves)
			this.bars = this.bars.slice(); this.bars[bi] = Object.assign({}, this.bars[bi], { slots: own });
			const am = auto && typeof auto === "object" ? auto : {};
			let abs = own.map((x) => x.ab), restyle = false;
			if (bi === this.main) {
				// the style bar: these names are what it holds in their own style now (with what the reader settled for this very
				// set). What it holds in its OTHER styles stays known, so a flip of style finds its names at once, as it always did
				// (the review of 12-10: without that every flip read the whole bar again and sat on half its names meanwhile).
				const st = this.majority(abs), gone = st || this.style;
				const kept = this.maps.filter((x) => x.style !== gone);
				this.maps = [];
				if (st) { this.maps.push({ style: st, sig: null, abs: abs.map((x, c) => (am[st] && am[st][c]) || x) }); }
				for (const [ost, oabs] of Object.entries(am)) { if (ost !== st && PRIORITY[ost] && Array.isArray(oabs) && oabs.some(Boolean)) { this.maps.push({ style: ost, sig: null, abs: oabs.slice() }); } }
				for (const x of kept) { if (!this.maps.some((y) => y.style === x.style)) { this.maps.push(x); } }
				const m = st ? this.maps.find((x) => x.style === st) : null;
				if (m) { abs = m.abs; }
				// another style by its names: read by the icons' colours on the next look, as at a start (flip() then finds its map)
				if (st && st !== this.style) { this.style = null; restyle = true; }
				this.sig = null;
			} else if (Array.isArray(am._)) { abs = abs.map((x, c) => am._[c] || x); }
			// ONLY WHAT REALLY CHANGES STARTS OVER (12-09 late, found by running the planner against 0.4.19 on his ranged frame: the
			// gold was Natural Instinct here and Deadshot there). A change of style is read by flip() on its own look; a third of a
			// second later, when the set's number had been read twice, the SAME names came in again through this function, and it
			// let go of the gold a second time. The gold is held until it is cast: 0.4.19 held it. So:
			//   a slot that keeps its name is the same icon as before: nothing of it is touched;
			//   a slot with no name that gets one is a name learned (as nameSlot below): the gold stays;
			//   a slot whose name changes or goes holds another icon now: it starts over. The gold is an ABILITY, not a slot: it
			//   stays the gold while the bars still hold that ability, in whatever slot, and the style is the same (his rule: the
			//   gold stays on the best option until it is cast; measured on his magic film with a swap to the same abilities in
			//   other slots: before this, the gold was the one of the run without the swap on 6 of 218 looks).
			let changed = restyle, added = false;
			this.slots.forEach((sl, i) => {
				if (sl.bar !== bi) { return; }
				const nw = abs[sl.col] || null;
				sl.key = own[sl.col] ? own[sl.col].key : ""; sl.pic = own[sl.col] ? own[sl.col].pic : null;
				if (nw === sl.ab) { return; }
				if (sl.ab) { changed = true; } else { added = true; }
				sl.ab = nw;
				this.pend.delete(i); this.guess.delete(i);
				// another icon sits there now: its brightest starts from what it shows (= flip()); a number already on it is no new press
				this.peak[i] = live ? s.lum[i] : 0; this.wpk[i] = live ? s.white[i] : 0;
				this.patchPk[i] = 0; this.prevCool[i] = 0; this.quietN[i] = 0;
				// a slot that comes with a name is no empty slot (a cooling icon is dark: the 20 s empty-slot rule must not take its name)
				this.maxLum[i] = sl.ab ? Math.max(this.maxLum[i], 2 * FLOOR) : (live ? s.lum[i] : 0);
			});
			if (changed) {
				const keep = !restyle && !!this.sticky && this.slotFor(idOf(this.sticky.name)) >= 0;
				if (!keep) { this.sticky = null; }
				this.last = null; this.cand = null;                                // (what was drawn last points at the old slots)
			}
			// (the picture a naming round reads from was taken before these names: it is not read on)
			if (changed || added) { this.snap = null; this.job = null; }
			return changed || added;
		}
		// one slot of such a bar was named by barsets.js (an arriving bar is read over a few looks; an icon dimmed a moment ago)
		nameSlot(bi, col, id) {
			const i = this.slots.findIndex((x) => x.bar === bi && x.col === col), sl = i >= 0 ? this.slots[i] : null;
			if (!sl || !id || sl.ab === id) { return false; }
			sl.ab = id; this.peak[i] = 0; this.patchPk[i] = 0; this.prevCool[i] = 0; this.quietN[i] = 0;
			this.maxLum[i] = Math.max(this.maxLum[i], 2 * FLOOR);
			this.pend.delete(i); this.guess.delete(i);
			if (bi === this.main) {
				// into the map of the style the bar shows (made here when these are its first names), never into another style's
				const own = this.slots.filter((x) => x.bar === bi).sort((a, b) => a.col - b.col).map((x) => x.ab || null), stl = this.style || this.majority(own);
				let m = stl ? this.maps.find((x) => x.style === stl) : null;
				if (!m && stl) { m = { style: stl, sig: null, abs: own.slice() }; this.maps.push(m); }
				if (m) { m.abs[col] = id; }
			}
			return true;
		}
		// no picture of the bars is taken (or read on) for naming before `until`: a bar is changing its set on this very look, and
		// its icons would be named under the set that is going
		holdReads(until) { this.snap = null; this.job = null; if (!(this.snapT > until)) { this.snapT = until; } }
		rank(i) { return this.pend.has(i) ? 0 : (this.slots[i].ab ? 2 : 1); }
		// = Recognizer.observe's per-slot rule (cruor_icons.py:337-365) on one slot's read (id = the name read, or null), applied as soon
		// as that slot of the round is read
		observeSlot(i, id, r) {
			const sl = this.slots[i];
			// 0.3.4 (SONET's live run: Tsunami 0.68-0.82, Omnipower 0.71, Wild Magic 0.71-0.73, Sunshine leading by 0.03-0.13 mid-fight: CRUOR's
			// rule left them unnamed, so predict saw only the basics). BEYOND CRUOR: a slot with NO name yet takes a weaker read when the same
			// ability is the best guess on GUESS_ROUNDS rounds in a row with score >= GUESS_SCORE and lead >= GUESS_LEAD. A named slot is
			// still changed only by CRUOR's rule (two same strong reads), so a strong name, once filed, is kept.
			if (!id && r && !sl.ab && r.guess && r.score >= GUESS_SCORE && r.margin >= GUESS_LEAD) {
				const g = this.guess.get(i);
				const run = g && g.id === r.guess ? g.n + 1 : 1;
				this.guess.set(i, { id: r.guess, n: run });
				if (run >= GUESS_ROUNDS) { this.guess.delete(i); this.pend.set(i, r.guess); id = r.guess; }
			} else if (!sl.ab) { this.guess.delete(i); }
			// 0.3.5 / 0.3.6 (SONET: Chaos Roar hopped across EMPTY top-bar slots, a storage write every 3 s): a slot that has never been brighter
			// than the empty slot's dark grey never takes a name, strong or weak (0.3.5 checked this before the weak read had set the name)
			const empty = this.maxLum && this.maxLum[i] < 2 * FLOOR;
			if (empty) {
				this.pend.delete(i); this.guess.delete(i);
				// a name kept from an earlier day on a slot that has stayed empty for 20 s is dropped (it hopped there).
				// 0.4.1 (his Felca setup 12-08: Natural Instinct greys out of combat, darker than an empty slot): a NO_PICTURE name is a hand tag
				// that could never be read back, so a dark slot keeps it. 0.4.6: so does a threshold or an ultimate (greysWithoutAdren)
				if (sl.ab && !NO_PICTURE.has(sl.ab) && !greysWithoutAdren(sl.ab) && this.seenFor != null && this.seenFor > 20) { sl.ab = null; if (this.onFile) { this.onFile(sl.bar, sl.col, sl.bar === this.main ? this.style : "_", null, true); } }
				return;
			}
			// 0.3.6, the wrong-window hint: a strong read that disagrees with a name already filed (the other account's game shows other
			// abilities in the same places). Many in one round = "another game window?" in the health line (a warning only)
			if (id && sl.ab && id !== sl.ab && CR.family(id) !== CR.family(sl.ab)) { this.disagree++; this.roundReads.push({ bar: sl.bar, col: sl.col, id }); }
			// the "foreign" rule (cruor_icons.py:342-345): an ability of another style's bar only is never filed on the style bar under this
			// style. STAND-IN: CRUOR builds "another style's bar" from his hand-made maps (_file_maps); here, from the maps learned per style
			let foreign = false;
			// 0.3.5 STAND-IN, stronger: an ability of ANOTHER combat style is never filed on the style bar while it shows this style (the
			// replay of SONET's magic run filed Chaos Roar on a magic slot from one strong read)
			const ost = id && CR.ability(id) ? CR.ability(id).style : null;
			if (id && sl.bar === this.main && this.style && PRIORITY[ost] && ost !== this.style) { foreign = true; }
			if (id && sl.bar === this.main && !foreign) {
				const own = ((this.maps.find((x) => x.style === this.style) || {}).abs) || [];
				foreign = !own.includes(id) && this.maps.some((m) => m.style !== this.style && m.abs.includes(id));
			}
			if (!id || sl.ab === id || foreign) { this.pend.delete(i); return; }
			// 0.3.5 BEYOND CRUOR: a slot with NO name yet is filed on its first strong read (CRUOR's 0.82 / 0.15 rule); a named slot still needs
			// two same reads in a row to change (SONET's live run: names learned slowly mid-fight, so predict saw only the few it knew)
			if (sl.ab || r === undefined) { if (this.pend.get(i) !== id) { this.pend.set(i, id); return; } }
			this.pend.delete(i);
			for (const o of this.slots) { if (o !== sl && o.bar === sl.bar && o.ab === id) { o.ab = null; } }   // an ability sits in one slot of a bar
			sl.ab = id; this.peak[i] = 0; if (this.patchPk) { this.patchPk[i] = 0; }
			if (sl.bar === this.main) { const m = this.maps.find((x) => x.style === this.style); if (m) { m.abs[sl.col] = id; } }
			if (this.onFile) { this.onFile(sl.bar, sl.col, sl.bar === this.main ? this.style : "_", id); }
		}
		// slots that show an icon but hold no known ability (the panel asks for a retake out of combat). 0.4.6: only slots seen lit at least
		// once since the bars were set (brighter than an empty slot's grey): a greyed slot cannot be read yet, and a retake would picture it grey
		unknown(reader) {
			const s = reader.samples[reader.samples.length - 1];
			if (!s || this.main < 0) { return null; }
			let n = 0, of = 0;
			this.slots.forEach((sl, i) => { if (sl.bar === this.main) { of++; if (!sl.ab && s.lum[i] >= FLOOR && this.maxLum[i] >= 2 * FLOOR) { n++; } } });
			return { n, of };
		}
		// one look: lit[i] from the reader's newest look against each slot's own brightest
		readSlots(reader, now) {
			this.reader = reader;
			const s = reader.samples[reader.samples.length - 1], n = this.slots.length;
			if (!s || s.lum.length !== n) { return null; }
			const mainOcc = !!(reader.isBarOccluded && reader.isBarOccluded(this.main));
			if (!mainOcc) {
				const bs = this.barStyle(s);
				// the very look the bar changes: another style, or the same style with three or more slots now another colour (another preset)
				// 0.3.5 (SONET's live run: 14 "flips" in a magic-only fight, the names dropping from 12 to 4 at each): only a change of the bar's
				// STYLE is a flip, as CRUOR's tick clock has it. A preset of the same style is caught by the 3 s picture reading.
				if (bs.style && bs.style !== this.style) { this.flip(bs.style, bs.sig, s, now); }
			}
			// a countdown number changing since about a second ago on any slot that holds an ability
			let old = null;
			for (let j = reader.samples.length - 2; j >= 0; j--) { const d = s.t - reader.samples[j].t; if (d >= 0.9) { old = d <= 2.0 ? reader.samples[j] : null; break; } }
			if (old && old.white.length === n) {
				for (let i = 0; i < n; i++) { if (this.slots[i].ab && !(reader.isSlotOccluded && reader.isSlotOccluded(this.slots[i].bar, this.slots[i].col)) && Math.max(s.white[i], old.white[i]) >= 10 && Math.abs(s.white[i] - old.white[i]) >= 4) { this.act.digits = now; break; } }
			}
			if (!(reader.anyOccluded && reader.anyOccluded())) { this.identify(reader, now); }
			const lit = new Uint8Array(n), cool = new Uint8Array(n);
			const ls = reader.lastSweep > -1e8 ? reader.lastSweep : 0, inG = ls > 0 && now - ls < GCD + 0.15;
			this.looksN = (this.looksN || 0) + 1;
			const px = reader.px ? (x, y) => reader.px(x, y) : null;
			// CRUOR's own patch on every slot this look, kept ~4 s (its _lh: the main bar's lumas of the last ~4 s)
			const cruorPatch = litPatch() === "cruor" && px && CR.icons;
			let pl = null;
			if (cruorPatch) {
				pl = new Float32Array(n).fill(NaN);
				this.slots.forEach((sl, i) => { const v = CR.icons.patchLuma((x, y) => px(sl.rect[0] + x, sl.rect[1] + y), sl.rect[2]); if (v != null) { pl[i] = v; } });
				this.lh.push({ t: s.t, lum: pl });
				while (this.lh.length && s.t - this.lh[0].t > 4.0) { this.lh.shift(); }
			}
			for (let i = 0; i < n; i++) {
				const v = s.lum[i], sl = this.slots[i];
				// 0.4.22: slot covered by a hover tooltip -> hold its last cooldown state so tooltip dark bg / white text never fake a cast or poison peak
				if (reader.isSlotOccluded && reader.isSlotOccluded(sl.bar, sl.col)) {
					cool[i] = (this.prevCool[i] & 127) >= 2 ? 1 : 0;
					lit[i] = cool[i] ? 0 : 1;
					continue;
				}
				if (v > this.maxLum[i]) { this.maxLum[i] = v; }
				if (v >= this.peak[i] * DECAY) { this.wpk[i] = this.peak[i] > 0 ? Math.min(this.wpk[i], s.white[i]) : s.white[i]; this.peak[i] = v; } else { this.peak[i] *= DECAY; }
				// the countdown number: cruor_icons.Countdowns (5+ white pixels in the number's box that are not the picture's own); without the
				// picture, the old rule (the slot's white grew to 1.7 times its lit look)
				const cd = px && sl.ab && CR.icons ? CR.icons.countdown(px, sl.rect[0], sl.rect[1], sl.rect[2], sl.ab) : null;
				cool[i] = (cd != null ? cd >= CR.icons.COUNTDOWN_MIN_PX : 10 * s.white[i] >= 17 * this.wpk[i] + 60) ? 1 : 0;
				// = CRUOR's Predictor._main_ready: against the picture's own brightness T. Outside a global cooldown lit = LIT_MIN of it;
				// inside one, ready = it DIPPED by DIP_MIN when the sweep began and climbs back. No picture / no history: the old test.
				const usePatch = cruorPatch && !Number.isNaN(pl[i]);
				const T0 = sl.ab && CR.icons ? (usePatch ? CR.icons.artPatch(sl.ab, sl.rect[2]) : CR.icons.artLum(sl.ab, sl.rect[2], BOX)) : null;
				const T = T0 && usePatch && this.patchPk[i] > 0 ? Math.max(LIT_REF_MIN * T0, Math.min(T0, this.patchPk[i])) : T0;
				const vv = usePatch ? pl[i] : v, hist = usePatch ? this.lh : reader.samples;
				if (usePatch && !cool[i] && vv > this.patchPk[i]) { this.patchPk[i] = vv; }
				let ok = null;
				if (T && T >= 15) {
					const r = vv / T;
					if (!inG) { ok = r >= LIT_MIN; }
					else {
						const pre = [], post = [];
						for (const x of hist) {
							if (x.lum.length !== n || Number.isNaN(x.lum[i])) { continue; }
							if (x.t >= ls - 0.5 && x.t <= ls - 0.1) { pre.push(x.lum[i] / T); }
							if (x.t >= ls - 0.05 && x.t <= Math.min(now, ls + 0.45)) { post.push(x.lum[i] / T); }
						}
						if (pre.length && post.length) { const pmin = Math.min(...post); ok = Math.max(...pre) - pmin >= DIP_MIN && (now - ls < 0.35 || r - pmin >= 0.03); }
					}
				}
				if (ok === null) { ok = this.peak[i] >= 2 * FLOOR && v >= LIT * this.peak[i]; }
				lit[i] = ok && !cool[i] ? 1 : 0;
				// 0.3.8 (SONET's outline run: the gold stayed 2.4-5 s on Asphyxiate, Impact, Omnipower and GConc after they fired, so they were
				// pressed again): a slot whose countdown number APPEARS within 3 s after a press is that press confirmed, even when the reader's
				// 0.3-0.9 s look missed it (a channel shows it late, a slow look misses the window)
				// (a number seen on 2 looks in a row, after at least 2 looks without one: one flickering look is not a press)
				// 0.4.20 (the review of 12-10): on a bar that is changing its set right now (hotBars, set by ui.js on every look) a
				// countdown is not read under the names in force: they are the other set's, and a number there was booked as a cast
				// that was never made. Its counts start over, so a number already on a slot when the names arrive is no new press.
				const hot = !!(this.hotBars && this.hotBars.length && this.hotBars.includes(sl.bar));
				const run = hot ? 0 : (cool[i] ? (this.prevCool[i] >= 128 ? 129 : Math.min(127, (this.prevCool[i] & 127) + 1)) : 0);
				const quiet = hot ? 0 : (this.quietN ? this.quietN[i] : 0);
				if (this.looksN > 2 && run === 2 && quiet >= 2 && sl.ab && ls > 0 && now - ls <= 3.0 && (this.seen[sl.ab] || -1e9) < ls - 0.2) { this.confirm(ls, sl.ab); }
				if (this.quietN) { this.quietN[i] = hot ? 0 : (cool[i] ? (run === 1 ? this.quietN[i] : 0) : Math.min(255, quiet + 1)); }
				this.prevCool[i] = run;
			}
			return { lit, cool, t: s.t };
		}
		styleOf(lit) {
			if (this.style) { return PRIORITY[this.style] ? this.style : null; }
			const n = { magic: [0, 0], ranged: [0, 0], melee: [0, 0] };
			this.slots.forEach((s, i) => { const a = s.ab && CR.ability(s.ab); if (a && n[a.style]) { n[a.style][1]++; if (lit[i]) { n[a.style][0]++; } } });
			let best = null;
			for (const st of ["magic", "ranged", "melee"]) { if (n[st][1] && (!best || n[st][0] > n[best][0] || (n[st][0] === n[best][0] && n[st][1] > n[best][1]))) { best = st; } }
			return best;
		}
		// = _adr_unpaid: a spender pressed in the last 1.5 s whose cost the bar has not shown yet is paid here, for the plan only
		unpaid(adr, now, need) {
			this.adrHist.push([now, adr]);
			while (this.adrHist.length && now - this.adrHist[0][0] > 6) { this.adrHist.shift(); }
			let out = adr;
			for (const [id, t] of Object.entries(this.pressed)) {
				if (this.standin[id] === t) { continue; }                      // 0.3.5: only a press seen by its own number is paid here
				if (!(now - t >= 0 && now - t <= UNPAID_S)) { continue; }
				const cost = need[id] || 0;
				if (cost <= 0) { continue; }
				const peak = Math.max(adr, ...this.adrHist.filter((x) => x[0] >= t - 0.35).map((x) => x[1]));
				if (peak < 0.9 * cost) { continue; }                        // the bar could not pay it: the game ignored that press
				if (peak - adr < 0.6 * cost) { out = Math.max(0, out - cost); }
			}
			return out;
		}
		// the state the painter draws, or null (not fighting, nothing to say). adrRead / lifeRead: percent read from the screen or null.
		state(reader, now, adrRead, lifeRead) {
			if (!this.slots || !this.slots.length) { return null; }
			const rd = this.readSlots(reader, now);
			const fighting = rd && now - this.activity(reader, now) <= COMBAT_S;
			if (!fighting) {
				this.sticky = null; this.last = null;
				// 0.4.0: out-of-combat opener hint across Magic, Ranged, and Melee when adrenaline is full (>= FULL)
				this.opener = null;
				const st0 = rd ? (this.style || this.styleOf(rd.lit)) : null;
				if (rd && st0 && typeof adrRead === "number" && adrRead >= FULL) {
					const r = (id) => { const i = this.slotFor(id); return i >= 0 && rd.lit[i]; };
					if (st0 === "magic") {
						this.opener = r("natural_instinct") && r("greater_sunshine") ? "NI → Sunshine" : (r("greater_sunshine") ? "Sunshine" : null);
					} else if (st0 === "ranged") {
						this.opener = r("natural_instinct") && r("greater_deaths_swiftness") ? "NI → Death's Swiftness" : (r("greater_deaths_swiftness") ? "Death's Swiftness" : null);
					} else if (st0 === "melee") {
						this.opener = r("natural_instinct") && r("berserk") ? "NI → Berserk" : (r("berserk") ? "Berserk" : null);
					}
				}
				return null;
			}
			this.opener = null;
			// 0.4.20: while a bar is changing its set (ui.js hotBars: another number on this very picture, or one seen and not yet
			// read twice) the names in force on it are the other set's, and so is what is lit or cooling under them. Nothing is
			// DECIDED from that: the last answer stands for these looks (ui.js holds its outlines on that bar back meanwhile).
			// Not on the look of a change of style: flip() has just read that bar anew, and its answer is what stands after.
			if (this.hotBars && this.hotBars.length && this.last && this.flipT !== now) { return this.last; }
			const ls = reader.lastSweep > -1e8 ? reader.lastSweep : 0;
			const chanEnd = this.chan && this.chan.end > now ? this.chan.end : 0;
			const tg = Math.max(this.ticks.gcdEnd(now, ls), chanEnd);
			const due = tg > now ? tg : now;
			const lit = rd.lit, cool = rd.cool, style = this.styleOf(lit);
			if (!style) { return null; }
			const lst = PRIORITY[style], need = {}, needId = {};
			for (const e of lst) { if (!(e[0] in need)) { need[e[0]] = e[1]; needId[idOf(e[0])] = e[1]; } }
			// adrenaline: the bar's own reading (adren.js); a failed read keeps the last good one ADR_KEEP s, then 0. No guess from lit slots
			// (the tester's Felca replay: the guess made spenders look affordable)
			const readOk = typeof adrRead === "number" && Number.isFinite(adrRead);
			if (readOk) { this.adrGood = [adrRead, now]; }
			const kept = !readOk && this.adrGood && now - this.adrGood[1] <= ADR_KEEP;
			const adrUse = readOk ? adrRead : (kept ? this.adrGood[0] : 0);
			this.adrSrc = readOk ? "read" : (kept ? "kept" : "zero");      // 0.3.4: where the adrenaline came from (health line, decision log)
			const adr = this.unpaid(adrUse, now, needId);
			// = why_not: None = it may be press k; else the reason, in CRUOR's words
			const whyNot = (nm, k) => {
				const id = idOf(nm), i = this.slotFor(id);
				if (k === 0 && this.pressed[id] != null && now - this.pressed[id] < (HOLD_BOOK[id] || PRESS_HOLD_S)) { return `pressed ${(now - this.pressed[id]).toFixed(1)} s ago`; }
				const pk = this.parked[CR.family ? CR.family(id) : id];
				if (k === 0 && pk != null && pk > now) { return `not taken: left out ${(pk - now).toFixed(1)} s more`; }
				if (i < 0) { return "not named on the bar"; }
				if (cool[i]) { return "its countdown number shows"; }
				return lit[i] ? null : "its slot is dark";
			};
			const ready = (nm, k) => whyNot(nm, k) === null;
			const sup = this.superState(due);
			// 0.3.4, magic: Incite Fear / Exsanguinate (spells.js rules S1-S6). Tsunami's need = max(40, 100 - 12 x Glacial) (= CRUOR :801)
			let sr = null, needs = null;
			if (style === "magic" && CR.spellRules) {
				const sp = this.spells || {}, fired = this.tsunamiAt != null ? now - this.tsunamiAt : null;
				sr = CR.spellRules({ glacial: sp.glacial, tithe: sp.tithe, active: this.activeSpell(now), adr,
					tsunamiCd: fired != null ? Math.max(0, 60 - fired) : null, tsunamiFiredAgo: fired, glacialAge: sp.glacialRose ? now - sp.glacialRose : null,
					sunshineOn: !!(this.buffT && this.buffT.greater_sunshine > now) || (this.buffs || {}).greater_sunshine === true });
				needs = { Tsunami: sr.tsunamiNeed };
			}
			let names = pick(style, ready, adr, { n: 5, sup, needs });
			if (sr && sr.tsunamiFirst && ready("Tsunami", 0)) { const f = pick(style, ready, adr, { n: 5, sup, needs, first: "Tsunami" }); if (f.length) { names = f; } }
			// 0.4.0: 30s burst-window layer (magic.js windowLayer: Magic, Ranged, Melee) when switched on
			this.magic = null;
			let layerFirst = null, layerEx = [];
			if (this.magic2 && (CR.windowLayer || CR.magicLayer)) {
				const idsByStyle = {
					magic: ["greater_sunshine", "tsunami", "wspec", "asphyxiate", "wild_magic", "omnipower", "eof", "natural_instinct", "runic_charge",
						"greater_concentrated_blast", "dragon_breath", "combust", "corruption_blast", "greater_sonic_wave", "impact", "greater_chain", "magic_basic", "smoke_tendrils"],
					ranged: ["greater_deaths_swiftness", "natural_instinct", "imbue_shadows", "galeshot", "wspec", "eof", "deadshot", "snap_shot", "rapid_fire", "greater_ricochet", "shadow_tendrils", "snipe"],
					melee: ["berserk", "natural_instinct", "meteor_strike", "chaos_roar", "overpower", "wspec", "eof", "hurricane", "greater_flurry", "assault", "greater_fury", "dismember"],
				};
				const ids = idsByStyle[style] || [];
				const rdy = new Set(ids.filter((id) => ready(id.replace(/_/g, " "), 0)));
				for (const id of ids) { if (rdy.has(id)) { if (this.readySince[id] == null) { this.readySince[id] = now; } } else { delete this.readySince[id]; } }
				const left = (t) => (t ? Math.max(0, t - now) : 0);
				const cdOf = (id) => (this.coolT[id] != null ? left(this.coolT[id]) : (rdy.has(id) ? 0 : null));
				const stIn = {
					adr, ready: rdy,
					cd: { sunshine: cdOf("greater_sunshine"), ds: cdOf("greater_deaths_swiftness"), berserk: cdOf("berserk"), ni: cdOf("natural_instinct"), tsunami: cdOf("tsunami"), wspec: cdOf("wspec") },
					buff: {
						sunshine: left(this.buffT.greater_sunshine),
						ds: Math.max(left(this.buffT.greater_deaths_swiftness), sup.death_swiftness ? 5 : 0),
						berserk: left(this.buffT.berserk),
						ni: left(this.buffT.natural_instinct),
						tsunamiCrit: left(this.buffT.tsunami),
						instability: left(this.buffT.wspec),
						bbf: sup.bbf ? 5 : 0,
						might: this.mightFrom && now >= this.mightFrom ? left(this.buffT.might) : 0,
					},
					gconcLast: this.lastSeenId === "greater_concentrated_blast",
					combustLast: this.lastSeenId === "combust",
					glacial: (this.spells || {}).glacial,
					gconcReadyFor: this.readySince.greater_concentrated_blast != null ? now - this.readySince.greater_concentrated_blast : null,
					hp: typeof this.prevLife === "number" ? this.prevLife : null,
				};
				// 0.4.17: the buff bar as a second witness (buffs.js reads it about once a second). The timers above start only when a press
				// is seen by its countdown number, and the FSoA special never shows one: with Instability on his buff bar the layer no longer
				// asks for the special again, and a Sunshine or Tsunami cast the look missed still opens its window. A buff seen there
				// counts as on for BAR_ON_S: the icon alone does not say how long it has left. A buff NOT seen changes nothing (unknown).
				const bb = this.buffs || {};
				if (bb.greater_sunshine === true) { stIn.buff.sunshine = Math.max(stIn.buff.sunshine, BAR_ON_S); }
				if (bb.instability === true) { stIn.buff.instability = Math.max(stIn.buff.instability, BAR_ON_S); }
				if (bb.tsunami === true) { stIn.buff.tsunamiCrit = Math.max(stIn.buff.tsunamiCrit, BAR_ON_S); }
				const ml = CR.windowLayer ? CR.windowLayer(style, stIn) : (style === "magic" ? CR.magicLayer(stIn) : null);
				if (ml) {
					this.magic = ml;
					const nameOf = (id) => {
						if (id === "natural_instinct") { return "Natural instinct"; }
						const e = lst.find((x) => idOf(x[0]) === id);
						return e ? e[0] : id.replace(/_/g, " ");
					};
					// 0.4.17: the layer and pick() now count the same costs (the layer let the FSoA special through at 45 %, pick() then
					// asked for 50 and dropped it)
					const layerNeeds = Object.assign({ "Natural instinct": 100 },
						style === "magic" ? { "Weapon special": needFor("magic", "wspec"), "EoF special": needFor("magic", "eof") } : {}, needs || {});
					if (ml.exclude.length || ml.pick) {
						const ex = ml.exclude.map(nameOf);
						layerEx = ex; layerFirst = ml.pick ? nameOf(ml.pick) : null;
						let m = ml.pick ? pick(style, ready, adr, { n: 5, sup, needs: layerNeeds, first: nameOf(ml.pick), exclude: ex }) : [];
						if (!m.length) { m = pick(style, ready, adr, { n: 5, sup, needs: layerNeeds, exclude: ex }); }
						if (m.length) { names = m; }
					}
				}
			}
			if (!names.length) { return this.hold(now, due); }
			// the gold stays until pressed (or it can no longer be pressed). A press since it became gold also ends the hold: a basic or a
			// special shows no countdown number, so which one was pressed is not always known.
			// 0.3.5: the hold ends when the gold is seen pressed (its number), or on a press with no number when the gold is a basic or an
			// ability that shows none (Revolution's own basics no longer release a held ultimate)
			if (this.sticky) {
				const gid = idOf(this.sticky.name);
				if ((this.seen[gid] || -1e9) > this.sticky.t || ((isBasic(this.sticky.name) || NO_NUMBER_GOLD.has(gid)) && this.lastNoNumber > this.sticky.t)) { this.sticky = null; }
			}
			const sk = this.sticky;
			let heldSince = null;
			if (sk && sk.style === style && sk.name !== names[0]) {
				let held = [];
				if (ready(sk.name, 0) && adr >= (need[sk.name] || 0)) { held = pick(style, ready, adr, { n: 5, first: sk.name, sup, needs }); }
				if (held.length && rule7(sk.name, names[0], adr, need)) { held = []; }
				if (held.length) { names = held; heldSince = sk.t; }
			}
			// 0.3.8, wait to see the press go through: right after a press (a sweep), until PENDING_S, the gold stays where it was unless its own
			// number was seen (confirmed: it moves on at once) or another ability's number was (that press is what happened). 12-08: nothing
			// by PENDING_S = refused: it is left out PARK_S and the gold moves to the next pick (never restored). STAND-IN for a press that made
			// no sweep at all (SONET's run O3b, Impact): a gold still unpressed REFUSED_S + PENDING_S after it was due is taken as refused too.
			// Basics and no-number abilities are not waited for (they show no number; CRUOR's refused-press rule does not track basics either).
			// 12-08 HIS RULING ("Yes, ultimates skip it"): ultimates (ULTS: Greater Sunshine, Tsunami) are never dimmed, refused or parked, so
			// with Revolution ON the gold holds on Sunshine at a full bar (gate GR); test_magic.js section 3 checks both sides.
			let pending = false;
			const sg = this.sticky;
			const sgId = sg ? idOf(sg.name) : "";
			const sgGenericBasic = /^(magic|melee|ranged)_basic$/.test(sgId);
			const sgIsUlt = sg ? ((ULTS[style] || []).includes(sg.name) || sgId === "natural_instinct") : false;
			if (this.magic2 && style === "magic" && sg && sg.style === style && !sgGenericBasic && !NO_NUMBER_GOLD.has(sgId) && !sgIsUlt) {
				const gid = sgId, fam = CR.family ? CR.family(gid) : gid;
				let refused = null;
				if (ls > sg.t && ls > this.refusedLs) {
					const confirmed = (this.seen[gid] || -1e9) >= ls - 0.2, other = Object.entries(this.seen).some(([k, t]) => k !== gid && t >= ls - 0.2);
					if (!confirmed && !other) {
						if (now - ls < PENDING_S) {
							const keep = pick(style, (nm, k) => (k === 0 && nm === sg.name) || ready(nm, k), adr, { n: 5, first: sg.name, sup, needs });
							if (keep.length) { names = keep; pending = true; }
						} else { refused = "sweep, no number"; this.refusedLs = ls; }
					}
				} else if (ls <= sg.t && names[0] === sg.name && now > Math.max(sg.t, this.ticks.gcdEnd(sg.t, ls), this.chan ? this.chan.end : 0) + REFUSED_S + PENDING_S) {
					refused = "no sweep";
				}
				if (refused) {
					this.parked[fam] = now + PARK_S;
					this.refusedLast = { id: fam, t: now, why: refused };
					this.sticky = null; this.cand = null;
					const ex = layerEx.concat([sg.name]);
					let m = layerFirst && layerFirst !== sg.name ? pick(style, ready, adr, { n: 5, sup, needs, first: layerFirst, exclude: ex }) : [];
					if (!m.length) { m = pick(style, ready, adr, { n: 5, sup, needs, exclude: ex }); }
					if (!m.length) { return this.hold(now, due); }
					names = m;
					this.sticky = { style, name: names[0], t: now };
				}
			}
			// his ruling: the gold moves only after the new pick has held GOLD_HOLD_S, unless the old gold was pressed or cannot be pressed
			const shown = this.sticky && this.sticky.style === style ? this.sticky.name : null;
			if (shown && names[0] !== shown && ready(shown, 0) && adr >= (need[shown] || 0)) {
				if (!this.cand || this.cand.name !== names[0]) { this.cand = { name: names[0], t: now }; }
				if (now - this.cand.t < GOLD_HOLD_S) { const keep = pick(style, ready, adr, { n: 5, first: shown, sup, needs }); if (keep.length) { names = keep; } }
			}
			if (names[0] === shown) { this.cand = null; }
			if (!sk || sk.style !== style || sk.name !== names[0]) { this.sticky = { style, name: names[0], t: now }; }
			const ults = ULTS[style] || [];
			const altN = pick(style, ready, adr, { n: 1, sup, needs, exclude: ults.includes(names[0]) ? ults.slice() : [names[0]] })[0] || null;
			const stepOf = (nm, i) => {
				const id = idOf(nm), si = this.slotFor(id), s = si >= 0 ? this.slots[si] : null, a = CR.ability(id);
				return { name: a ? CR.abilityName(a, this.lang()) : nm, cname: nm, kind: "ab", ab: id, bar: s ? s.bar : null, col: s ? s.col : null, rect: s ? s.rect : null, key: s ? s.key : "", pic: s ? s.pic : null,
					icon: a && a.icon ? `icons/${a.icon}` : null, fire: due + i * GCD, gear: null, tag: id === "wspec" || id === "eof" ? CR.specLabel({ kind: id }) : null, ult: ults.includes(nm) };
			};
			const steps = names.map(stepOf), alt = altN ? stepOf(altN, 0) : null;
			const extras = this.extras(style, names, lifeRead, ready);
			// 0.3.8: the layer's Runic Charge choice replaces CRUOR's rule (a blue ring on Runic Charge, with what it goes before)
			if (this.magic && this.magic.rc && this.magic.rc.with) {
				const ri = this.slotFor("runic_charge");
				for (let k = extras.length - 1; k >= 0; k--) { if (extras[k].why && /empowers/.test(extras[k].why)) { extras.splice(k, 1); } }
				if (ri >= 0 && this.slots[ri].ab && ready("runic charge", 0)) { extras.push({ name: CR.abilityName(CR.ability("runic_charge"), this.lang()), rect: this.slots[ri].rect, why: this.magic.rc.why }); }
			}
			// the spell swap mark: an ember ring on the bar slot holding that spell (off the gold row); none on the bar -> the card says it
			const swaps = [];
			let spellNote = null;
			if (sr && sr.mark) {
				const si = this.slotFor(sr.mark);
				if (si >= 0 && this.slots[si].ab === sr.mark) { swaps.push({ name: sr.mark, rect: this.slots[si].rect, why: sr.rule }); } else { spellNote = sr.mark; }
			}
			this.spellNow = sr ? { glacial: (this.spells || {}).glacial ?? null, tithe: (this.spells || {}).tithe ?? null, active_spell: this.activeSpell(now), swap_mark: sr.mark, rule: sr.rule } : null;
			this.decision(style, names, adr, due, now, heldSince, whyNot);
			const sname = { magic: "Magic", ranged: "Ranged", melee: "Melee" }[style];   // ui.js puts the words in the player's language
			this.last = { active: true, mode: "predict", plan: "Predict", title: sname, idx: 0, n: 0,
				style, steps, alt: alt && steps[0].ult ? { name: alt.name, rect: alt.rect } : null, swaps, spellNote, extras, tick_epoch: due, adr, adrRead: readOk,
				life: typeof lifeRead === "number" ? lifeRead : null, channel: chanEnd > now ? chanEnd : null,
				pending, refused: this.refusedLast && now - this.refusedLast.t < PARK_S && this.parked[this.refusedLast.id] > now ? this.refusedLast.id : null, magicWhy: this.magic ? this.magic.why : null, nextHint: this.magic ? this.magic.hint : null, buffs: this.buffsNow(now) };
			this.lastOk = now;
			return this.last;
		}
		// = CRUOR's extras: a defensive at <= 50 % life, food and Immortality at <= 30 %, Vital Drain with a big hit, Runic Charge before
		// Dragon Breath (or Greater Sonic Wave on the way to an ultimate). Each only when its slot is on a marked bar and lit.
		extras(style, names, hp, ready) {
			const out = [], gold = names[0] || "";
			const add = (id, why) => { const i = this.slotFor(id); if (i >= 0 && this.slots[i].ab === id && ready(id.replace(/_/g, " "), 0)) { out.push({ name: CR.ability(id) ? CR.abilityName(CR.ability(id), this.lang()) : id, rect: this.slots[i].rect, why }); return true; } return false; };
			if (typeof hp === "number" && hp <= HP_GUARD) { for (const id of DEF_ORDER[style] || DEF_ORDER.melee) { if (add(id, `life points ${Math.round(hp)} %`)) { break; } } }
			if (typeof hp === "number" && hp <= HP_FOOD) { add("eat_food", `life points ${Math.round(hp)} %`); add("immortality", `life points ${Math.round(hp)} %`); }
			if (BIG_HITS.has(gold.toLowerCase())) { add("vital_drain", `lifesteal on ${gold}`); }
			if (style === "magic" && RUNIC_ON.has(gold.toLowerCase())) {
				const ultNext = names.slice(1, 3).some((p) => RUNIC_ULTS.has(String(p).toLowerCase()));
				if (gold.toLowerCase() === "dragon breath" || ultNext) { add("runic_charge", `empowers ${gold}`); }
			}
			return out;
		}
		// = _decision_log: one line per gold change, with the first three entries above it in his order and why each was passed over
		decision(style, names, adr, due, now, heldSince, whyNot) {
			const key = style + "|" + names[0];
			if (key === this.decKey) { return; }
			this.decKey = key;
			const passed = [];
			for (const e of PRIORITY[style] || []) {
				if (e[0] === names[0]) { break; }                        // 0.3.4: every entry above the gold (CRUOR keeps the first 3)
				const nd = Number(e[1]);
				let why = adr < nd ? `bar ${Math.round(adr)} < ${Math.round(nd)}` : whyNot(e[0], 0);
				if (why == null && e[2] && !wantOk(Object.assign(blankSup(), this.superState(due)), e[2], (x) => whyNot(x, 0) == null, adr, new Set(), 0)) { why = `condition ${e[2]}`; }
				passed.push({ name: e[0], why: why || "its pay-off cannot come right after it" });
			}
			const rec = { t: Math.round(now * 1000) / 1000, at: clock(now) + "." + pad2(Math.floor((now % 1) * 1000), 3), style, adr: Math.round(adr * 10) / 10, gold: names[0],
				why: heldSince ? `held: gold since ${clock(heldSince)}` : "the first allowed in his order", due_in_s: Math.round((due - now) * 100) / 100,
				next: names.slice(1, 5), passed, necklace: null, effects_on: {}, adr_src: this.adrSrc || "zero" };
			if (this.spellNow) { Object.assign(rec, this.spellNow); }
			if (this.onDecision) { this.onDecision(rec); }
		}
		// a moment with nothing ready keeps the last marks HOLD_S (CRUOR's _loop), due when the global cooldown ends
		// the self-buff timeline now: [{ id, left }] of what is up (0.3.8, from confirmed presses)
		buffsNow(now) {
			const out = [];
			for (const id of ["greater_sunshine", "greater_deaths_swiftness", "berserk", "natural_instinct", "tsunami", "wspec", "might"]) {
				const t = this.buffT[id];
				if (t && t > now && (id !== "might" || (this.mightFrom && now >= this.mightFrom))) { out.push({ id, left: Math.round(t - now) }); }
			}
			const sp = this.spells || {};
			if (typeof sp.glacial === "number" && sp.glacial > 0) { out.push({ id: "glacial", stacks: sp.glacial }); }
			if (typeof sp.tithe === "number" && sp.tithe > 0) { out.push({ id: "tithe", stacks: sp.tithe }); }
			return out;
		}
		hold(now, due) {
			if (this.last && now - this.lastOk < HOLD_S) {
				return due == null ? this.last : Object.assign({}, this.last, { tick_epoch: due, steps: this.last.steps.map((x, i) => Object.assign({}, x, { fire: due + i * GCD })) });
			}
			this.last = null; this.sticky = null;
			return null;
		}
	};
})();
