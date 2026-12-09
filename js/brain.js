"use strict";
// brain.js - the local brain: walks the typed rotation as the player presses, and says what to paint. It never chooses an ability:
// the order is exactly the text the player typed. (No predict, no priorities, nothing is pressed.)
// The walking rules are Cruor's guide mode (cruor_guide.Guide.advance), fed by the screen reader in place of the game log:
//   - a press that is the next step, or one of the two after it (a skipped step), moves on;
//   - inside "basics xN" any other press counts as one of the basics, but a spender there is off plan;
//   - a rotation press that fits nowhere is flagged "off-plan" for 4 s and the place does not move.
// What the screen cannot name (a basic, a special, a very short cooldown) is taken as the expected step.
// 0.4.10 STRICT, for the rotation Predict runs (viaPredict; his 12-09 Revolution clips: "predict jumps with every cast on revo ... it targets
// skills on cooldown, it should remain always on the best options till they are cast"):
//   - a step is done only when THAT ability is seen cast (its slot's countdown number appears); a press the screen cannot name moves
//     nothing, unless the step it stands on never shows a number (a special, EoF, a basic);
//   - the step shown first is the first one not done whose ability is ready (no countdown on its slot): one on cooldown is passed over
//     and waits, it is not dropped;
//   - a later step cast early is marked done, so it is not asked for again while it cools; a step passed by STALE_N later casts in the
//     same lap is dropped (Revolution never casts some abilities: clip 2 sat 8.5 s on a ready Smoke Tendrils).
(function () {
	const CR = (window.CR = window.CR || {});
	const OFFPLAN_S = 4.0;
	const BASICS = ["magic_basic", "ranged_basic", "melee_basic"];
	const STALE_N = 4, LAP_TAIL = 4, LATE_S = 3.0, SPEC_DROP = 20, SPEC_DUP_S = 3.0, SPEC_WAIT_S = 1.2, BUFF_DUP_S = 4.0;

	CR.Brain = class {
		// slotOf(abilityId) -> { rect: [x, y, w, h], key, pic } or null : where that ability is on the player's own bars
		constructor(opts) {
			opts = opts || {};
			this.slotOf = opts.slotOf || (() => null);
			this.cooling = opts.cooling || null;                // (abilityId) -> true while its slot shows a countdown number (strict mode)
			this.lang = opts.lang || (() => "en");
			this.loop = opts.loop !== false;                    // at the end: start over (his guide's way) or stop
			this.idleRestart = opts.idleRestart == null ? 20 : opts.idleRestart;    // seconds without a press before it goes back to step 1 (0 = never)
			this.following = false; this.combo = null; this.steps = []; this.starts = [];
			this.clear();
		}
		clear() {
			this.i = 0; this.basicsLeft = null; this.offplan = null; this.snap = null; this.assumed = null;
			this.due = CR.now(); this.lastSweep = 0; this.presses = 0; this.done = false; this.history = [];
			this.doneSet = new Set(); this.sweepAb = null; this.altAb = null; this.specT = {}; this.lastNamed = null; this.dropAt = null;
		}
		// follow a rotation from one of its parts to its end
		follow(combo, part) {
			this.combo = combo; this.part = part | 0;
			this.steps = []; this.starts = [];
			combo.parts.slice(this.part).forEach((p) => { this.starts.push([this.steps.length, p.name]); this.steps.push(...p.steps); });
			this.nPress = this.steps.reduce((n, s) => n + (CR.isPress(s) || s.kind === "basic" ? 1 : 0), 0);
			this.following = this.nPress > 0;
			this.clear();
			return this.following;
		}
		stop() { this.following = false; this.snap = null; }
		restart() { if (this.following || this.done) { this.following = this.nPress > 0; this.clear(); } }

		// ---- walking -----------------------------------------------------------------------------------------------------------------
		isNote(st) { return st.kind === "gear" || st.kind === "note"; }
		matches(st, name) { return st.kind === "ab" ? CR.family(st.ab) === CR.family(name) : st.kind === name; }
		spender(name) { const a = CR.ability(name); return !!a && (a.k === "ultimate" || a.k === "enhanced"); }
		rotationPress(name) { if (name === "wspec" || name === "eof") { return true; } const a = CR.ability(name); return !!a && a.k !== "utility" && a.style !== "other"; }
		aheadNames(j, n) {
			const out = new Set();
			for (n = n || 3; j < this.steps.length && out.size < n; j++) { if (this.steps[j].kind === "ab") { out.add(CR.family(this.steps[j].ab)); } }
			return out;
		}
		nextPress(j) { while (j < this.steps.length && this.isNote(this.steps[j])) { j++; } return j; }
		get strict() { return this.viaPredict === true; }

		// ---- strict (Predict's loop) --------------------------------------------------------------------------------------------------
		stepReady(st) { return !(st.kind === "ab" && this.cooling && this.cooling(st.ab)); }
		// the step to show first: the first not done whose ability is ready; all of them cooling = the first not done
		targetJ() {
			let first = -1, left = 0;
			for (let j = this.i; j < this.steps.length; j++) {
				const st = this.steps[j];
				if (this.isNote(st) || this.doneSet.has(j)) { continue; }
				if (first < 0) { first = j; }
				if (this.stepReady(st)) { return j; }
				left++;
			}
			// 0.4.16 (his 12-09 dummy log: the gold sat on the lap's last step, Dragon Breath, through 15 -> 11 s of cooldown): when the few
			// steps left in this lap are ALL on cooldown, they were cast already; the lap ends and the gold goes to the next lap's first
			// ready step. Only at a lap's tail (LAP_TAIL steps or fewer): mid-lap, everything cooling for a moment is normal.
			if (first >= 0 && left <= LAP_TAIL && this.loop && !this.tailing) {
				for (let j = first; j < this.steps.length; j++) { if (!this.isNote(this.steps[j])) { this.doneSet.add(j); } }
				this.tailing = true; this.settle(); const j = this.targetJ(); this.tailing = false;
				return j;
			}
			return first;
		}
		// the place moves past every step done; after the last: a new lap (or the end)
		settle() {
			for (;;) { const j = this.nextPress(this.i); if (j < this.steps.length && this.doneSet.has(j)) { this.i = j + 1; continue; } break; }
			if (this.nextPress(this.i) < this.steps.length) { return; }
			if (this.loop) { this.i = 0; this.basicsLeft = null; this.doneSet = new Set(); } else { this.following = false; this.done = true; }
		}
		// `name` was seen cast: the nearest step of it not done yet in this lap is done. true / false = off plan / null = not a rotation press
		markCast(name) {
			for (let j = this.i; j < this.steps.length; j++) {
				const st = this.steps[j];
				if (this.isNote(st) || this.doneSet.has(j) || st.kind === "basic" || !this.matches(st, name)) { continue; }
				this.doneSet.add(j);
				for (let k = this.i; k < j; k++) {                       // a step left behind by STALE_N later casts is dropped
					if (this.isNote(this.steps[k]) || this.doneSet.has(k)) { continue; }
					let later = 0;
					this.doneSet.forEach((d) => { if (d > k) { later++; } });
					if (later >= STALE_N) { this.doneSet.add(k); }
				}
				this.settle();
				return true;
			}
			return this.rotationPress(name) ? false : null;
		}
		// ---- 0.4.11 the purple (his 12-09: "it has to always have another option in case sunshine isnt available, in purple, this other
		// option then triggers the next stage of the golden outline, it has to fit the adrenaline at the moment and be optimal"):
		// the planner's own priority list (CRUOR's _pick) over what is on the bars, not cooling, and paid by the adrenaline read now;
		// the gold step's ability is left out (an ultimate in gold leaves out every ultimate, as the planner's purple does).
		styleOf(st) { const a = st && st.kind === "ab" ? CR.ability(st.ab) : null; return (a && a.style) || "magic"; }
		altFor(j) {
			const core = CR.predictCore, st = j >= 0 ? this.steps[j] : null;
			if (!core || !st) { return null; }
			const style = this.styleOf(st), lst = core.PRIORITY[style] || [], ults = core.ULTS[style] || [];
			const idOfNm = (nm) => core.idOf(nm), slotNm = (nm) => this.slotOf(idOfNm(nm));
			const goldNames = lst.map((e) => e[0]).filter((nm) => (st.kind === "ab" ? CR.family(idOfNm(nm)) === CR.family(st.ab) : idOfNm(nm) === st.kind));
			const exclude = goldNames.some((nm) => ults.includes(nm)) ? ults.concat(goldNames) : goldNames;
			const ready = (nm) => { const id = idOfNm(nm); return !!slotNm(nm) && !(this.cooling && this.cooling(id)); };
			// 0.4.12 (his "lack of adren can screw the readings"): no adrenaline read = 0 %, so the purple is always one he can pay
			const adr = this.adr == null || Number.isNaN(Number(this.adr)) ? 0 : Math.max(0, Math.min(100, Number(this.adr)));
			const got = core.pick(style, ready, adr, { n: 1, exclude });
			if (!got.length) { return null; }
			const id = idOfNm(got[0]), slot = slotNm(got[0]), a = CR.ability(id);
			return { id, name: a ? CR.abilityName(a, this.lang()) : got[0], rect: slot ? slot.rect : null };
		}
		// a cast of the purple: the gold step is passed (the gold moves to the next stage), then the cast counts as usual
		takeAlt(name) {
			if (!this.altAb || CR.family(this.altAb) !== CR.family(name)) { return false; }
			const j = this.targetJ(), st = j >= 0 ? this.steps[j] : null;
			if (!st || (st.kind === "ab" && this.matches(st, name))) { return false; }
			this.doneSet.add(j); this.settle();
			return true;
		}
		strictIdent(abId, numbered) {
			const h = this.history[this.history.length - 1];
			if (numbered && abId) {
				if (this.sweepAb && CR.family(this.sweepAb) === CR.family(abId)) { return; }   // already counted from its countdown
				this.sweepAb = abId; this.lastNamed = { ab: abId, t: this.lastSweep };
				const took = this.takeAlt(abId);
				let r = this.markCast(abId);
				if (took && r === false) { r = true; }                              // the purple stood in for the gold: never off plan
				if (r === false) { this.offplan = { name: CR.abilityName(CR.ability(abId), this.lang()), t: CR.now() }; }
				if (h) { h.seen = abId; h.as = r ? abId : (r === false ? "off-plan" : "ignored"); }
				return;
			}
			if (h) { h.seen = numbered ? "?" : null; }
			if (numbered || this.sweepAb) { return; }
			const j = this.targetJ(), st = j >= 0 ? this.steps[j] : null;   // no number: only a step that never shows one may take it
			if (!st || st.kind === "ab") { return; }
			if ((st.kind === "wspec" || st.kind === "eof") && Math.abs(this.lastSweep - (this.specT[st.kind] || -1e9)) <= SPEC_DUP_S) { return; }
			if (st.kind === "wspec" || st.kind === "eof") { this.specT[st.kind] = this.lastSweep; }
			if (st.kind === "basic") {
				const left = (j === this.i && this.basicsLeft != null ? this.basicsLeft : st.count || 1) - 1;
				if (left > 0) { this.basicsLeft = left; if (h) { h.as = "basic"; } return; }
				this.basicsLeft = null;
			}
			this.doneSet.add(j); this.settle();
			if (h) { h.as = st.kind; }
		}
		// 0.4.13 (his "fails to do eof attack", "doesnt follow the godly dps loop to the end"): a special attack shows NO countdown number
		// (its slot only goes dark, and the other special darkens with it), and an EoF special may not even darken the bar like a press.
		// What it always does is spend adrenaline. So: adrenaline falling by SPEC_DROP or more within a second, that no ability named in
		// the last 1.5 s paid for, is a special. It is the gold's special, else the purple's, else the nearest special step not done yet.
		costOf(id) {
			const core = CR.predictCore;
			if (!core) { return 0; }
			for (const lst of Object.values(core.PRIORITY)) { const e = lst.find((x) => core.idOf(x[0]) === id || CR.family(core.idOf(x[0])) === CR.family(id)); if (e) { return Number(e[1]) || 0; } }
			return 0;
		}
		// the drop is only noted here; it is judged SPEC_WAIT_S later (a named ability's countdown shows up to ~1 s after its cost was paid)
		onAdrDrop(ts, drop) {
			if (!this.following || !this.strict || !(drop >= SPEC_DROP)) { return false; }
			if (!this.dropAt || drop > this.dropAt.drop) { this.dropAt = { t: this.dropAt ? this.dropAt.t : ts, drop }; }
			return true;
		}
		tickDrop(now) {
			const d = this.dropAt;
			if (!d || now - d.t < SPEC_WAIT_S) { return null; }
			this.dropAt = null;
			return this.judgeDrop(d.t, d.drop);
		}
		judgeDrop(ts, drop) {
			if (!this.following || !this.strict) { return null; }
			const ln = this.lastNamed;
			if (ln && Math.abs(ln.t - ts) <= 1.0 && this.costOf(ln.ab) >= drop - 10) { return null; }   // the press named at that same moment paid for it
			const j = this.targetJ(), gold = j >= 0 ? this.steps[j] : null;
			let kind = null;
			// 0.4.15 (his 12-09 clip: the gold sat on Wild Magic, whose slot shows only the clock, never a number): an unexplained drop that
			// matches the gold ability's own cost (within 12 %) is the gold; the same for the purple
			const fits = (id) => { const c = this.costOf(id); return c >= 15 && Math.abs(c - drop) <= 12; };
			if (gold && gold.kind === "ab" && fits(gold.ab)) {
				if (Math.abs(ts - (this.specT[gold.ab] || -1e9)) <= SPEC_DUP_S) { return null; }
				this.specT[gold.ab] = ts; this.lastNamed = { ab: gold.ab, t: ts };
				const r = this.markCast(gold.ab);
				return r ? gold.ab : null;
			}
			if (this.altAb && this.altAb !== "wspec" && this.altAb !== "eof" && fits(this.altAb)) {
				const a = this.altAb;
				if (Math.abs(ts - (this.specT[a] || -1e9)) <= SPEC_DUP_S) { return null; }
				this.specT[a] = ts; this.lastNamed = { ab: a, t: ts };
				const took = this.takeAlt(a), r = this.markCast(a);
				return r || took ? a : null;
			}
			if (gold && (gold.kind === "wspec" || gold.kind === "eof")) { kind = gold.kind; }
			else if (this.altAb === "wspec" || this.altAb === "eof") { kind = this.altAb; }
			else {
				for (let k = this.i; k < this.steps.length; k++) {
					const st = this.steps[k];
					if (!this.doneSet.has(k) && (st.kind === "wspec" || st.kind === "eof")) { kind = st.kind; break; }
				}
			}
			if (!kind || Math.abs(ts - (this.specT[kind] || -1e9)) <= SPEC_DUP_S) { return null; }
			this.specT[kind] = ts;
			const took = this.takeAlt(kind);
			const r = this.markCast(kind);
			const h = this.history[this.history.length - 1];
			if (h && !h.as) { h.as = kind; h.seen = "adrenaline"; }
			return r || took ? kind : null;
		}
		// 0.4.14 (his 12-09 "they can be tracked by their buffs"): a buff that APPEARS on his buff bar is the cast that gives it. The
		// Instability buff = the FSoA special (no number of its own); Sunshine / Tsunami / Runic Charge / Sonic Wave as a second witness
		// to their countdown (a missed number no longer stalls the loop). Counted once: a cast already seen in the last 4 s is not again.
		onBuffStart(buff, ts) {
			if (!this.following || !this.strict) { return null; }
			const MAP = { instability: "wspec", greater_sunshine: "greater_sunshine", tsunami: "tsunami", runic_charge: "runic_charge", sonic_wave: "greater_sonic_wave" };
			const name = MAP[buff];
			if (!name) { return null; }
			if (name === "wspec" || name === "eof") {
				if (Math.abs(ts - (this.specT[name] || -1e9)) <= BUFF_DUP_S) { return null; }
				this.specT[name] = ts;
			} else {
				const ln = this.lastNamed;
				if (ln && CR.family(ln.ab) === CR.family(name) && Math.abs(ts - ln.t) <= BUFF_DUP_S) { return null; }
				if (Math.abs(ts - (this.specT[name] || -1e9)) <= BUFF_DUP_S) { return null; }   // 0.4.15: Runic Charge's own countdown came first
				this.lastNamed = { ab: name, t: ts }; this.specT[name] = ts;
			}
			const took = this.takeAlt(name);
			const r = this.markCast(name) || took;
			return r ? name : null;
		}
		// a slot's countdown number started (the look loop checks every rotation ability): a cast the 0.3-0.9 s look missed
		onCoolStart(ts, abId) {
			if (!this.following || !this.strict || !abId) { return; }
			const offGcd = !!(CR.ability(abId) && CR.ability(abId).k === "utility");   // 0.4.15: Runic Charge rides along with a GCD press
			if (ts - this.lastSweep > LATE_S || (this.sweepAb && !offGcd)) { return; }
			if (offGcd && Math.abs(ts - (this.specT[abId] || -1e9)) <= LATE_S + 1) { return; }
			if (offGcd) { this.specT[abId] = ts; } else { this.sweepAb = abId; this.lastNamed = { ab: abId, t: this.lastSweep }; }
			const h = this.history[this.history.length - 1];
			const took = this.takeAlt(abId);
			const r = this.markCast(abId) || took;
			if (h && r) { h.seen = abId; h.as = abId; }
		}
		// after the last press: start over, or finish
		wrap() {
			if (this.nextPress(this.i) < this.steps.length) { return; }
			if (this.loop) { this.i = 0; this.basicsLeft = null; }
			else { this.following = false; this.done = true; }
		}
		// one ability the player used, by name. true = moved on, false = off plan, null = not a rotation press (never flagged)
		advance(name) {
			const steps = this.steps;
			let j = this.i, presses = 0;
			while (j < steps.length && presses < 3) {
				const st = steps[j];
				if (this.isNote(st)) { j++; continue; }
				if (st.kind === "basic") {
					if (presses === 0 && !this.aheadNames(j + 1).has(CR.family(name))) {
						if (this.spender(name)) { return false; }
						const left = (this.basicsLeft != null ? this.basicsLeft : st.count || 1) - 1;
						if (left <= 0) { this.i = j + 1; this.basicsLeft = null; } else { this.i = j; this.basicsLeft = left; }
						return true;
					}
					j++; presses++; continue;
				}
				if (this.matches(st, name)) { this.i = j + 1; this.basicsLeft = null; return true; }
				j++; presses++;
			}
			return this.rotationPress(name) ? false : null;
		}
		// a press the screen could not name: it is taken as the expected step
		advanceExpected() {
			const j = this.nextPress(this.i);
			if (j >= this.steps.length) { return null; }
			const st = this.steps[j];
			if (st.kind === "basic") {
				const left = (this.basicsLeft != null ? this.basicsLeft : st.count || 1) - 1;
				if (left <= 0) { this.i = j + 1; this.basicsLeft = null; } else { this.i = j; this.basicsLeft = left; }
			} else { this.i = j + 1; this.basicsLeft = null; }
			return st;
		}
		ticksOf(st) {
			if (st && st.kind === "ab") { const a = CR.ability(st.ab); if (a && a.ch) { return Math.max(3, a.ch); } }
			return 3;
		}

		// ---- what the reader saw ------------------------------------------------------------------------------------------------------
		// the bar went dark: an ability was used. Move on at once (the strip slides on the press); the name follows a moment later.
		onSweep(ts) {
			if (!this.following) { return; }
			if (this.strict) {                                                   // strict: nothing moves until the press is named
				this.snap = { i: this.i, basicsLeft: this.basicsLeft }; this.sweepAb = null;
				const j = this.targetJ();
				this.lastSweep = ts; this.presses++;
				this.due = ts + this.ticksOf(j >= 0 ? this.steps[j] : null) * CR.TICK;
				this.history.push({ t: ts, as: null, seen: null });
				return;
			}
			this.snap = { i: this.i, basicsLeft: this.basicsLeft };
			const st = this.advanceExpected();
			this.assumed = st;
			this.lastSweep = ts; this.presses++;
			this.due = ts + this.ticksOf(st) * CR.TICK;
			this.history.push({ t: ts, as: st ? (st.ab || st.kind) : null, seen: null });
			this.wrap();
		}
		// which slot showed a new countdown number (abId = the ability set on that slot, or null), or no number at all (numbered = false)
		onIdent(ts, abId, numbered) {
			if (!this.snap) { return; }
			if (this.strict) { this.snap = null; this.strictIdent(abId, numbered); return; }
			const snap = this.snap, st = this.assumed;
			this.snap = null;
			const h = this.history[this.history.length - 1];
			if (h) { h.seen = numbered ? (abId || "?") : null; }
			if (!numbered) { return; }                                             // nothing to go on: the expected step stands
			if (abId && st && st.kind !== "basic" && this.matches(st, abId)) { return; }   // confirmed
			if (!abId) {
				// a slot with no ability set was used. If the expected ability IS on the bars, its own number would have shown: off plan.
				if (st && st.kind === "ab" && this.slotOf(st.ab)) { this.rollback(snap); this.offplan = { name: "another ability", t: CR.now() }; }
				return;
			}
			this.rollback(snap);
			const r = this.advance(abId);
			if (r === false) { this.offplan = { name: CR.abilityName(CR.ability(abId), this.lang()), t: CR.now() }; }
			const a = CR.ability(abId);
			this.due = this.lastSweep + Math.max(3, (a && a.ch) || 3) * CR.TICK;
			if (h) { h.as = r ? abId : (r === false ? "off-plan" : "ignored"); }
			this.wrap();
		}
		rollback(snap) { this.i = snap.i; this.basicsLeft = snap.basicsLeft; this.following = this.nPress > 0; this.done = false; }
		// by hand: one press forward or back
		nudge(d) {
			if (!this.following) { return; }
			if (d > 0 && this.strict) { const j = this.targetJ(); if (j >= 0) { this.doneSet.add(j); this.settle(); } }
			else if (d > 0) { this.advanceExpected(); this.wrap(); }
			else {
				let j = this.i - 1;
				while (j >= 0 && this.isNote(this.steps[j])) { j--; }
				this.i = Math.max(0, j); this.basicsLeft = null;
				this.doneSet.forEach((k) => { if (k >= this.i) { this.doneSet.delete(k); } });
				while (this.i > 0 && this.isNote(this.steps[this.i - 1])) { this.i--; }
			}
			this.due = CR.now(); this.snap = null;
		}
		// Call a few times a second: a fight that ended puts the rotation back at its first step.
		// busy = the last moment the reader saw the global cooldown running (reader.lastBusy). With it, presses the reader missed (a game
		// drawing few frames) no longer look like "the fight ended": on the first live run this reset fired in the middle of a rotation.
		// It holds the reset back for three times the wait at most (a bar left dark for another reason must not block it for good).
		idle(busy) {
			if (!this.following || !(this.idleRestart > 0) || this.presses <= 0) { return; }
			const now = CR.now(), since = now - this.lastSweep;
			if (since <= this.idleRestart) { return; }
			if (busy && now - busy <= this.idleRestart && since <= 3 * this.idleRestart) { return; }
			this.clear();
		}

		// ---- what to paint (the same shape CRUOR's own page is fed) ---------------------------------------------------------------------
		slotForStep(st) {
			if (st.kind === "ab") { return this.slotOf(st.ab); }
			if (st.kind === "wspec" || st.kind === "eof") { return this.slotOf(st.kind); }
			if (st.kind === "basic") { for (const b of BASICS) { const s = this.slotOf(b); if (s) { return s; } } }
			return null;
		}
		state() {
			if (!this.following) { return null; }
			const now = CR.now(), steps = this.steps, out = [], swaps = [];
			let gear = null, j = this.i, style = null;
			// strict: the ready target first, then the ones it passed over (still cooling: next once ready), then the steps after it
			let order = null, oi = 0;
			if (this.strict) {
				const t = this.targetJ(), after = [], before = [];
				for (let k = this.i; k < steps.length; k++) {
					if (this.doneSet.has(k) || k === t) { continue; }
					if (this.isNote(steps[k])) { if (k > t) { after.push(k); } continue; }
					(k < t ? before : after).push(k);
				}
				order = t >= 0 ? [t].concat(before, after) : [];
				j = order.length ? order[0] : steps.length;
			}
			while (j < steps.length && out.length < 5) {
				const st = steps[j];
				if (this.isNote(st)) {
					gear = gear ? `${gear} + ${st.name}` : st.name;
					if (!out.length) {                                          // what to swap before the next press: ring its slot if it is on a bar
						for (const nm of st.name.split(" + ")) {
							const a = CR.findAbility(nm), s = a && this.slotOf(a.id);
							if (s && swaps.length < 2) { swaps.push({ name: nm, rect: s.rect, pic: s.pic || null, icon: a.icon ? `icons/${a.icon}` : null }); }
						}
					}
				} else {
					const slot = this.slotForStep(st), a = st.kind === "ab" ? CR.ability(st.ab) : null;
					let name = st.name, key = slot ? slot.key || "" : "";
					if (a) { name = CR.abilityName(a, this.lang()); if (!style) { style = a.style; } }
					if (st.kind === "basic") {
						const left = j === this.i && this.basicsLeft != null ? this.basicsLeft : st.count || 1;
						name = left > 1 ? `Basic x${left}` : "Basic";
						if (left > 1) { key = `${key} ×${left}`.trim(); }           // the chip under its tile: "1 x9"
					}
					out.push({ name, kind: st.kind, rect: slot ? slot.rect : null, key, pic: slot ? slot.pic || null : null,
						icon: a && a.icon ? `icons/${a.icon}` : null, fire: this.due + out.length * CR.GCD, gear, tag: CR.specLabel(st) });
					gear = null;
				}
				if (order) { oi++; j = oi < order.length ? order[oi] : steps.length; } else { j++; }
			}
			if (!out.length) { return null; }
			const alt = this.strict ? this.altFor(this.targetJ()) : null;
			this.altAb = alt ? alt.id : null;
			let partI = 0;
			this.starts.forEach((s, k) => { if (s[0] <= this.i) { partI = k; } });
			const part = this.starts[partI] ? this.starts[partI][1] : "";
			let done = steps.slice(0, this.i).reduce((n, s) => n + (CR.isPress(s) || s.kind === "basic" ? 1 : 0), 0);
			if (this.strict) { this.doneSet.forEach((k) => { if (k >= this.i) { done++; } }); }
			const set = this.combo.set || "Rotation";
			return {
				active: true, mode: "guide", plan: set, title: part && part !== set ? `${set} · ${part}` : set,
				part_i: this.part + partI + 1, part_n: this.part + Math.max(1, this.starts.length), idx: done + 1, n: this.nPress, style,
				steps: out, swaps, extras: [], alt: alt ? { name: alt.name, rect: alt.rect } : null,
				offplan: this.offplan && now - this.offplan.t <= OFFPLAN_S ? this.offplan : null, tick_epoch: this.due,
			};
		}
	};
})();
