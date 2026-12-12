"use strict";
// ui.js - the menu in the Alt1 window (Play, Rotations, My bars, Look, Help) and the loop that follows the player.
// Rotations are entered the way Rotation Master does it: a rotation has parts, a part is a bar of tiles, tiles come from a palette of
// ability pictures or from the Share box (Import / Export rotation / Export part / Clear). The Share box also reads plain names and
// the Combat Recorder's text.
(function () {
	const CR = (window.CR = window.CR || {});
	const st = CR.store, A = CR.A, P = CR.paint, B = CR.bars, T = (s, ...a) => CR.t(s, ...a);
	const $ = (id) => document.getElementById(id);
	const STYLES = [["all", "All"], ["magic", "Magic"], ["ranged", "Ranged"], ["melee", "Melee"], ["other", "Other"], ["custom", "Mine"]];

	function h(tag, attrs, ...kids) {
		const e = document.createElement(tag);
		for (const [k, v] of Object.entries(attrs || {})) {
			if (v == null || v === false) { continue; }
			if (k === "class") { e.className = v; }
			else if (k === "text") { e.textContent = v; }
			else if (k.slice(0, 2) === "on") { e.addEventListener(k.slice(2), v); }
			else if (k === "value") { e.value = v; }
			else if (k === "checked" || k === "disabled" || k === "selected") { e[k] = !!v; }
			else { e.setAttribute(k, v === true ? "" : v); }
		}
		for (const c of kids.flat(3)) { if (c != null && c !== false) { e.append(c.nodeType ? c : document.createTextNode(String(c))); } }
		return e;
	}
	const btn = (label, fn, cls, title) => h("button", { class: cls || "", onclick: fn, title: title || null }, label);
	const lang = () => st.lang();
	const abName = (a) => CR.abilityName(a, lang());

	// ---- following ----------------------------------------------------------------------------------------------------------------------
	const reader = new CR.Reader();
	// predict mode (0.2.0): with no rotation followed, the same looks feed CR.Predictor (gold = best next ability, purple = the other choice)
	const predictor = new CR.Predictor({ lang: () => lang(), onDecision: (rec) => logDecision(rec), onFile: (bi, c, style, id, clear) => fileSlot(bi, c, style, id, clear) });
	const adren = new CR.Adren();                                // 0.2.1: the adrenaline bar, found near the marked bars
	const life = new CR.Life();                                  // 0.3.0: the life bar (the blue rings), found the same way
	const buffs = CR.Buffs ? new CR.Buffs() : null;             // 0.3.1: the buff bar (Balance by Force, Death's Swiftness), once a second
	const stacks = CR.Stacks ? new CR.Stacks() : null;          // 0.3.4: Glacial Embrace stacks, inside the buff bar buffs.js found
	let spellToast = null, watchKey = "", namedSeen = -1, namedDrawn = -1e9, forgetAsk = false, deleteAsk = false, newProfile = "";
	let adrT = -1e9, adrV = null, lifeV = null;
	let predictBars = "";
	// 0.3.0: the action bar as the screen shows it. hud = what hud.js found; liveBars = the bars predict reads when the marked ones do not
	// match the screen (another account's interface, a moved bar); hudMsg = what the panel says about it.
	let hud = null, hudT = -1e9, hudNextT = -1e9, hudEverMatched = false, hudMiss = 0, liveBars = null, hudMsg = "";
	// 0.4.20: a marked bar that shows another SET than the one its tags were made on (st.away, see "bar sets" below) holds what the
	// icon reader named there; its slots' keys stay, its tags and slot pictures do not apply
	let effBase = null, effAway = null, effOut = null;
	const barsNow = () => {
		const base = liveBars || st.data.bars, aw = st.away;
		if (!aw || (liveBars && liveBars.mode !== "moved")) { return base; }
		if (base !== effBase || aw !== effAway) {
			effBase = base; effAway = aw;
			effOut = base.map((b, i) => (aw[i] ? Object.assign({}, b, { away: aw[i].set, slots: b.slots.map((x, c) => ({ ab: aw[i].abs[c] || null, key: x.key || "", pic: null })) }) : b));
			if (base.foundAt) { effOut.foundAt = base.foundAt; effOut.mode = base.mode; }
		}
		return effOut;
	};
	const readerBarsOf = (bars) => bars.map((b) => ({ x: b.x, y: b.y, size: b.size, pitch: b.pitch, count: b.slots.length, watch: b.slots.map((x) => (!x.ab ? 0 : (x.ab === "wspec" || x.ab === "eof" ? 2 : 1))) }));
	// the abilities on one bar of a whole-window picture, by CRUOR's icon reader (icons.js); a slot not recognised stays empty
	function recogniseBar(b, img) {
		if (!CR.icons || !CR.icons.has()) { return null; }
		const px = (x, y) => { if (x < 0 || y < 0 || x >= img.width || y >= img.height) { return null; } const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
		return b.slots.map((_x, c) => { const r = CR.slotRect(b, c); return CR.icons.matchSlot(px, r[0], r[1], r[2]).id; });
	}
	// = CRUOR's auto slot map: what the icon reader settled per slot, kept in this app's own storage (the marked bars are never changed)
	// 0.3.7: one map per account profile (store.js "accounts"): cruor.friends.auto.<profile>
	const autoKey = () => st.profileKey("auto");
	const barKey = (b) => `${Math.round(b.x)},${Math.round(b.y)},${b.size}`;
	// 0.3.5 (the GR replay: the found bar sat 1 px lower than on the day its names were stored, and they were lost): a stored bar within
	// 3 px and of the same icon size is the same bar
	function nearKey(a, b) {
		const exact = barKey(b);
		if (a[exact]) { return exact; }
		for (const k of Object.keys(a)) { const [x, y, sz] = k.split(",").map(Number); if (sz === b.size && Math.abs(x - b.x) <= 3 && Math.abs(y - b.y) <= 3) { return k; } }
		return exact;
	}
	function autoMap() { try { const a = JSON.parse(localStorage.getItem(autoKey()) || "{}"); return a && typeof a === "object" && !Array.isArray(a) ? a : {}; } catch (e) { return {}; } }
	// 0.3.4 (SONET's live run: a weapon-linked bar flipped and the slots of the old preset came back): kept per bar AND per combat style,
	// as CRUOR's own auto map keeps a map per style. a[bar][style][col] = id
	function fileSlot(bi, c, style, id, clear) {
		const b = barsNow()[bi];
		if (!b) { return; }
		// 0.4.20: kept per set (barsets.js). Only while every look for the last 3.2 s showed that set's own number on the bar: the
		// planner names a slot from a picture it took up to 3 s ago, and while the tracker merely HOLDS a number it can no longer
		// read, that picture may be another set's (the review of 12-10: a magic ability filed under the ranged set).
		if (b.away != null) { if (sets && sets.okFor(bi, CR.now()) >= 3.2 && sets.note(bi, c, id, clear)) { applyAway(); } return; }
		const a = autoMap(), k = nearKey(a, b), st = style || "_";
		a[k] = a[k] && typeof a[k] === "object" ? a[k] : {};
		a[k][st] = a[k][st] && typeof a[k][st] === "object" ? a[k][st] : {};
		if (clear) { if (a[k][st][c] == null) { return; } delete a[k][st][c]; try { localStorage.setItem(autoKey(), JSON.stringify(a)); } catch (e) { /* not kept */ } return; }
		if (a[k][st][c] === id) { return; }                               // 0.3.5: nothing new, nothing written (SONET saw idle writes)
		for (const col of Object.keys(a[k][st])) { if (a[k][st][col] === id) { delete a[k][st][col]; } }
		a[k][st][c] = id;
		try { localStorage.setItem(autoKey(), JSON.stringify(a)); } catch (e) { /* storage full: kept for this session only */ }
	}
	// what the icon reader settled on these bars, per style: { barIndex: { style: [ids by col] } } for the predictor
	function autoFor(bars) {
		const a = autoMap(), out = {};
		bars.forEach((b, i) => {
			if (b.away != null) { return; }                                  // 0.4.20: another set is up: the home set's names do not apply
			const m = a[nearKey(a, b)];
			if (!m || typeof m !== "object") { return; }
			out[i] = {};
			for (const [st, cols] of Object.entries(m)) { if (cols && typeof cols === "object") { out[i][st] = b.slots.map((_x, c) => cols[c] || null); } }
		});
		return out;
	}
	// is the action bar where the marked bars say? At predict's start and every 10 s: one picture of the whole game window
	// 0.4.22: tooltip occlusion guard — if marked bars already matched or a hover tooltip covers the bars, do not abandon marked mode on
	// a single occluded frame (prevents tooltips covering the life bar from hijacking liveBars to a red 3D object for 10 s).
	function checkHud(now) {
		if (now < hudNextT) { return; }
		hudT = now; hudNextT = now + 10;
		const sz = A.size();
		const img = sz.w ? A.capture(0, 0, sz.w, sz.h) : null;
		if (!img) { return; }
		const px = (x, y) => { const i = (y * img.width + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
		const ks = Array.from(new Set([st.data.bars.length ? st.data.bars[0].size / 34 : 1, 1]));
		hud = CR.findHud(px, img.width, img.height, ks, st.data.bars);           // 0.4.2: the marked bars' own spot first
		if (!hud) { hudMsg = liveBars ? liveBars.mode : "none"; if (!liveBars && hudEverMatched) { hudNextT = now + 1.5; } return; }
		if (CR.hudMatches(st.data.bars, hud)) { hudEverMatched = true; hudMiss = 0; if (liveBars) { liveBars = null; predictBars = ""; } hudMsg = ""; return; }
		if (!liveBars && (hudEverMatched || (reader.anyOccluded && reader.anyOccluded()))) {
			if (reader.anyOccluded && reader.anyOccluded()) { hudNextT = now + 1.5; return; }
			if (hudMiss < 1) { hudMiss++; hudNextT = now + 1.5; return; }
		}
		if (liveBars && liveBars.foundAt === `${hud.main.x},${hud.main.y}`) { hudMsg = liveBars.mode; if (hudMsg === "found") { hudNextT = now + 2.5; } return; }
		// 0.3.4 (SONET's live run: her marked bars sit 45 px above the real ones since her chat box was resized): when the marked bars are
		// the screen's bars moved by one offset, they are used moved (every bar, every slot as she set it); else the found bars, read by
		// picture. Either way the predictor keeps reading every slot by picture every 3 s, as in marked mode.
		const near = st.data.bars.filter((b) => Math.abs(b.size - hud.main.size) <= 3 && Math.abs(b.pitch - hud.main.pitch) <= 1.5 && b.slots.length === hud.main.slots.length)
			.sort((a, b) => Math.abs(a.y - hud.main.y) - Math.abs(b.y - hud.main.y))[0];
		let bars;
		if (near && Math.abs(hud.main.x - near.x) <= 200 && Math.abs(hud.main.y - near.y) <= 200) {
			const dx = hud.main.x - Math.round(near.x), dy = hud.main.y - Math.round(near.y);
			bars = st.data.bars.map((b) => Object.assign({}, b, { x: b.x + dx, y: b.y + dy, slots: b.slots.map((x) => Object.assign({}, x)) }));
			hudMsg = "moved";
		} else {
			bars = [hud.main].concat(hud.upper);
			bars.forEach((b) => { const abs = recogniseBar(b, img) || []; b.slots.forEach((x, c) => { x.ab = abs[c] || null; }); });
			hudMsg = "found";
			hudNextT = now + 2.5;
		}
		hudMiss = 0;
		bars.foundAt = `${hud.main.x},${hud.main.y}`; bars.mode = hudMsg;
		liveBars = bars; predictBars = "";
	}
	// CRUOR's decision log (logs/predict_decisions_YYYYMMDD.jsonl): one line per gold change, kept in this app's own storage
	const DEC_KEY = "cruor.friends.decisions", DEC_MAX = 2000;
	let decLines = null;
	function decisions() {
		if (!decLines) { try { decLines = JSON.parse(localStorage.getItem(DEC_KEY) || "[]"); if (!Array.isArray(decLines)) { decLines = []; } } catch (e) { decLines = []; } }
		return decLines;
	}
	function logDecision(rec) {
		const d = decisions();
		d.push(JSON.stringify(rec));
		while (d.length > DEC_MAX) { d.shift(); }
		try { localStorage.setItem(DEC_KEY, JSON.stringify(d)); } catch (e) { /* storage full: the log is kept in memory only */ }
	}
	const predictOn = () => st.data.look.predict !== false && st.data.bars.length > 0 && A.has();
	// 0.4.9 (his ask 12-08: "predict should run this in a loop"): the rotation Predict runs, or null = the planner (best next ability).
	// look.predictRot: "auto" = his Felca endgame rotation on a magic / Felca profile, else the planner; "" = always the planner; a name = that rotation.
	const ROT_LOOP = "Sample - Magic: Felca endgame 1-min (loop)";
	// 0.4.21 (his ask 12-10: "update the ... predict ... or use that rotation i've attached"): the ranged loop from his picture
	const ROT_LOOP_RANGED = "Sample - Ranged: dark bow loop";
	function predictRot() {
		const v = st.data.look.predictRot;
		if (v === "") { return null; }
		let rot = null;
		if (v && v !== "auto") { rot = st.data.combos[v] ? v : null; }
		else {
			const magic = predictor.style === "magic" || /felca/i.test(st.profileName(st.profileId) || "");
			if (magic) { rot = st.data.combos[ROT_LOOP] ? ROT_LOOP : null; }
			// (only on the bars as marked: where the screen shows them elsewhere the planner reads the FOUND bars, the loop could not)
			else if (predictor.style === "ranged" && !liveBars) { rot = st.data.combos[ROT_LOOP_RANGED] ? ROT_LOOP_RANGED : null; }
		}
		return rot && loopFits(rot) ? rot : null;                           // 0.4.20: on another bar set, only where its abilities are
	}
	// ---- 0.4.20: bar sets (barsets.js) --------------------------------------------------------------------------------------------
	// His report 12-09: on bar set 15 the loop kept outlining the slots of set 3 ("it should have the same recognition of when i swap to
	// ranged ... reload nothing"). Every marked bar's set number is read on each look (it rides in the reader's own capture). A bar on
	// another set than the one its tags were made on is read by its pictures instead: st.away[bar] = { set, abs }, honoured by
	// CR.slotOf, st.abilityAt, st.readerBars and barsNow(). Predict's loop keeps running there when its abilities are found; else it
	// steps aside for the planner and comes back by itself. A bar whose number cannot be read behaves exactly as before 0.4.20.
	// (The independent review of 12-09 shaped the rest: nothing STARTS OVER on a set change. The planner renames the bar in place and
	// keeps the fight it has seen; the reader takes the change for no press; the loop keeps its lap while it is aside.)
	const canName = (id) => !!(CR.icons && CR.icons.canName && CR.icons.canName(id));
	const NO_PEEK = { any: false, first: false, bars: [] };
	// the home a bar has learned (or lost) is kept with the bar; true = the bar changed
	function syncHome(i, set) {
		const b = st.data.bars[i];
		if (!b) { return false; }
		if (set == null) { if (b.set == null) { return false; } delete b.set; return true; }
		if (b.set === set) { return false; }
		b.set = set;
		return true;
	}
	const sets = CR.BarSets && CR.icons && CR.icons.barNumber ? new CR.BarSets({
		number: (b) => { const g = setsGeo(), bi = g ? g.indexOf(b) : -1; if (bi >= 0 && reader.isBarOccluded && reader.isBarOccluded(bi)) { return null; } return CR.icons.barNumber((x, y) => reader.px(x, y), b); },
		// (matchAny = every picture, also the two Glacies learned itself, Runic Charge and Smoke Tendrils: on another set the hand
		// tag for them does not apply. Measured 12-09 on 4,032 slot reads of his two recordings: never a name lost, changed or misplaced.)
		name: (b, c) => { if (!CR.icons.has()) { return null; } const r = CR.slotRect(b, c); return (CR.icons.matchAny || CR.icons.matchSlot)((x, y) => reader.px(x, y), r[0], r[1], r[2]).id; },
		canName, family: (id) => CR.family(id),
		load: () => { try { return JSON.parse(localStorage.getItem(st.profileKey("sets")) || "{}"); } catch (e) { return {}; } },
		save: (m) => { try { localStorage.setItem(st.profileKey("sets"), JSON.stringify(m)); } catch (e) { /* kept for this session only */ } },
	}) : null;
	let setsSig = "", awayWas = {}, peekPix = null, peekRes = NO_PEEK;
	let setsResetT = -1e9;                                   // when the tracker last started over (the outlines wait a moment for its first look)
	// the bars that are changing their set right now: another number on the newest picture, or seen and not yet read twice
	function hotBars(ch) { if (!sets) { return []; } const out = []; st.data.bars.forEach((_b, i) => { if (ch.bars.includes(i) || sets.unsettledAt(i)) { out.push(i); } }); return out; }
	// which marked bar is the style bar: the one with the most combat abilities among the player's own tags (the planner's own rule,
	// asked of the TAGS, so that a set with nothing combat on it cannot move it)
	function styleBar() {
		const P0 = CR.predictCore && CR.predictCore.PRIORITY;
		if (!P0 || (liveBars && liveBars.mode !== "moved")) { return null; }
		let best = -1, bestN = 0;
		st.data.bars.forEach((b, i) => { const k = b.slots.filter((x) => { const a = x.ab && CR.ability(x.ab); return a && P0[a.style]; }).length; if (k > bestN) { bestN = k; best = i; } });
		return best >= 0 ? best : null;
	}
	let asideNow = false;                                    // Predict's loop stepped aside on this look: the planner takes the reader over as it is
	let otherStyle = null;                                   // 0.4.21: { style, n }: looks in a row whose style bar votes another style while the loop runs
	// where the screen has the marked bars: as marked, or moved as one (checkHud); bars only FOUND on screen are not the marked ones
	const setsGeo = () => (!liveBars ? st.data.bars : (liveBars.mode === "moved" && liveBars.length === st.data.bars.length ? liveBars : null));
	// nothing on screen is being read (the look loop stopped, another account was picked, a bar was edited): the marked tags count
	// (The planner then starts over on the bars as they are: it may still hold the names of a set that was up before.)
	function setsRest() { st.away = null; awayWas = {}; setsSig = ""; peekPix = null; peekRes = NO_PEEK; predictBars = ""; watchKey = ""; }
	// Right after a look's picture (the reader itself asks, see wire()): does it show another set number on a bar than the one in
	// force (any; which bars), and is that the number's first sighting (first)? Asked once a picture.
	function setsPeek() {
		if (!sets || !reader.pix || !setsSig) { return NO_PEEK; }
		if (peekPix !== reader.pix) { peekPix = reader.pix; const g = setsGeo(); peekRes = g ? sets.peek(g, reader.lastOk) : NO_PEEK; }
		return peekRes;
	}
	// Every ability of the rotation that the MARKED bars hold, and that a picture can name, must be found on the bars as they are now.
	// (What only a hand tag knows is not asked for: a weapon's special has no picture at all, and Runic Charge and Smoke Tendrils
	// are named on another set when their own learned picture reads, without the loop waiting for them.)
	function loopFits(name) {
		if (!st.away) { return true; }
		// a bar that arrived a moment ago is still being read (a few looks): nothing is started on half its names
		if (sets && sets.settling()) { return false; }
		const combo = st.data.combos[name];
		if (!combo) { return false; }
		const seen = new Set();
		for (const p of combo.parts) {
			for (const x of p.steps) {
				const id = x.kind === "ab" ? x.ab : (x.kind === "wspec" || x.kind === "eof" ? x.kind : null);
				if (!id || seen.has(id)) { continue; }
				seen.add(id);
				if (!canName(id) || !CR.slotOf(id, true)) { continue; }
				if (!CR.slotOf(id)) { return false; }
			}
		}
		return true;
	}
	// which slots may name a press, by the names in force now (the same rule as reader.setBars), without starting the reader over
	function watchNow() { reader.setWatch(CR.Reader.flagsOf(st.readerBars())); }
	function applyAway() {
		const ov = {}, now = {};
		let any = false;
		if (sets) { st.data.bars.forEach((_b, i) => { const a = sets.away(i); if (a) { ov[i] = a; now[i] = a.set; any = true; } }); }
		st.away = any ? ov : null;
		const moved = [];                                               // the bars that went away, came home, or changed their away set
		st.data.bars.forEach((_b, i) => { if ((awayWas[i] || 0) !== (now[i] || 0)) { moved.push(i); } });
		awayWas = now;
		if (!brain) { return; }
		if (!brain.following && predictOn() && predictBars !== "" && !(liveBars && liveBars.mode !== "moved")) {
			// The planner is running on these very bars. The bars that changed take their names IN PLACE (predict.js renameBar): no
			// start over, so the fight it has seen stays and the reader goes on. Then the names the tracker read since (an arriving
			// bar is read over a few looks; an icon dimmed a moment ago).
			const bars = barsNow(), auto = moved.length ? autoFor(bars) : {};
			for (const i of moved) { if (bars[i]) { predictor.renameBar(i, bars[i].slots, auto[i] || null); } }
			let named = false;
			// (only for a bar whose newest picture shows its own number: one whose number is merely held may be showing another set)
			for (const k of Object.keys(ov)) { if (sets.okAt(Number(k))) { ov[k].abs.forEach((id, c) => { if (id && predictor.nameSlot(Number(k), c, id)) { named = true; } }); } }
			if (moved.length || named) { watchKey = ""; }
		}
		if (brain.following) {
			watchNow();
			// Predict's loop goes on only where its abilities are; else it steps ASIDE (its lap and what it knows of the casts are
			// kept) and the planner takes over on this very look (loop() below). It comes back by itself, at loop()'s top, once they
			// are found. While an arriving bar is still being read the loop is left as it is (the names kept from the last visit
			// are in force), so a set it fits never interrupts it.
			if (brain.viaPredict && !(sets && sets.settling()) && !predictRot()) { brain.pause(); asideNow = true; }
		}
	}
	function setsTick(now) {
		if (!sets) { return; }
		const sig = st.profileId + "|" + JSON.stringify(st.data.bars.map((b) => [b.x, b.y, b.size, b.pitch, b.slots.map((x) => x.ab || 0)]));
		if (sig !== setsSig) { setsSig = sig; sets.reset(st.data.bars); setsResetT = now; peekPix = null; peekRes = NO_PEEK; applyAway(); }
		// (a picture is fresh while it is the last look's own: looks may come a second apart on a slow capture)
		const period = Math.max(55, Math.min(1000, A.interval())) / 1000;
		const fresh = !!reader.pix && now >= reader.lastOk && now - reader.lastOk <= Math.max(0.5, 2.5 * period);
		const r = sets.update(now, setsGeo(), { read: fresh, planner: !brain.following && predictOn(), stamp: reader.lastOk });
		// the home each bar has learned is kept with the bar (also after an Edit that left the bar as it was)
		let dirty = false;
		st.data.bars.forEach((_b, i) => { if (syncHome(i, sets.homeOf(i))) { dirty = true; } });
		if (dirty) { st.save(); }
		if (r.sets || r.names) { applyAway(); }
	}
	// While a bar is changing its set (another number on this picture, or seen and not yet read twice) the names in force on it are
	// the other set's: its outlines wait (about a quarter second) rather than sit on wrong slots. The strip stays.
	// (And at a start, until the bars' numbers have been looked at once: a quarter second at most, one look where they cannot be read.)
	function setsHold(state, ch) {
		if (!state || !sets || !setsSig) { return state; }
		const cold = !sets.ready() && !!setsGeo() && CR.now() - setsResetT < 0.6;   // (no picture at all: after that moment, as before 0.4.20)
		if (!(cold || ch.any || sets.unsettled())) { return state; }
		const hot = st.data.bars.map((_b, i) => cold || ch.bars.includes(i) || sets.unsettledAt(i));
		const onHot = (r) => { if (!r) { return false; } const b = CR.barAt(r[0] + 2, r[1] + 2), i = b ? st.data.bars.indexOf(b) : -1; return i >= 0 && hot[i]; };
		const strip = (x) => (x && onHot(x.rect) ? Object.assign({}, x, { rect: null }) : x);
		return Object.assign({}, state, { steps: (state.steps || []).map(strip), alt: strip(state.alt),
			extras: (state.extras || []).filter((x) => !onHot(x.rect)), swaps: (state.swaps || []).filter((x) => !onHot(x.rect)) });
	}
	let brain = null, loopT = null, tab = "play", playSet = null, playPart = 0, flash = "";
	function wire() {
		brain = new CR.Brain({ slotOf: CR.slotOf, lang, cooling: (ab) => strictCool(ab), cdSec: (ab) => strictSec(ab) });
		reader.changing = () => setsPeek().first;                          // 0.4.20: a set change is no press (reader.js)
		reader.onSweep = (ts) => { brain.onSweep(ts); predictor.onSweep(ts); };
		reader.onIdent = (ts, slot) => {
			// 0.4.20 (the review of 12-10): a number that shows on a bar which is changing its set right now names nothing: the
			// names in force there are the other set's (a press on slot 3 of set 15 was booked as set 3's slot 3)
			const hot = !!slot && hotBars(setsPeek()).includes(slot.bar);
			const ab = slot && !hot ? st.abilityAt(slot.bar, slot.col) : null;
			brain.onIdent(ts, ab, !!slot);
			const pb = slot && !hot && !brain.following ? predictor.slots.find((x) => x.bar === slot.bar && x.col === slot.col) : null;
			predictor.onIdent(ts, pb ? pb.ab : ab, !!slot);                    // predict: what sits on that slot now (the bar may have flipped)
		};
		CR.debug = { reader, brain, predictor, life, adren, hud: () => ({ hud, liveBars, hudMsg }), decisions, profiles: { fileSlot, autoMap, switchProfile }, sets, barsNow: () => barsNow() };                        // for the Help tab's report (and for tests)
	}
	function loop() {
		loopT = null;
		// 0.4.9: "auto" learns the bar's style from the planner's first looks; once it is magic, Predict hands over to the loop
		// (loopT is held for that call so follow() does not start a second look loop from inside this one)
		if (brain.following || predictOn()) { setsTick(CR.now()); }         // 0.4.20: which set each bar shows (the last look's picture)
		if (!brain.following && predictOn() && predictRot()) { loopT = -1; startPredict(); loopT = null; }
		// Keep looking until the last press has been named (the look for its number ends up to 0.9 s after the bar went dark): without
		// this, the last press of a rotation that does not start over was never checked, and a wrong one counted as right.
		const predicting = !brain.following && predictOn();
		if (!brain.following && !reader.pending && !predicting) { setsRest(); P.setState(null); clearHealth(); if (tab === "play") { render(); } return; }
		const t0 = Date.now();
		if (predicting) {
			checkHud(CR.now());
			// the predictor starts over only when the bars' PLACES change (0.3.4: a slot it named itself no longer resets it, and a found bar
			// that stays put keeps its learning across a weapon-linked flip)
			const bars = barsNow(), key = JSON.stringify(bars.map((b) => [Math.round(b.x), Math.round(b.y), b.size, b.pitch, b.slots.length])) + (liveBars ? "found" : "marked");
			if (key !== predictBars) {
				predictBars = key;
				// 0.4.20: Predict's loop stepped aside for the planner a moment ago (another bar set is up) and these are the bars the
				// reader looks at already: it goes on, only which slots may name a press changes, and what it knows of the fight
				// stays. Every other start is as it always was: the reader, the adrenaline and the life finders anew.
				const rb = readerBarsOf(bars);
				if (asideNow && reader.sameBars(rb)) { reader.setWatch(CR.Reader.flagsOf(rb)); } else { reader.setBars(rb); adren.reset(); life.reset(); adrV = null; lifeV = null; }
				predictor.setBars(bars, autoFor(bars), styleBar()); watchKey = "";
			}
		}
		asideNow = false;
		reader.sample(CR.now());
		// 0.4.20: does this very picture show another set number on a bar than the one in force? Then nothing is read from it by the
		// names in force: no countdown below, no picture for the planner's naming. (setsTick settles the set on the next looks.)
		const ch = setsPeek();
		// 0.4.21: the planner does not look while Predict's loop runs, so it never saw the style bar flip (the ranged loop kept its golds on
		// a melee bar). Its own colour vote is read here on the reader's newest look: two looks in a row of ANOTHER style and its style is
		// let go and the loop steps aside HERE (its lap kept; the review of 12-10: the step-aside in applyAway runs only on a set change),
		// and the planner's next look reads the new style by flip(). Flipping back brings the loop back by itself (loop()'s top). A look
		// taken while a bar changes its set votes nothing (it may show the other set's icons), nor one that does not cover the planner's
		// slots. Where letting the style go would not step the loop aside (a Felca profile keeps magic), the style is kept as it was.
		const sbNow = styleBar();
		const sbOcc = sbNow != null && !!(reader.isBarOccluded && reader.isBarOccluded(sbNow));
		if (brain.following && brain.viaPredict && predictor.style && !ch.any && !(sets && sets.unsettled()) && !sbOcc) {
			const s = reader.samples[reader.samples.length - 1];
			const bs = s && s.lum && s.lum.length === predictor.slots.length ? predictor.barStyle(s) : null;
			if (bs && bs.style && bs.style !== predictor.style) { otherStyle = otherStyle && otherStyle.style === bs.style ? { style: bs.style, n: otherStyle.n + 1 } : { style: bs.style, n: 1 }; }
			else if (bs && bs.style) { otherStyle = null; }
			if (otherStyle && otherStyle.n >= 2) {
				otherStyle = null;
				const was = predictor.style;
				predictor.style = null;
				if (!(sets && sets.settling()) && !predictRot()) { brain.pause(); asideNow = true; } else { predictor.style = was; }
			}
		} else if (!brain.following || !brain.viaPredict || sbOcc) { otherStyle = null; }
		if (ch.any && predicting) { predictor.holdReads(CR.now() + 0.3); }
		predictor.hotBars = hotBars(ch);                                    // (predict.js readSlots: no countdown is read on these under the names in force)
		if (brain.following && brain.strict) {
			const now2 = CR.now();
			// 0.4.20: while a bar's set number is changing (another number on this picture, or seen and not yet read twice) no
			// countdown is read: the slots hold another set's abilities, and a number there would be booked as a cast of the old one's
			if (!ch.any && !(sets && sets.unsettled())) { strictCooling(now2); }
			// 0.4.11: the loop reads adrenaline every look too (the purple must fit it; the card said "adren: 100%" all fight long before)
			adrV = adren.read(barsNow(), now2);
			// 0.4.12: a look that misses the bar keeps the last read for 3 s, then counts 0 % (never "full": the purple must be payable)
			// 0.4.13: a special attack spends adrenaline and shows no number: a drop since the last read (within 1 s) goes to the brain
			// (against the highest read of the last second: the bar may step down over two looks)
			if (adrV != null) {
				adrHist.push([now2, Math.min(100, adrV)]);
				while (adrHist.length && now2 - adrHist[0][0] > 1.0) { adrHist.shift(); }
				const top = Math.max(...adrHist.map((x) => x[1])), drop = top - Math.min(100, adrV);
				if (drop > 0 && brain.onAdrDrop(now2, drop)) { adrHist = [[now2, Math.min(100, adrV)]]; }
			}
			brain.tickDrop(now2);
			// 0.4.14: his buff bar (read about once a second); a buff that was off and is now on = its cast
			if (buffs) {
				const sz = A.size();
				const bm = sz.w ? buffs.read((x, y, w, h) => A.capture(x, y, w, h), sz.w, sz.h, now2) : null;
				if (bm && bm !== loopBuffs) {
					if (loopBuffs) { for (const k of Object.keys(bm)) { if (bm[k] === true && loopBuffs[k] === false) { brain.onBuffStart(k, brain.lastSweep > 0 && now2 - brain.lastSweep <= 2.5 ? brain.lastSweep : now2); } } }
					loopBuffs = bm;
				}
			}
			if (adrV != null) { loopAdr = adrV; loopAdrT = now2; }
			brain.adr = adrV != null ? adrV : (now2 - loopAdrT <= 3 ? loopAdr : null);
			// 0.4.17: the purple builds for a gold that cannot be paid yet (a setting, on unless switched off); Tsunami's need follows the
			// Glacial Embrace stacks, read twice a second from the buff bar
			brain.buildFirst = st.data.look.loopBuild !== false;
			// 0.4.18: which Sonic Wave is on his bar (the Greater one takes 20 / 45 off the next spender, the plain one 10 / 35). Asked
			// every 2 s while its slot shows no countdown; the last sure answer is kept (a dimmed slot gives none).
			if (CR.icons && CR.icons.sonicKind && reader.px && now2 - sonicT >= 2) {
				sonicT = now2;
				const ss = CR.slotOf("greater_sonic_wave");
				if (ss && !strictCool("greater_sonic_wave")) {
					const k = CR.icons.sonicKind((x, y) => reader.px(x, y), ss.rect[0], ss.rect[1], ss.rect[2]);
					if (k && (k.kind === "greater" || k.kind === "plain")) { sonicSeen = k.kind; }
				}
			}
			brain.sonicGreater = sonicSeen === "greater";
			if (stacks && buffs && now2 - glacialT >= 0.5) {
				glacialT = now2;
				const g = stacks.read(buffs, (x, y, w, h) => A.capture(x, y, w, h), now2);
				brain.glacial = typeof g === "number" ? g : null;
			}
			healthLine(now2);
		}
		if (brain.following) { brain.idle(reader.lastBusy); }
		let bs = brain.following ? brain.state() : null;
		if (bs && brain.viaPredict) { bs = Object.assign({}, bs, { title: `${T("Predict")} · ${T("loop")} · ${bs.title}` }); }
		P.setState(setsHold(brain.following ? bs : predictState(), ch));
		// A look every `period` from start to start, not `period` after the look ended: a capture that waits for the game's next frame
		// (Alt1's OpenGL capture) then no longer slows the pace twice. At least 15 ms stay free for the page itself.
		const period = Math.max(55, Math.min(1000, A.interval()));
		loopT = setTimeout(loop, Math.max(15, period - (Date.now() - t0)));
	}
	// 0.4.10 (his 12-09 Revolution clips): while Predict runs its loop, which rotation abilities show a countdown number on their slot, every
	// look. The loop then passes over a step on cooldown, and a number that APPEARS within 3 s of a press is that press (a cast the
	// 0.3-0.9 s look missed). Two looks in a row with a number, after two without: one flickering look is not a press (as predict.js).
	let coolRun = {}, coolQuiet = {}, coolLatch = {}, loopAdr = null, loopAdrT = -1e9, adrHist = [], loopBuffs = null, glacialT = -1e9;
	let sonicT = -1e9, sonicSeen = null;
	function strictCooling(now) {
		if (!reader.px || !CR.icons || !CR.icons.has()) { return; }
		const px = (x, y) => reader.px(x, y), seen = new Set();
		for (const s0 of brain.steps) {
			if (s0.kind !== "ab" || seen.has(s0.ab)) { continue; }
			seen.add(s0.ab);
			const s = CR.slotOf(s0.ab);
			// 0.4.20: no slot (now): nothing is known of its countdown, and a number seen when its slot is back is not a new cast
			// (not while an arriving bar is still being read: its slots get their names over a few looks)
			if (!s) { if (!(sets && sets.settling())) { coolRun[s0.ab] = 0; coolQuiet[s0.ab] = 0; coolLatch[s0.ab] = false; } continue; }
			// 0.4.22: hover tooltip covering this slot -> hold countdown state so white tooltip text never fakes a cast
			if (typeof s.bar === "number" && reader.isSlotOccluded && reader.isSlotOccluded(s.bar, s.col)) { continue; }
			const cd = CR.icons.countdown(px, s.rect[0], s.rect[1], s.rect[2], s0.ab);
			const on = cd != null && cd >= CR.icons.COUNTDOWN_MIN_PX, run = on ? (coolRun[s0.ab] || 0) + 1 : 0, quiet = coolQuiet[s0.ab] || 0;
			if (run === 2 && quiet >= 2) { brain.onCoolStart(now, s0.ab); }
			coolRun[s0.ab] = run;
			coolQuiet[s0.ab] = on ? (run === 1 ? quiet : 0) : Math.min(255, quiet + 1);
			// 0.4.16 (his 12-09 dummy log: Dragon Breath 21, Combust 35 px of number on screen, yet not "on cooldown": the number read
			// drops out for a look and the run started over): on cooldown from 2 looks with a number until 4 looks in a row without one
			if (run >= 2) { coolLatch[s0.ab] = true; } else if (!on && coolQuiet[s0.ab] >= 4) { coolLatch[s0.ab] = false; }
			// 0.4.18: the seconds on the number, when the icon reader can read them (CR.icons.seconds). Kept with the time of the read.
			if (on && CR.icons.seconds) {
				const sec = CR.icons.seconds(px, s.rect[0], s.rect[1], s.rect[2], s0.ab);
				if (typeof sec === "number" && sec >= 0) { coolSec[s0.ab] = [sec, now]; }
			}
		}
	}
	const strictCool = (ab) => !!coolLatch[ab] || (coolRun[ab] || 0) >= 2;
	// seconds left on an ability's countdown: the last good read, counted down since; null when it is not cooling or the number was
	// not read in the last 3 s (the loop then behaves as it did before it knew seconds)
	const coolSec = {};
	const strictSec = (ab) => {
		const e = coolSec[ab], now = CR.now();
		if (!e || !strictCool(ab) || now - e[1] > 3 || now < e[1]) { return null; }
		return Math.max(0, e[0] - (now - e[1]));
	};
	// the predictor's state with its title in the player's language
	function predictState() {
		const now = CR.now();
		// 0.4.4: read adrenaline on every frame (tiny 3-row strip, <0.1 ms) so predict reacts to every tick/refund without 300 ms lag
		adrV = adren.read(barsNow(), now);
		predictor.noteAdr(adrV, now);
		if (now - adrT >= 0.3) {                                      // life, buffs and stacks about 3 a second
			adrT = now;
			lifeV = life.read(barsNow(), now);
			predictor.noteLife(lifeV, now);
			const sz = A.size();
			if (buffs && sz.w) { predictor.setBuffs(buffs.read((x, y, w, h) => A.capture(x, y, w, h), sz.w, sz.h, now)); }
			if (stacks && buffs) { const g = stacks.read(buffs, (x, y, w, h) => A.capture(x, y, w, h), now); predictor.setSpells({ glacial: g, glacialRose: stacks.rose > -1e8 ? stacks.rose : null }); }
		}
		predictor.magic2 = st.data.look.magic2 !== false;
		const s = predictor.state(reader, now, adrV, lifeV);
		// 0.3.5: every slot predict has named may name a press (the rest still count for the sweep)
		const wf = predictor.slots.map((x) => (!x.ab ? 2 : (x.ab === "wspec" || x.ab === "eof" ? 2 : 1))), wk = wf.join("");
		if (wk !== watchKey && wf.length === reader.slots.length) { watchKey = wk; reader.setWatch(wf); }
		const ad = adrV == null ? T("adrenaline not found") : (adrV > 100 ? T("adrenaline 100+%") : T("adrenaline {0}%", Math.round(adrV)));
		healthLine(now);
		// 0.3.6: the Play tab's checks ("Not on your bars", slots not known) follow the names predict learns, at most once a second
		const nn = predictor.slots.filter((x) => x.ab).length;
		if (nn !== namedSeen && tab === "play" && now - namedDrawn >= 1) { namedSeen = nn; namedDrawn = now; render(); }
		// a spell swap the bar has no slot for: the toast says which spell, once each time it changes
		const note = s && s.spellNote ? s.spellNote : null;
		if (note !== spellToast) { spellToast = note; if (note) { const L2 = st.data.look; P.toast(note === "incite_fear" ? T("Spell: Incite Fear ({0})", L2.keyIncite) : T("Spell: Exsanguinate ({0})", L2.keyExsang), true); } }
		if (!s) { idleTexts(); }
		return s ? Object.assign({}, s, { title: `${T("Predict")} · ${T(s.title)} · ${ad}` }) : null;
	}
	// 0.3.4: a small health line under the card, once a second: is the adrenaline read, and how many slots are named (his live report
	// "predict is only lighting up basic abilities": with no adrenaline read, after 5 s predict counts 0 % and only basics can be picked)
	let healthT = -1e9;
	function healthLine(now) {
		const el = $("health");
		if (!el || now - healthT < 1) { return; }
		healthT = now;
		const named = predictor.slots.filter((x) => x.ab).length, src = predictor.adrSrc || "zero";
		const a = adrV != null ? T("adren: {0}% ok", Math.round(Math.min(100, adrV))) : (src === "kept" ? T("adren: not found (last value kept)") : T("adren: not found (counted as 0 %)"));
		const disagree = now - predictor.wrongWindowAt < 30, other = otherClient() || disagree;
		const guess = disagree ? otherProfileGuess() : null;
		el.replaceChildren();
		if (guess) {
			el.append(h("span", { class: "bad" }, T("Is this {0}?", st.profileName(guess)) + " "), h("button", { class: "mini", onclick: () => switchProfile(guess) }, T("switch")), " · ");
		} else if (other) { el.append(h("span", { class: "bad" }, T("Another game window? Open Cruor from the Alt1 toolbar of the game you play.")), " · "); }
		el.append(h("span", { class: adrV != null ? "" : "bad" }, a), " · " + T("bar: {0} of {1} slots named", named, predictor.slots.length));
		if (st.away && sets) { const inf = sets.info(); el.append(" · " + Object.keys(st.away).map((i) => T("bar set {0}: {1} of {2} slots read by their pictures", st.away[i].set, inf[i] ? inf[i].named : 0, inf[i] ? inf[i].slots : 0)).join(" · ")); }
		// 0.3.8: the buffs predict counts (from presses it saw confirmed), and the window coming
		const ls2 = predictor.last, bl = ls2 && ls2.buffs ? ls2.buffs : [];
		if (bl.length) {
			const nm = { greater_sunshine: T("Sunshine"), greater_deaths_swiftness: T("DS"), berserk: T("Berserk"), natural_instinct: T("NI"), tsunami: T("Tsunami crits"), wspec: T("Instability"), might: T("Channelled Might"), glacial: T("Glacial"), tithe: T("Blood Tithe") };
			el.append(h("div", { class: "buffs" }, bl.map((b) => h("span", { class: "buff" }, `${nm[b.id] || b.id} ${b.stacks != null ? "x" + b.stacks : b.left + " s"}`))));
		}
		if (ls2 && ls2.nextHint) { el.append(h("div", {}, T("Next: {0}", ls2.nextHint))); }
	}
	// 0.3.5 (SONET's live run: the alt1://openapp link attached Cruor to the OTHER account's game, with no word said): where the game window
	// was when the bars were marked; a game window now somewhere else, or of another size, gets a plain warning in the health line.
	// (Alt1 tells an app the window's place and size, not which account plays in it.)
	const clientKey = () => st.profileKey("client");                   // 0.3.7: per account profile
	function rememberClient() {
		if (!A.linked()) { return; }
		try { localStorage.setItem(clientKey(), JSON.stringify({ x: alt1.rsX | 0, y: alt1.rsY | 0, w: alt1.rsWidth | 0, h: alt1.rsHeight | 0 })); } catch (e) { /* not kept */ }
	}
	function otherClient() {
		if (!A.linked()) { return false; }
		let c = null;
		try { c = JSON.parse(localStorage.getItem(clientKey()) || "null"); } catch (e) { c = null; }
		if (!c || typeof c.x !== "number") { return false; }
		return Math.abs((alt1.rsX | 0) - c.x) > 30 || Math.abs((alt1.rsY | 0) - c.y) > 30 || Math.abs((alt1.rsWidth | 0) - c.w) > 30 || Math.abs((alt1.rsHeight | 0) - c.h) > 30;
	}
	// the other profile whose learned names agree best with what the last round read (the reads that disagreed with this profile)
	function otherProfileGuess() {
		const reads = predictor.lastReads || [];
		if (!reads.length) { return null; }
		let best = null, bestN = 0;
		for (const p of st.profiles.list) {
			if (p.id === st.profileId) { continue; }
			let a = null;
			try { a = JSON.parse(localStorage.getItem(st.profileKey("auto", p.id)) || "null"); } catch (e) { a = null; }
			if (!a) { continue; }
			let n = 0;
			for (const r of reads) {
				const b = barsNow()[r.bar];
				if (!b) { continue; }
				const m = a[nearKey(a, b)];
				if (m && Object.values(m).some((cols) => cols && typeof cols === "object" && cols[r.col] && CR.family(cols[r.col]) === CR.family(r.id))) { n++; }
			}
			if (n > bestN) { bestN = n; best = p.id; }
		}
		return bestN >= 3 ? best : null;
	}
	function clearHealth() { const el = $("health"); if (el) { el.textContent = ""; } }
	// start looking for predict when nothing else runs (it stops by itself when switched off or when a rotation is followed)
	function startPredict() {
		if (brain.following || !predictOn()) { return; }
		const rot = predictRot();
		if (rot) { playSet = rot; playPart = 0; follow(true); return; }        // 0.4.9: Predict = this rotation, in a loop
		if (!loopT) { predictBars = ""; hudT = -1e9; hudNextT = -1e9; loop(); }
	}
	// Predict switched off: a rotation Predict was running stops too (one the player followed by hand keeps going)
	function gearBox(which, text) {
		const v = Number(text);
		if (String(text).trim() !== "" && Number.isFinite(v) && v >= 0 && v <= 100) { st.gear[which] = Math.round(v); st.save(); }
		render();
	}
	function predictOff() {
		if (brain.following && brain.viaPredict) { brain.stop(); }
		brain.paused = null;                                               // 0.4.20: a loop that stepped aside is not kept for later
		if (!brain.following) { P.setState(null); P.clear(); }
	}
	function follow(viaPredict) {
		const combo = st.data.combos[playSet];
		if (!combo) { return; }
		if (!st.data.bars.length) { flash = T("Mark your action bar first (My bars): Cruor follows you by watching it."); render(); return; }
		brain.viaPredict = viaPredict === true;
		brain.loop = brain.viaPredict || st.data.look.loop !== false;           // Predict's rotation always starts over
		brain.idleRestart = Number(st.data.look.idleRestart) || 0;
		// 0.4.20: a loop of Predict's that stepped aside for another bar set comes back to its place in the lap, and the reader goes
		// on (what it knows of the fight stays). Every other start is clean, as it always was.
		const rb = st.readerBars(), back = brain.viaPredict && !!brain.paused && brain.paused.combo === combo && reader.sameBars(rb);
		if (back) { reader.setWatch(CR.Reader.flagsOf(rb)); } else { reader.setBars(rb); }
		if (back && brain.resume(combo, playPart)) { brain.lastSweep = Math.max(brain.lastSweep, reader.lastSweep > -1e8 ? reader.lastSweep : 0); }
		else if (!brain.follow(combo, playPart)) { flash = T("This part has no presses in it."); render(); return; }
		st.data.active = { set: playSet, part: playPart }; st.save();
		predictBars = "";
		flash = "";
		if (!loopT) { loop(); }
		render();
	}
	// Alt1's own Alt+1 (the alt1pressed event): only with the mouse over a marked bar, so other apps keep their Alt+1 everywhere else
	function onAlt1(e) {
		const m = e && (e.mouseRs || (typeof e.x === "number" ? { x: e.x, y: e.y } : null));
		const b = m ? CR.barAt(m.x, m.y) || CR.barAt(m.x, m.y, liveBars) : null;
		if (!b) { return false; }
		const L = st.data.look;
		L.predict = L.predict === false;
		st.save();
		if (L.predict) { startPredict(); } else { predictOff(); }
		P.toast(L.predict ? T("Predict ON") : T("Predict OFF"), L.predict);
		render();
		return true;
	}
	// Stop on Predict's own rotation = Predict OFF (else it would start the same rotation again at once)
	function stop() {
		if (brain.following && brain.viaPredict) { st.data.look.predict = false; st.save(); P.toast(T("Predict OFF"), false); }
		brain.stop(); P.setState(null); P.clear(); render(); startPredict();
	}
	// 0.4.8: '2' and '-' are kept as plain functions so the window's own keys and the optional key watcher
	// and Predict's loop (0.4.9) run the same code instead of two copies.
	function keyPredict() {
		const L = st.data.look;
		L.predict = true;
		st.save();
		if (brain.following) { brain.stop(); P.setState(null); P.clear(); }
		startPredict();
		P.toast(T("Predict ON"), true);
		render();
	}
	// the '-' combo this account's style points at, or null when that combo is not in this profile at all
	function keyFollowTarget() {
		const isMagic = predictor.style === "magic" || /felca/i.test(st.profileName(st.profileId) || "");
		// 0.4.9: on magic the endgame loop (his 12-08 picture) comes first; the older Tumeken sample stays as the fallback
		const list = isMagic ? [ROT_LOOP, "Sample - Magic: Felca Tumeken 1-min (-)"] : ["Sample - Ranged: dark bow opener", ROT_LOOP_RANGED];   // matches CRUOR '-' BURST_DARKBOW first
		return list.find((n) => st.data.combos[n]) || null;
	}
	function keyFollow() {
		const target = keyFollowTarget();
		if (!target) { return false; }
		// Predict is already running this rotation: '-' puts it back at step 1 (stopping it would only restart it)
		if (brain.following && brain.viaPredict && brain.combo && brain.combo.set === target) { follow(true); P.toast(T("Back to step 1"), true); return true; }
		if (brain.following && brain.combo && brain.combo.set === target) { stop(); }
		else { playSet = target; playPart = 0; follow(); }
		return true;
	}
	// the stored data was replaced as a whole (a backup restored): nothing on screen may keep pointing at the old data
	// 0.3.7: another account picked for this window: its bars, its learned names; the predictor and the bar finder start over
	function switchProfile(id) {
		if (!st.pickProfile(id)) { return; }
		brain.stop(); P.setState(null); P.clear();
		liveBars = null; hud = null; hudT = -1e9; hudNextT = -1e9; hudEverMatched = false; hudMiss = 0; predictBars = ""; watchKey = ""; forgetAsk = false; deleteAsk = false;
		setsRest();
		reader.setBars(st.readerBars());
		render(); startPredict();
	}
	function afterRestore() {
		brain.stop(); P.setState(null); P.clear();
		setsRest();
		reader.setBars(st.readerBars());
		Object.assign(bw, { step: 0, first: null, last: null, zoom: null, draft: null, edit: -1, msg: "", loose: false, borrowed: false });
		Object.assign(ed, { set: null, part: 0, sel: -1, unknown: [], readAs: [] });
		playSet = null; playPart = 0; flash = "";
	}
	function refollowIfEdited(name) {                        // the rotation being followed was edited: start it again from its part
		if (brain.paused && brain.paused.combo && brain.paused.combo.set === name) { brain.paused = null; }   // 0.4.20: one that stepped aside starts clean
		if (brain.following && brain.combo && brain.combo.set === name) { brain.follow(st.data.combos[name], Math.min(brain.part, st.data.combos[name].parts.length - 1)); }
	}
	function idleTexts() {
		P.idleTitle = T("standing by");
		P.idleLine = !A.has() ? T("open this page inside Alt1") : (!st.data.bars.length ? T("mark your action bar (My bars)")
			: (st.data.look.predict === false ? T("no rotation running")
				: (predictor.opener ? T("Opener: {0}", predictor.opener)
				: hudMsg === "none" ? T("predict: cannot find your action bar on screen (is it hidden or covered?)")
					: (hudMsg === "found" ? T("predict: your marked bars are not where the action bar is; reading the one found on screen")
						: (hudMsg === "moved" ? T("predict: waiting for a fight (your bars moved on screen: Cruor follows them; mark them again in My bars to keep it)") : T("predict: waiting for a fight"))))));
	}

	// ---- tabs ---------------------------------------------------------------------------------------------------------------------------
	function render() {
		idleTexts();
		const tabs = $("tabs");
		tabs.replaceChildren(...[["play", "Play"], ["rot", "Rotations"], ["bars", "My bars"], ["look", "Look"], ["help", "Help"]]
			.map(([id, label]) => h("button", { class: tab === id ? "on" : "", onclick: () => { tab = id; render(); } }, T(label))));
		const v = $("view");
		const keep = v.scrollTop;
		v.replaceChildren(...({ play: viewPlay, rot: viewRot, bars: viewBars, look: viewLook, help: viewHelp }[tab])());
		v.scrollTop = keep;
		$("foot").textContent = st.ok ? `Glacies ${CR.VERSION} · ${T("reads the screen and draws on it; presses nothing")}` : T("Your changes could not be saved (Alt1's storage is full or switched off).");
		$("foot").className = st.ok ? "" : "bad";
		if (!brain.following && !loopT) { P.setState(null); }
	}

	// ---- Play ---------------------------------------------------------------------------------------------------------------------------
	function statusItems() {
		const out = [], sz = A.size(), bars = st.data.bars;
		out.push([A.has(), A.has() ? T("Alt1 found") : T("Not inside Alt1: open this page as an Alt1 app")]);
		if (A.has()) {
			out.push([A.linked(), A.linked() ? T("Game window found ({0} x {1})", sz.w, sz.h) : T("Game window not found: is RuneScape open?")]);
			out.push([A.canPixel(), A.canPixel() ? T("May look at the game") : T("May not look at the game: allow \"pixel\" for Cruor in Alt1's settings")]);
			out.push([A.canOverlay(), A.canOverlay() ? T("May draw on the game") : T("May not draw on the game: allow \"overlay\" for Cruor in Alt1's settings")]);
		}
		if (!st.ok) { out.push([false, T("Your changes could not be saved (Alt1's storage is full or switched off).")]); }
		const nAb = bars.reduce((n, b) => n + b.slots.filter((s) => s.ab).length, 0);
		out.push([bars.length > 0, bars.length ? T("{0} bar(s) marked, {1} abilities set", bars.length, nAb) : T("No bar marked yet: go to My bars")]);
		if (!brain.following && st.data.look.predict !== false && predictor.slots.length) {
			const u = predictor.unknown(reader);
			if (u && u.n) { out.push([false, T("{0} of {1} slots on your bar are not known: take its picture again out of combat (My bars)", u.n, u.of)]); }
			// 0.3.8 (SONET's Felca runs: the FSOA special was never offered): Cruor has no picture of the special attacks or of Natural Instinct,
			// so those slots are known only when set by hand
			const noPic = ["wspec", "eof", "natural_instinct", "runic_charge"].filter((id) => !predictor.slots.some((x) => x.ab === id));
			if (predictor.style === "magic" && noPic.length) { out.push([false, T("Set by hand in My bars (Glacies has no picture of them): {0}", noPic.map((id) => abName(CR.ability(id))).join(", "))]); }
		}
		if (brain.following) {
			const rs = reader.status(CR.now());
			const seen = rs.age != null && rs.age < 1.5;
			if (seen && rs.black) { out.push([false, T("Alt1's picture of your bar is black. In Alt1's settings, try another capture mode.")]); }
			out.push([seen, seen ? T("Seeing your bar; {0} press(es) seen", rs.sweeps) + (rs.sinceSweep != null ? " · " + T("last {0} s ago", rs.sinceSweep.toFixed(1)) : "")
				: T("Cannot see your bar right now (game minimised or covered?)")]);
			const pc = rs.pace;
			if (seen && pc && pc.n >= 10 && pc.rate < 2.5) {
				out.push([false, T("Only {0} looks a second at your bar (the game is drawing few frames, or Alt1's capture is slow): presses can be missed.", pc.rate.toFixed(1))]);
			}
		}
		return out;
	}
	function viewPlay() {
		const names = st.names();
		if (!names.includes(playSet)) { const a = st.data.active; playSet = a && names.includes(a.set) ? a.set : names[0] || null; playPart = a && a.set === playSet ? a.part | 0 : 0; }
		const combo = playSet ? st.data.combos[playSet] : null;
		if (combo && playPart >= combo.parts.length) { playPart = 0; }
		const on = brain.following;
		const out = [];
		// two or more accounts and this window has not said which plays here yet: ask once (the last one picked is used meanwhile)
		if (st.profiles.list.length > 1 && !st.profilePicked) {
			out.push(h("div", { class: "barcard" }, h("div", { class: "row" }, h("b", {}, T("Who plays here?")),
				...st.profiles.list.map((p) => btn(p.name, () => switchProfile(p.id), p.id === st.profileId ? "go" : "mini")))));
		}
		out.push(h("h3", {}, T("Follow a rotation")));
		if (!combo) { out.push(h("p", { class: "dim" }, T("No rotation yet. Make one in the Rotations tab."))); }
		else {
			out.push(h("div", { class: "row" },
				h("select", { class: "grow", disabled: on, onchange: (e) => { playSet = e.target.value; playPart = 0; render(); } }, names.map((n) => h("option", { value: n, selected: n === playSet }, n))),
				combo.parts.length > 1 ? h("select", { disabled: on, onchange: (e) => { playPart = Number(e.target.value); } },
					combo.parts.map((p, i) => h("option", { value: i, selected: i === playPart }, `${T("from")} ${p.name}`))) : null));
			out.push(h("div", { class: "row" },
				on ? btn(T("Stop"), stop, "stop") : btn(T("Follow"), follow, "go"),
				btn(T("Restart"), () => follow(brain.following && brain.viaPredict), "", T("Back to the first step")),
				btn("◀", () => { brain.nudge(-1); }, "mini", T("One step back")), btn("▶", () => { brain.nudge(1); }, "mini", T("Skip one step")),
				h("span", { class: "dim" }, on ? T("It moves on as you press each step.") : "")));
			const note = lang() === "pt" && combo.note_pt ? combo.note_pt : combo.note;
			if (note) { out.push(h("p", { class: "dim" }, note)); }
			if (flash) { out.push(h("p", { class: "warn" }, flash)); }
			const miss = missingOnBars(combo);
			if (st.data.bars.length && miss.length) {
				out.push(h("p", { class: "warn" }, T("Not on your bars (no mark on the bar for these, the strip still shows them): {0}", miss.join(", "))));
			}
		}
		out.push(h("h3", {}, T("Check")), h("ul", { class: "status" }, statusItems().map(([ok, text]) => h("li", { class: ok ? "ok" : "no" }, text))));
		const L = st.data.look;
		out.push(h("h3", {}, T("Predict")),
			h("div", { class: "row" }, h("label", {}, h("input", { type: "checkbox", checked: L.predict !== false,
				onchange: (e) => { L.predict = e.target.checked; st.save(); if (L.predict) { startPredict(); } else { predictOff(); } render(); } }),
				T("with no rotation followed, frame my best next ability"))),
			// 0.4.9: what Predict runs. "auto" = the Felca endgame loop on a magic / Felca profile, else the planner.
			h("div", { class: "row" }, T("Predict runs"), h("select", { class: "grow", onchange: (e) => {
				L.predictRot = e.target.value; st.save();
				if (brain.following && brain.viaPredict) { brain.stop(); P.setState(null); P.clear(); }
				startPredict(); render(); } },
				h("option", { value: "auto", selected: (L.predictRot || "auto") === "auto" }, T("auto: the endgame loop on magic, the dark bow loop on ranged, else best next ability")),
				h("option", { value: "", selected: L.predictRot === "" }, T("best next ability (planner)")),
				...st.names().map((n) => h("option", { value: n, selected: L.predictRot === n }, `${T("loop")}: ${n}`)))),
			h("p", { class: "dim" }, T("Gold = the best ability ready now on your bar; purple = the other choice when the gold one is an ultimate. A rotation you follow always comes first.")),
			h("p", { class: "dim" }, T("Hotkey: Alt+1 with the mouse over one of your marked bars switches predict on or off.")),
			h("div", { class: "row" }, h("label", {}, h("input", { type: "checkbox", checked: L.magic2 !== false, onchange: (e) => { L.magic2 = e.target.checked; st.save(); predictor.magic2 = L.magic2; render(); } }),
				T("30s burst planner: open with Sunshine / DS / Berserk / NI and maximize window DPS"))),
			h("div", { class: "row" }, h("label", {}, h("input", { type: "checkbox", checked: L.loopBuild !== false, onchange: (e) => { L.loopBuild = e.target.checked; st.save(); render(); } }),
				T("the loop looks ahead: it saves and builds adrenaline for the opener (Sunshine) and starts a new lap when the opener is ready again (off: the loop as it was in 0.4.16)"))),
			// 0.4.20: what this account's gear makes the two special attacks cost (store.js "gear", kept per account)
			// (a box left empty, or text in it, changes nothing: the number in force is shown again)
			h("div", { class: "row" }, T("magic: my weapon special costs"), h("input", { type: "number", min: 0, max: 100, value: st.gear.wspec, onchange: (e) => gearBox("wspec", e.target.value) }),
				T("% adrenaline; my necklace (EoF) special"), h("input", { type: "number", min: 0, max: 100, value: st.gear.eof, onchange: (e) => gearBox("eof", e.target.value) }), "%"),
			h("p", { class: "dim" }, T("The FSoA special costs 50, or 45 with a ring of vigour. Kept for this account only.")),
			h("div", { class: "row" }, T("my keys: Incite Fear"), h("input", { class: "key", value: L.keyIncite, onchange: (e) => { L.keyIncite = e.target.value.trim().slice(0, 16); st.save(); } }),
				T("Exsanguinate"), h("input", { class: "key", value: L.keyExsang, onchange: (e) => { L.keyExsang = e.target.value.trim().slice(0, 16); st.save(); } })),
			h("h3", {}, T("When it runs")),
			h("div", { class: "row" }, h("label", {}, h("input", { type: "checkbox", checked: L.loop !== false, onchange: (e) => { L.loop = e.target.checked; st.save(); brain.loop = L.loop; } }),
				T("start over when the rotation ends"))),
			h("div", { class: "row" }, T("back to step 1 after"), h("input", { type: "number", min: 0, max: 600, value: L.idleRestart,
				onchange: (e) => { L.idleRestart = Math.max(0, Number(e.target.value) || 0); st.save(); brain.idleRestart = L.idleRestart; } }), T("s without a press (0 = never)")),
			h("p", { class: "dim" }, T("Needs the game's cooldown numbers on the action bar switched on, and the bar not covered by another window.")));
		return out;
	}
	function missingOnBars(combo) {
		const seen = new Set(), out = [];
		for (const p of combo.parts) {
			for (const s of p.steps) {
				const id = s.kind === "ab" ? s.ab : (s.kind === "wspec" || s.kind === "eof" ? s.kind : null);
				if (!id || seen.has(id)) { continue; }
				seen.add(id);
				const f = CR.family(id), named = predictor.slots.some((x) => x.ab && (x.ab === id || CR.family(x.ab) === f));   // 0.3.5: what predict named counts too
				if (!CR.slotOf(id) && !named) { const a = CR.ability(id); out.push(a ? abName(a) : s.name); }
			}
		}
		return out;
	}

	// ---- Rotations ----------------------------------------------------------------------------------------------------------------------
	const ed = { set: null, part: 0, sel: -1, find: "", style: "all", label: "", share: "", msg: "", unknown: [], readAs: [] };
	function edCombo() {
		const names = st.names();
		if (!names.includes(ed.set)) { ed.set = names[0] || null; ed.part = 0; ed.sel = -1; }
		const c = ed.set ? st.data.combos[ed.set] : null;
		if (c && ed.part >= c.parts.length) { ed.part = Math.max(0, c.parts.length - 1); ed.sel = -1; }
		return c;
	}
	function saveEd() { st.save(); refollowIfEdited(ed.set); }
	function tileFor(step, sel, onclick) {
		const a = step.kind === "ab" ? CR.ability(step.ab) : null;
		const cls = "tile" + (sel ? " sel" : "");
		if (a && a.icon) { return h("span", { class: cls, title: abName(a), onclick }, h("img", { src: "icons/" + a.icon, alt: abName(a) })); }
		if (a) { return h("span", { class: cls + " txt", title: abName(a), onclick }, abName(a)); }
		if (step.kind === "basic") { return h("span", { class: cls + " txt basic", title: T("basic abilities"), onclick }, step.count > 1 ? `${T("basic")} ×${step.count}` : T("basic")); }
		if (step.kind === "wspec" || step.kind === "eof") { return h("span", { class: cls + " txt spec", title: step.name, onclick }, step.name); }
		if (step.unknown) { return h("span", { class: cls + " txt unknown", title: T("not understood: see below"), onclick }, "? " + step.name); }
		return h("span", { class: cls + " txt gear", title: T("swap or do this first"), onclick }, step.name);
	}
	function insertStep(step) {
		const c = edCombo();
		if (!c) { return; }
		if (!c.parts.length) { c.parts.push({ name: T("Part") + " 1", steps: [] }); ed.part = 0; ed.sel = -1; }
		const steps = c.parts[ed.part].steps, at = ed.sel < 0 ? steps.length : ed.sel + 1;
		steps.splice(at, 0, step);
		ed.sel = at;
		saveEd(); render();
	}
	function viewRot() {
		const names = st.names(), c = edCombo(), out = [];
		out.push(h("div", { class: "row" },
			h("select", { class: "grow", onchange: (e) => { ed.set = e.target.value; ed.part = 0; ed.sel = -1; ed.msg = ""; ed.unknown = []; render(); } },
				names.length ? names.map((n) => h("option", { value: n, selected: n === ed.set }, n)) : h("option", {}, T("(no rotation yet)"))),
			btn(T("New"), () => { ed.set = st.putCombo({ set: st.freeName(T("My rotation")), parts: [{ name: T("Part") + " 1", steps: [] }] }); ed.part = 0; ed.sel = -1; render(); }),
			c ? btn(T("Copy"), () => { ed.set = st.putCombo({ set: st.freeName(c.set), parts: JSON.parse(JSON.stringify(c.parts)) }, c.note); render(); }) : null,
			c ? btn(T("Delete"), () => { if (brain.following && brain.combo && brain.combo.set === ed.set) { stop(); } st.delCombo(ed.set); ed.set = null; render(); }) : null));
		if (c) {
			out.push(h("div", { class: "row" }, h("span", { class: "dim" }, T("Name")),
				h("input", { class: "grow", value: c.set, onchange: (e) => {
					const to = e.target.value.trim(), from = ed.set;
					if (!st.renameCombo(from, to)) { e.target.value = from; return; }
					if (playSet === from) { playSet = to; }
					ed.set = to;
					const opt = Array.from(document.querySelectorAll("#view select option")).find((o) => o.value === from);
					if (opt) { opt.value = to; opt.textContent = to; }
				} })));
			c.parts.forEach((p, i) => {
				const strip = h("div", { class: "strip" });
				p.steps.forEach((s, j) => {
					if (j && (CR.isPress(s) || s.kind === "basic") ) { strip.append(h("span", { class: "sep" }, "›")); }
					strip.append(tileFor(s, i === ed.part && j === ed.sel, () => { ed.part = i; ed.sel = j; render(); }));
				});
				strip.append(h("span", { class: "tile endcap" + (i === ed.part && ed.sel < 0 ? " sel" : ""), title: T("add at the end"), onclick: () => { ed.part = i; ed.sel = -1; render(); } }, "+"));
				out.push(h("div", { class: "part" + (i === ed.part ? " on" : "") },
					h("div", { class: "phead" },
						h("input", { value: p.name, title: T("part name"), onchange: (e) => { p.name = e.target.value.trim() || p.name; saveEd(); } }),
						h("span", { class: "dim" }, `${CR.countPresses(p.steps)} ${T("presses")}`),
						btn("↑", () => { if (i) { c.parts.splice(i - 1, 0, c.parts.splice(i, 1)[0]); ed.part = i - 1; saveEd(); render(); } }, "mini", T("move this part up")),
						btn("↓", () => { if (i < c.parts.length - 1) { c.parts.splice(i + 1, 0, c.parts.splice(i, 1)[0]); ed.part = i + 1; saveEd(); render(); } }, "mini", T("move this part down")),
						btn("✕", () => { c.parts.splice(i, 1); ed.part = 0; ed.sel = -1; saveEd(); render(); }, "mini", T("delete this part"))),
					strip));
			});
			const steps = c.parts[ed.part] ? c.parts[ed.part].steps : [], cur = ed.sel >= 0 ? steps[ed.sel] : null;
			out.push(h("div", { class: "row" },
				btn(T("+ part"), () => { c.parts.push({ name: `${T("Part")} ${c.parts.length + 1}`, steps: [] }); ed.part = c.parts.length - 1; ed.sel = -1; saveEd(); render(); }),
				h("span", { class: "dim" }, cur ? cur.name : T("click a tile to change it; new tiles go after it")),
				cur ? btn("◀", () => { if (ed.sel > 0) { steps.splice(ed.sel - 1, 0, steps.splice(ed.sel, 1)[0]); ed.sel--; saveEd(); render(); } }, "mini", T("move left")) : null,
				cur ? btn("▶", () => { if (ed.sel < steps.length - 1) { steps.splice(ed.sel + 1, 0, steps.splice(ed.sel, 1)[0]); ed.sel++; saveEd(); render(); } }, "mini", T("move right")) : null,
				cur && cur.kind === "basic" ? btn("−", () => { cur.count = Math.max(1, cur.count - 1); cur.raw = `basics x${cur.count}`; saveEd(); render(); }, "mini") : null,
				cur && cur.kind === "basic" ? btn("+", () => { cur.count = Math.min(99, cur.count + 1); cur.raw = `basics x${cur.count}`; saveEd(); render(); }, "mini") : null,
				cur ? btn(T("Remove"), () => { steps.splice(ed.sel, 1); ed.sel = Math.min(ed.sel, steps.length - 1); saveEd(); render(); }, "mini") : null));
			// the palette
			out.push(h("h3", {}, T("Add a step")));
			out.push(h("div", { class: "row" },
				h("input", { class: "grow", placeholder: T("find an ability"), value: ed.find, oninput: (e) => { ed.find = e.target.value; paintPalette(); } }),
				h("div", { class: "chips" }, STYLES.map(([id, label]) => btn(T(label), () => { ed.style = id; render(); }, "mini" + (ed.style === id ? " on" : "")))))) ;
			out.push(h("div", { class: "palette", id: "palette" }));
			out.push(h("div", { class: "row" },
				h("input", { class: "grow", placeholder: T("weapon, necklace or note"), value: ed.label, oninput: (e) => { ed.label = e.target.value; } })));
			out.push(h("div", { class: "row" },
				btn(T("Basics"), () => insertStep(CR.makeStep("basic", 1)), "", T("a basic ability (use + to make it a few in a row)")),
				btn(T("Weapon special"), () => insertStep(CR.makeStep("wspec", ed.label.trim())), "", T("the weapon's special attack")),
				btn(T("Necklace special"), () => insertStep(CR.makeStep("eof", ed.label.trim())), "", T("a special stored in an Essence of Finality necklace")),
				btn(T("Swap / note"), () => { if (ed.label.trim()) { st.markNote(ed.label.trim()); insertStep(CR.makeStep("gear", ed.label.trim())); } }, "", T("something to swap or do before the next press"))));
			setTimeout(paintPalette, 0);
		}
		// the Share box
		out.push(h("h3", {}, T("Share box")),
			h("p", { class: "dim" }, T("Paste a rotation in any of three ways: plain names (Greater Sunshine, gconc, wild magic x2), Combat Recorder text (a + b -> c), or a Rotation Master line ({Set} [Part] :gconc: > :dbreath:).")),
			h("textarea", { id: "share", placeholder: "Greater Sunshine, gconc, dragon breath, gchain, omnipower", oninput: (e) => { ed.share = e.target.value; }, value: ed.share }),
			h("div", { class: "row" },
				btn(T("Import"), () => importShare(false), "go", T("as a new rotation")),
				c ? btn(T("Add to this rotation"), () => importShare(true), "", T("as more parts of the rotation shown above")) : null,
				c ? btn(T("Export rotation"), () => { ed.share = CR.toShareText(c); ed.msg = T("The whole rotation is in the box: select it and copy."); render(); selectShare(); }) : null,
				c && c.parts[ed.part] ? btn(T("Export part"), () => { ed.share = CR.toShareText(c, ed.part); ed.msg = T("This part is in the box: select it and copy."); render(); selectShare(); }) : null,
				btn(T("Clear"), () => { ed.share = ""; ed.msg = ""; ed.unknown = []; ed.readAs = []; render(); })));
		if (ed.msg) { out.push(h("p", { class: "good" }, ed.msg)); }
		if (ed.readAs.length) { out.push(h("p", { class: "dim" }, T("Read as: ") + ed.readAs.map((r) => `"${r.text}" → ${r.as}`).join("; "))); }
		const unknown = unknownOf(c);
		if (unknown.length) {
			out.push(h("div", { class: "unk" }, h("div", { class: "warn" }, T("Not understood. Each stays in the rotation as a note until you say what it is:")),
				unknown.map((u) => h("div", { class: "row" }, h("b", {}, u),
					btn(T("an ability I press"), () => { st.addCustom(u); st.reparse(); refollowIfEdited(ed.set); render(); }, "mini", T("Cruor learns the name; set it on a slot in My bars to get its mark")),
					btn(T("a swap or a note"), () => { st.markNote(u); st.reparse(); refollowIfEdited(ed.set); render(); }, "mini")))));
		}
		const mine = st.data.custom, marked = Object.keys(st.data.words);
		if (mine.length || marked.length) {
			out.push(h("h3", {}, T("Your own words")), h("p", { class: "dim" }, T("What you told Cruor about words it did not know. Remove one to be asked again.")));
			if (mine.length) {
				out.push(h("div", { class: "row" }, h("span", { class: "dim" }, T("abilities:")),
					mine.map((c) => btn(`${c.en} \u2715`, () => { st.delCustom(c.id); setsRest(); reader.setBars(st.readerBars()); refollowIfEdited(ed.set); render(); }, "mini"))));
			}
			if (marked.length) {
				out.push(h("div", { class: "row" }, h("span", { class: "dim" }, T("swaps and notes:")),
					marked.map((k) => btn(`${k} \u2715`, () => { st.forgetWord(k); refollowIfEdited(ed.set); render(); }, "mini"))));
			}
		}
		return out;
	}
	function unknownOf(c) {
		const seen = new Set();
		if (c) { for (const p of c.parts) { for (const s of p.steps) { if (s.unknown) { seen.add(s.name); } } } }
		return Array.from(seen);
	}
	function paintPalette() {
		const box = $("palette");
		if (!box) { return; }
		const f = CR.norm(ed.find);
		const all = CR.ABILITIES.concat(CR.customAbilities()).filter((a) => a.id !== "wspec" && a.id !== "eof");
		const list = all.filter((a) => (ed.style === "all" || a.style === ed.style) && (!f || [a.en, a.pt || ""].concat(a.a || []).some((k) => CR.norm(k).includes(f))));
		box.replaceChildren(...(list.length ? list.map((a) => tileFor({ kind: "ab", ab: a.id }, false, () => insertStep(CR.makeStep("ab", a.id))))
			: [h("span", { class: "dim" }, ed.style === "custom" ? T("Your own abilities appear here (My bars, or an unknown word marked as an ability).") : T("Nothing found."))]));
	}
	function selectShare() { setTimeout(() => { const t = $("share"); if (t) { t.focus(); t.select(); } }, 0); }
	function importShare(append) {
		const text = (ed.share || "").trim();
		if (!text) { return; }
		const r = CR.parseRotation(text, { words: st.data.words });
		if (!r.parts.length) { ed.msg = T("No steps found in that text."); render(); return; }
		const nSteps = r.parts.reduce((n, p) => n + CR.countPresses(p.steps), 0);
		if (append && edCombo()) {
			const c = edCombo();
			r.parts.forEach((p) => { if (p.name === "Rotation") { p.name = `${T("Part")} ${c.parts.length + 1}`; } c.parts.push(p); });
			ed.part = c.parts.length - 1; ed.sel = -1;
			saveEd();
		} else {
			ed.set = st.putCombo({ set: st.freeName(r.set || T("My rotation")), parts: r.parts });
			ed.part = 0; ed.sel = -1;
		}
		ed.readAs = r.readAs;
		ed.msg = T("Imported: {0} part(s), {1} presses.", r.parts.length, nSteps) + (r.unknown.length ? " " + T("{0} word(s) not understood, see below.", r.unknown.length) : "");
		ed.share = "";
		render();
	}

	// ---- My bars ------------------------------------------------------------------------------------------------------------------------
	const bw = { step: 0, first: null, last: null, count: 14, zoom: null, draft: null, edit: -1, msg: "", own: "", loose: false, borrowed: false };
	let full = null;                                        // the picture of the game on a canvas (to cut zooms and slot pictures from)
	function takePicture() {
		const img = B.take();
		if (!img) {
			bw.msg = T("Could not take a picture: is the game open, and may Cruor look at it (pixel permission)?");
			if (!B.picture) { full = null; bw.step = 0; }
			render(); return;
		}
		full = document.createElement("canvas");
		full.width = img.width; full.height = img.height;
		full.getContext("2d").putImageData(img, 0, 0);
		bw.step = 1; bw.first = bw.last = bw.zoom = null; bw.draft = null; bw.edit = -1;
		bw.msg = "";
		render();
	}
	const clickPos = (e, cv) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
	function overview() {
		const cv = h("canvas", { class: "pic", width: full.width, height: full.height });
		const g = cv.getContext("2d");
		g.drawImage(full, 0, 0);
		g.lineWidth = Math.max(2, full.width / 300);
		for (const [pt, col] of [[bw.first, "rgb(236,186,44)"], [bw.last, "rgb(80,190,255)"]]) { if (pt) { g.strokeStyle = col; g.strokeRect(pt.x - 20, pt.y - 20, 40, 40); } }
		cv.addEventListener("click", (e) => {
			if (bw.step !== 1 && bw.step !== 3) { return; }
			const p = clickPos(e, cv);
			bw.zoom = { x: Math.round(p.x), y: Math.round(p.y) }; bw.step++;
			render();
		});
		return cv;
	}
	const ZW = 132, ZH = 66, ZF = 3;                        // the zoom shows 132 x 66 game pixels three times as large
	function zoomView() {
		const x0 = Math.max(0, Math.min(full.width - ZW, bw.zoom.x - ZW / 2)), y0 = Math.max(0, Math.min(full.height - ZH, bw.zoom.y - ZH / 2));
		const cv = h("canvas", { class: "pic", width: ZW * ZF, height: ZH * ZF });
		const g = cv.getContext("2d");
		g.imageSmoothingEnabled = false;
		g.drawImage(full, x0, y0, ZW, ZH, 0, 0, ZW * ZF, ZH * ZF);
		cv.addEventListener("click", (e) => {
			const p = clickPos(e, cv), pt = { x: Math.round(x0 + p.x / ZF), y: Math.round(y0 + p.y / ZF) };
			if (bw.step === 2) { bw.first = pt; bw.step = 3; render(); }
			else if (bw.step === 4) { bw.last = pt; bw.step = 5; bw.msg = T("Reading your bar..."); render(); setTimeout(runFit, 40); }
		});
		return cv;
	}
	function runFit() {
		const giveUp = () => { bw.msg = T("Cruor could not read that picture. Take a new picture and try again."); bw.step = full && B.picture ? 1 : 0; bw.first = bw.last = null; bw.draft = null; render(); };
		if (!B.picture || !bw.first || !bw.last) { giveUp(); return; }
		B.loadIcons().then(() => {
			let r;
			try { r = B.fit(B.picture, bw.first, bw.last, bw.count, st.data.bars[0] || null); } catch (e) { giveUp(); return; }
			if (r.error) {
				bw.msg = r.error === "vertical" ? T("That looks like a vertical bar. This version reads bars that run left to right.")
					: T("Those two clicks do not make a bar with {0} slots. Try again: the middle of the first icon, then the middle of the last.", bw.count);
				bw.step = 1; bw.first = bw.last = null;
			} else {
				bw.draft = Object.assign({ name: `${T("Bar")} ${st.data.bars.length + 1}` }, r.bar, { slots: r.slots.map((s) => ({ ab: s.ab, key: "", sure: s.sure, score: s.score })) });
				const read = r.slots.filter((s) => s.sure).length;
				bw.msg = T("Found {0} slots; {1} abilities recognised. Check the boxes sit on the icons, set the rest by hand, then Save.", bw.count, read);
				// MEASURED: a picture taken mid-cooldown (most icons dark) placed the far slots up to 2 px off. Say so instead of guessing.
				bw.loose = r.placed < 6 && !r.borrowed; bw.borrowed = !!r.borrowed;
				bw.step = 6;
			}
			render();
		});
	}
	function abilityOptions(sel) {
		const all = CR.ABILITIES.concat(CR.customAbilities());
		const groups = [["magic", "Magic"], ["ranged", "Ranged"], ["melee", "Melee"], ["other", "Other"], ["custom", "Mine"]];
		return [h("option", { value: "", selected: !sel }, T("- nothing, or an item -"))].concat(groups.map(([id, label]) => {
			const list = all.filter((a) => a.style === id);
			return list.length ? h("optgroup", { label: T(label) }, list.map((a) => h("option", { value: a.id, selected: a.id === sel }, abName(a)))) : null;
		}));
	}
	function previewBar(d) {
		if (!full) { return null; }
		const w = Math.ceil((d.slots.length - 1) * d.pitch + d.size + 12), hh = d.size + 12, x0 = Math.round(d.x) - 6, y0 = Math.round(d.y) - 6;
		const cv = h("canvas", { class: "pic wide", width: w * 2, height: hh * 2 });
		const g = cv.getContext("2d");
		g.imageSmoothingEnabled = false;
		g.drawImage(full, x0, y0, w, hh, 0, 0, w * 2, hh * 2);
		g.strokeStyle = "rgb(236,186,44)"; g.lineWidth = 1;
		d.slots.forEach((_s, c) => { const r = CR.slotRect(d, c); g.strokeRect((r[0] - x0) * 2 - 0.5, (r[1] - y0) * 2 - 0.5, r[2] * 2 + 1, r[3] * 2 + 1); });
		return h("div", { class: "scrollx" }, cv);
	}
	function slotPic(d, c) {
		const s = d.slots[c];
		if (full) {
			const r = CR.slotRect(d, c), cv = h("canvas", { width: r[2], height: r[3] });
			cv.getContext("2d").drawImage(full, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
			return cv;
		}
		return s.pic ? h("img", { src: s.pic }) : h("span", {});
	}
	function draftEditor() {
		const d = bw.draft, out = [];
		const nudge = (label, fn, title) => btn(label, () => { fn(); d.slots.forEach((s) => { s.sure = true; }); render(); }, "mini", title);
		out.push(h("div", { class: "row" }, h("span", { class: "dim" }, T("Name")), h("input", { class: "grow", value: d.name, onchange: (e) => { d.name = e.target.value.trim() || d.name; } })));
		const pv = previewBar(d);
		if (pv) {
			out.push(pv, h("div", { class: "row" }, h("span", { class: "dim" }, T("Boxes off the icons? Move them:")),
				nudge("◀", () => { d.x -= 1; }, T("left")), nudge("▶", () => { d.x += 1; }, T("right")), nudge("▲", () => { d.y -= 1; }, T("up")), nudge("▼", () => { d.y += 1; }, T("down")),
				nudge(T("closer"), () => { d.pitch = Math.round((d.pitch - 0.1) * 1000) / 1000; }, T("slots closer together")), nudge(T("wider"), () => { d.pitch = Math.round((d.pitch + 0.1) * 1000) / 1000; }, T("slots further apart")),
				nudge(T("smaller"), () => { d.size = Math.max(12, d.size - 1); }), nudge(T("bigger"), () => { d.size = Math.min(200, d.size + 1); }),
				btn(T("Read the slots again"), () => {
					if (!B.picture) { return; }
					B.loadIcons().then(() => {
						try { B.recognise(B.picture, d).forEach((r, c) => { if (r.sure) { d.slots[c].ab = r.ab; } d.slots[c].sure = r.sure || !!d.slots[c].ab; }); } catch (e) { /* the picture no longer fits this bar */ }
						render();
					});
				}, "mini")));
		} else { out.push(h("p", { class: "dim" }, T("Take a picture of the game to see the boxes on your bar."))); }
		out.push(h("div", { class: "row" }, btn(T("Test on screen"), () => { if (!P.testBoxes(d.slots.map((_s, c) => CR.slotRect(d, c)), 4000)) { bw.msg = T("Cruor may not draw on the game yet (overlay permission)."); render(); } }, "", T("draws thin boxes on your real bar for 4 seconds")),
			btn(T("Save this bar"), saveDraft, "go"), btn(T("Cancel"), () => { bw.draft = null; bw.step = full ? 1 : 0; bw.edit = -1; bw.msg = ""; render(); })));
		out.push(h("p", { class: "dim" }, T("Set what is on each slot. Orange = Cruor was not sure. The key is only shown under the strip's tiles: type what YOUR key for that slot is.")));
		out.push(h("p", { class: "dim" }, T("Special attacks: choose \"Weapon Special Attack\" or \"Essence of Finality\" on the slot of that ability itself. Leave weapons, necklaces and other items on \"nothing, or an item\".")));
		const grid = h("div", { class: "slots" });
		d.slots.forEach((s, c) => {
			grid.append(h("span", { class: "n" }, String(c + 1)), slotPic(d, c),
				h("span", { class: s.ab && s.sure === false ? "unsure" : (s.sure === false && !s.ab ? "" : "") },
					h("select", { onchange: (e) => { s.ab = e.target.value || null; s.sure = true; } }, abilityOptions(s.ab))),
				h("input", { maxlength: 6, placeholder: T("key"), value: s.key || "", oninput: (e) => { s.key = e.target.value; } }));
		});
		out.push(grid);
		out.push(h("div", { class: "row" }, h("span", { class: "dim" }, T("An ability Cruor does not know yet?")),
			h("input", { class: "grow", placeholder: T("its name"), value: bw.own, oninput: (e) => { bw.own = e.target.value; } }),
			btn(T("Add"), () => { if (st.addCustom(bw.own)) { bw.own = ""; st.reparse(); render(); } }, "mini", T("it then appears in the lists under Mine"))));
		return out;
	}
	function saveDraft() {
		const d = bw.draft;
		const bar = { name: d.name, x: d.x, y: d.y, size: d.size, pitch: d.pitch,
			slots: d.slots.map((s, c) => ({ ab: s.ab || null, key: (s.key || "").trim(), pic: B.picture ? B.crop(B.picture, CR.slotRect(d, c)) : s.pic || null })) };
		if (bw.edit >= 0 && bw.edit < st.data.bars.length) { st.data.bars[bw.edit] = bar; } else { st.data.bars.push(bar); }
		st.save();
		rememberClient();
		setsRest();
		reader.setBars(st.readerBars());
		P.clear();
		bw.draft = null; bw.edit = -1; bw.step = full ? 1 : 0; bw.first = bw.last = null;
		bw.msg = st.ok ? T("Saved. Add another bar the same way if your abilities sit on more than one.") : T("Your changes could not be saved (Alt1's storage is full or switched off).");
		render();
	}
	// 0.3.7: who plays here (an account profile): pick, add, rename; delete only on its own confirm, never the last one
	function profileRow() {
		const list = st.profiles.list, out = [];
		out.push(h("div", { class: "row" }, h("span", {}, T("Who plays here?")),
			h("select", { class: "grow", onchange: (e) => switchProfile(e.target.value) }, list.map((p) => h("option", { value: p.id, selected: p.id === st.profileId }, p.name))),
			btn(T("Rename"), () => { const n = (newProfile || "").trim(); if (n && st.renameProfile(st.profileId, n)) { newProfile = ""; render(); } }, "mini", T("give this account the name typed in the box"))));
		out.push(h("div", { class: "row" }, h("input", { class: "grow", placeholder: T("an account name, e.g. the character's name"), value: newProfile, oninput: (e) => { newProfile = e.target.value; } }),
			btn(T("Add"), () => { const id = st.addProfile(newProfile); if (id) { newProfile = ""; switchProfile(id); } }, "mini", T("a new account with its own bars and learned names")),
			list.length > 1 ? (deleteAsk ? [h("span", {}, T("Delete {0} and its bars?", st.profileName())), btn(T("Yes"), () => { deleteAsk = false; const id = st.profileId; if (st.deleteProfile(id)) { switchProfile(st.profileId); } }, "mini"),
				btn(T("No"), () => { deleteAsk = false; render(); }, "mini")] : btn(T("Delete account"), () => { deleteAsk = true; render(); }, "mini")) : null));
		return out;
	}
	function viewBars() {
		const out = [h("h3", {}, T("Your action bars"))];
		out.push(...profileRow());
		st.data.bars.forEach((b, i) => {
			const n = b.slots.filter((s) => s.ab).length;
			if (bw.draft) {
				out.push(h("div", { class: "barcard" }, h("div", { class: "row" }, h("b", {}, b.name), h("span", { class: "dim grow" }, T("{0} slots, {1} abilities set", b.slots.length, n)))));
				return;
			}
			out.push(h("div", { class: "barcard" }, h("div", { class: "row" }, h("b", {}, b.name), h("span", { class: "dim grow" }, T("{0} slots, {1} abilities set", b.slots.length, n) + (b.set ? " · " + T("this is bar set {0}", b.set) : "")),
				btn(T("Test on screen"), () => { if (!P.testBoxes(b.slots.map((_s, c) => CR.slotRect(b, c)), 4000, P.railBox())) { bw.msg = T("Cruor may not draw on the game yet (overlay permission)."); render(); } }, "mini"),
				btn(T("Edit"), () => { bw.draft = JSON.parse(JSON.stringify({ name: b.name, x: b.x, y: b.y, size: b.size, pitch: b.pitch, count: b.slots.length, slots: b.slots })); bw.edit = i; bw.step = 6; bw.msg = ""; render(); }, "mini"),
				btn(T("Delete"), () => { st.data.bars.splice(i, 1); st.save(); setsRest(); reader.setBars(st.readerBars()); P.clear(); render(); }, "mini")),
			h("div", { class: "strip" }, b.slots.map((s) => (s.ab && CR.ability(s.ab) ? tileFor({ kind: "ab", ab: s.ab }, false, null) : h("span", { class: "tile endcap" }, "·"))))));
		});
		if (!st.data.bars.length) { out.push(h("p", { class: "dim" }, T("None yet. Cruor needs to know where your action bar is and what is on it. It takes four clicks."))); }
		// the names Cruor learned by picture for the account picked here (0.3.7: only this profile's; other accounts keep theirs)
		if (st.data.bars.length && !bw.draft) {
			out.push(h("div", { class: "row" }, forgetAsk
				? [h("span", {}, T("Sure?")), btn(T("Yes"), () => {
					try { localStorage.removeItem(autoKey()); localStorage.removeItem(st.profileKey("sets")); } catch (e) { /* nothing kept */ }
					setsRest();
					forgetAsk = false; predictBars = ""; bw.msg = T("Learned names forgotten: Cruor reads your bars again by picture."); render();
				}, "mini"), btn(T("No"), () => { forgetAsk = false; render(); }, "mini")]
				: btn(T("Forget the names Cruor learned"), () => { forgetAsk = true; render(); }, "mini", T("the abilities Cruor read on your bars by itself, for this account only"))));
		}
		if (bw.msg) { out.push(h("p", { class: bw.step === 5 ? "dim" : "good" }, bw.msg)); }
		if (bw.draft && bw.loose && bw.edit < 0) {
			out.push(h("p", { class: "warn" }, T("Cruor could place only a few of these icons, so the boxes may be a pixel or two off: check them. A bar of abilities reads best in a picture taken while nothing is on cooldown.")));
		}
		if (bw.draft && bw.borrowed && bw.edit < 0) {
			out.push(h("p", { class: "dim" }, T("Few abilities on this bar, so its icon size, spacing and left edge were copied from your first bar. Check the boxes with \"Test on screen\".")));
		}
		if (bw.draft) { out.push(h("h3", {}, bw.edit >= 0 ? T("Edit bar") : T("New bar")), ...draftEditor()); return out; }
		out.push(h("h3", {}, T("Add a bar")));
		out.push(h("div", { class: "row" }, btn(full ? T("Take a new picture") : T("Take a picture of my game"), takePicture, "go"),
			h("span", { class: "dim" }, T("slots in the bar")), h("input", { type: "number", min: 2, max: 20, value: bw.count, onchange: (e) => { bw.count = Math.max(2, Math.min(20, Number(e.target.value) || 14)); } })));
		if (!A.canPixel()) { out.push(h("p", { class: "warn" }, T("Cruor cannot look at the game here. Open it inside Alt1 and allow \"pixel\"."))); }
		if (full && bw.step >= 1 && bw.step <= 4) {
			const say = { 1: T("1 of 4. In the picture, click the FIRST slot of your action bar."), 2: T("2 of 4. Now click the MIDDLE of that first icon."),
				3: T("3 of 4. In the picture, click the LAST slot of the same bar."), 4: T("4 of 4. Now click the MIDDLE of that last icon.") }[bw.step];
			out.push(h("p", {}, h("b", {}, say)));
			if (bw.step === 2 || bw.step === 4) { out.push(zoomView(), btn(T("Wrong spot: back to the picture"), () => { bw.step--; render(); }, "mini")); }
			else { out.push(overview()); }
		}
		return out;
	}

	// ---- Look ---------------------------------------------------------------------------------------------------------------------------
	function viewLook() {
		const L = st.data.look;
		const set = (k, v) => { L[k] = v; st.save(); P.clear(); render(); };
		const sel = (k, opts) => h("select", { onchange: (e) => set(k, isNaN(Number(e.target.value)) || e.target.value === "" ? e.target.value : Number(e.target.value)) },
			opts.map(([v, label]) => h("option", { value: v, selected: String(L[k]) === String(v) }, label)));
		const num = (k, min, max) => h("input", { type: "number", min, max, value: L[k], onchange: (e) => { L[k] = Math.max(min, Math.min(max, Number(e.target.value) || 0)); e.target.value = L[k]; st.save(); P.clear(); } });
		return [
			h("h3", {}, T("Marks on the bar")),
			h("div", { class: "row" }, h("label", {}, h("input", { type: "checkbox", checked: L.marks !== false, onchange: (e) => set("marks", e.target.checked) }), T("frame the next ability on my bar")),
				T("colours"), sel("palette", [["gold_his_press", T("Gold")], ["crimson_A_gold_pieces", T("Crimson, gold ticks")], ["crimson_B_one_hue", T("Crimson")]])),
			h("h3", {}, T("The strip above the bar")),
			h("div", { class: "row" }, h("label", {}, h("input", { type: "checkbox", checked: L.rail !== false, onchange: (e) => set("rail", e.target.checked) }), T("show the strip")),
				T("size"), sel("railScale", [[75, "75 %"], [100, "100 %"], [110, "110 %"], [125, "125 %"], [150, "150 %"]])),
			h("div", { class: "row" }, T("move it right"), num("railDx", -3000, 3000), T("down"), num("railDy", -3000, 3000), T("pixels"),
				btn(T("Show where"), () => { const rb = P.railBox(); if (!rb || !P.testBoxes([], 4000, rb)) { flash = ""; } }, "mini", T("draws the strip's outline on the game for 4 seconds"))),
			h("p", { class: "dim" }, T("The strip sits above the left end of your top bar. If it covers something, move it.")),
			h("h3", {}, T("If the marks land in the wrong place or size")),
			h("div", { class: "row" }, T("Windows display scale"), sel("overlayScale", [[0, T("automatic")], [100, "100 %"], [125, "125 %"], [150, "150 %"], [175, "175 %"], [200, "200 %"]])),
			h("p", { class: "dim" }, T("Leave on automatic unless \"Test on screen\" draws the boxes away from your icons.")),
			h("h3", {}, T("Language")),
			h("div", { class: "row" }, sel("lang", [["", T("automatic")], ["en", "English"], ["pt", "Português"]])),
			h("h3", {}, T("Your data")),
			h("div", { class: "row" },
				btn(T("Copy everything to the Share box"), () => { ed.share = st.exportAll(); ed.msg = T("All your rotations, bars and settings are in the Share box as one text. Keep it somewhere safe."); tab = "rot"; render(); selectShare(); }, "mini"),
				btn(T("Restore from the Share box"), () => {
					let good = true;
					try { st.importAll(ed.share); } catch (e) { good = false; }
					if (good) { afterRestore(); ed.share = ""; }
					ed.msg = good ? T("Restored.") : T("That text is not a Cruor backup.");
					tab = "rot"; render();
				}, "mini"),
				btn(T("Bring the samples back"), () => { CR.loadSamples(true); render(); }, "mini")),
		];
	}

	// ---- Help ---------------------------------------------------------------------------------------------------------------------------
	function report() {
		const now = CR.now(), rs = reader.status(now), a = window.alt1 || {}, pc = rs.pace;
		const slotName = (sl) => (sl ? `${(st.data.bars[sl.bar] || {}).name || "bar " + (sl.bar + 1)} slot ${sl.col + 1}` : "-");
		const lines = [`Cruor ${CR.VERSION}`, `alt1: ${A.has() ? a.version || "?" : "no"} linked=${A.linked()} pixel=${A.canPixel()} overlay=${A.canOverlay()} capture=${a.captureMethod || "?"} interval=${A.interval()} rsScaling=${a.rsScaling || "?"}`,
			`window: ${A.size().w}x${A.size().h} devicePixelRatio=${window.devicePixelRatio} overlayScale=${st.data.look.overlayScale} strip=${st.data.look.railScale}% storage=${st.ok}`,
			`bars: ${st.data.bars.map((b) => `${b.name} x=${b.x} y=${b.y} size=${b.size} step=${b.pitch} slots=${b.slots.length} set=${b.slots.filter((s) => s.ab).length}`).join(" | ") || "none"}`,
			`reader: looks=${rs.reads} failed=${rs.fails} presses=${rs.sweeps} captures per look=${rs.captures} last=${JSON.stringify(reader.last)}`,
			`pace: ${pc ? `${pc.rate.toFixed(1)} looks a second over the last ${pc.n} looks; a capture takes ${pc.capture.toFixed(0)} ms, a whole look ${pc.look.toFixed(0)} ms` : "not looking right now (press Follow, wait 10 s, then make the report)"}`,
			`following: ${brain.following ? `${brain.combo.set} step ${brain.i}/${brain.steps.length}` : "no"}`,
			"last presses seen (newest last):"];
		const hist = brain.history || [];
		reader.log.slice(-12).forEach((r) => {
			const took = hist.find((x) => x.t === r.t);
			lines.push(`  ${(now - r.t).toFixed(1)} s ago: ${r.slot ? "number on " + slotName(r.slot) : "no number"} (best +${r.gain} px${r.best && !r.slot ? " on " + slotName(r.best) : ""}, ${r.looks} look(s)${r.cut ? ", cut short by the next press" : ""})${took ? " -> taken as " + took.as : ""}`);
		});
		if (!reader.log.length) { lines.push("  none yet"); }
		const hd = hud ? `life bar at x=${hud.life.xl} y=${hud.life.y}; action bar at x=${hud.main.x} y=${hud.main.y} size=${hud.main.size}` : "not found";
		lines.push(`predict: ${st.data.look.predict === false ? "off" : "on"}; screen: ${hd}; reading ${liveBars ? "the bars found on screen" : "the marked bars"}; adrenaline ${adrV == null ? "?" : adrV} %, life ${lifeV == null ? "?" : lifeV} %; style ${predictor.style || "?"} (${predictor.flips} flips)`);
		// 0.4.20: the bar sets: per marked bar, the set number on screen, the set its tags were made on, and an away set's named slots
		lines.push("bar sets: " + (sets ? (sets.info().map((x, i) => `bar ${i + 1}: shows ${x.num == null ? "?" : x.num}, tags made on ${x.home == null ? "?" : x.home}${x.away != null ? `, read by picture (${x.named} of ${x.slots} named)` : ""}`).join("; ") || "no bars") : "not read"));
		// the decision log, in CRUOR's own shape (logs/predict_decisions_YYYYMMDD.jsonl): one JSON line per gold change, oldest first
		const dl = decisions();
		lines.push(`predict decisions (JSONL, ${dl.length} lines, oldest first):`);
		for (const x of dl) { lines.push(x); }
		return lines.join("\n");
	}
	function viewHelp() {
		return [
			h("h3", {}, T("Three steps")),
			h("p", {}, T("1. My bars: take a picture, click your bar's first and last icon, check what Cruor recognised, Save.")),
			h("p", {}, T("2. Rotations: pick a sample, build one from the pictures, or paste one into the Share box.")),
			h("p", {}, T("3. Play: choose the rotation and press Follow. The frame on your bar is the next press; its three pieces light one per game tick; the strip shows what comes after.")),
			h("h3", {}, T("What you see")),
			h("p", {}, T("A frame with three pieces on top = your next press, counting the ticks. A closed bright frame = press now. A long tab = the press after, a short tab = the one after that. An ember ring or dot = swap that first. A red chip = you pressed something the rotation did not have next.")),
			h("h3", {}, T("What it needs")),
			h("p", {}, T("The cooldown numbers shown on the action bar (game settings), the bar visible, and the game not minimised. Shrink this window when you play: only the top card stays.")),
			h("h3", {}, T("Bar sets")),
			h("p", {}, T("The abilities you set in My bars belong to the bar set you marked them on (the number at the bar's right end). When a bar shows another set, Glacies reads that set's abilities from their pictures and remembers them, with nothing to click. The first time on a new set, give it a second out of combat: an icon on cooldown cannot always be read. An ability set by hand that has no picture (a weapon's special, the necklace's special) is only known on its own set.")),
			h("h3", {}, T("What it does not do")),
			h("p", {}, T("Cruor only looks at the game and draws on top of it. It cannot press keys or click, it does not choose abilities for you (it follows the text you gave it), and it sends nothing over the internet. Alt1 is not made or endorsed by Jagex: using it is your own choice.")),
			h("p", { class: "dim" }, `${T("Ability pictures")}: ${CR.ICON_SET}. RuneScape and its images are © Jagex Ltd.`),
			h("h3", {}, T("Something wrong?")),
			h("p", {}, T("Press the button, copy the text and send it to whoever gave you Cruor.")),
			h("div", { class: "row" }, btn(T("Make a report"), () => { const t = $("rep"); t.value = report(); t.focus(); t.select(); $("repmsg").textContent = ""; }),
				btn(T("Copy it"), () => {
					const t = $("rep");
					if (!t.value) { t.value = report(); }
					t.focus(); t.select();
					// 0.3.4 (SONET's live run: neither this button nor Ctrl+C reached the clipboard inside Alt1): every way there is, in turn
					let ok = false;
					try { if (window.alt1 && typeof alt1.setClipboard === "function") { ok = alt1.setClipboard(t.value) !== false; } } catch (e) { ok = false; }
					if (!ok) { try { ok = document.execCommand("copy"); } catch (e) { ok = false; } }
					const say = (done) => { $("repmsg").textContent = done ? T("Copied: paste it in a message.") : T("Could not copy inside Alt1: use Save as a file."); };
					if (!ok && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t.value).then(() => say(true), () => say(false)); } else { say(ok); }
				}, "mini"),
				btn(T("Save as a file"), () => {
					const t = $("rep");
					if (!t.value) { t.value = report(); }
					const a = document.createElement("a");
					a.href = "data:text/plain;charset=utf-8," + encodeURIComponent(t.value);
					a.download = `cruor-report-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.txt`;
					document.body.appendChild(a); a.click(); a.remove();
					$("repmsg").textContent = T("Saved to your Downloads folder (or Alt1 asks where).");
				}, "mini", T("the report and the predict log as a text file")),
				h("span", { id: "repmsg", class: "dim" })),
			h("textarea", { id: "rep", readonly: true }),
		];
	}

	// ---- start --------------------------------------------------------------------------------------------------------------------------
	function start() {
		st.load();
		CR.loadSamples(false);
		wire();
		A.identify();
		reader.setBars(st.readerBars());
		tab = st.data.bars.length ? "play" : "bars";
		render();
		startPredict();
		if (A.has()) { alt1.events = alt1.events || {}; alt1.events.alt1pressed = alt1.events.alt1pressed || []; alt1.events.alt1pressed.push(onAlt1); }
		setInterval(() => { if (tab === "play") { const ul = document.querySelector("ul.status"); if (ul) { ul.replaceChildren(...statusItems().map(([ok, text]) => h("li", { class: ok ? "ok" : "no" }, text))); } } }, 1000);
		// 0.4.8: bare '2' locks Predict ON (stops any followed combo); bare '-' toggles Follow on the matching '-' combo (Felca Magic Tumeken 1-min vs Ranged Dark Bow) — read & draw only.
		window.addEventListener("keydown", (e) => {
			if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) { return; }
			const tg = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
			if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") { return; }
			if (e.key === "2") { e.preventDefault(); keyPredict(); return; }
			if (e.key !== "-") { return; }
			if (keyFollow()) { e.preventDefault(); }
		});
		window.addEventListener("beforeunload", () => { try { P.clear(); } catch (e) { /* closing */ } });
	}
	CR.ui = { alt1pressed: onAlt1, render, follow, stop, report, predictRot, state: { ed, bw }, setTab: (t) => { tab = t; render(); }, pick: (name, part) => { playSet = name; playPart = part | 0; },
		// 0.4.8: the same two shortcuts, callable from outside this file; armed() = Predict is on (the app's Alt+1 state).
		keys: { predict: keyPredict, follow: keyFollow, target: keyFollowTarget, armed: () => st.data.look.predict !== false || !!brain.following } };
	if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
