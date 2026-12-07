"use strict";
// brain.js - the local brain: walks the typed rotation as the player presses, and says what to paint. It never chooses an ability:
// the order is exactly the text the player typed. (No predict, no priorities, nothing is pressed.)
// The walking rules are Cruor's guide mode (cruor_guide.Guide.advance), fed by the screen reader in place of the game log:
//   - a press that is the next step, or one of the two after it (a skipped step), moves on;
//   - inside "basics xN" any other press counts as one of the basics, but a spender there is off plan;
//   - a rotation press that fits nowhere is flagged "off-plan" for 4 s and the place does not move.
// What the screen cannot name (a basic, a special, a very short cooldown) is taken as the expected step.
(function () {
	const CR = (window.CR = window.CR || {});
	const OFFPLAN_S = 4.0;
	const BASICS = ["magic_basic", "ranged_basic", "melee_basic"];

	CR.Brain = class {
		// slotOf(abilityId) -> { rect: [x, y, w, h], key, pic } or null : where that ability is on the player's own bars
		constructor(opts) {
			opts = opts || {};
			this.slotOf = opts.slotOf || (() => null);
			this.lang = opts.lang || (() => "en");
			this.loop = opts.loop !== false;                    // at the end: start over (his guide's way) or stop
			this.idleRestart = opts.idleRestart == null ? 20 : opts.idleRestart;    // seconds without a press before it goes back to step 1 (0 = never)
			this.following = false; this.combo = null; this.steps = []; this.starts = [];
			this.clear();
		}
		clear() {
			this.i = 0; this.basicsLeft = null; this.offplan = null; this.snap = null; this.assumed = null;
			this.due = CR.now(); this.lastSweep = 0; this.presses = 0; this.done = false; this.history = [];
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
			if (d > 0) { this.advanceExpected(); this.wrap(); }
			else {
				let j = this.i - 1;
				while (j >= 0 && this.isNote(this.steps[j])) { j--; }
				this.i = Math.max(0, j); this.basicsLeft = null;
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
				j++;
			}
			if (!out.length) { return null; }
			let partI = 0;
			this.starts.forEach((s, k) => { if (s[0] <= this.i) { partI = k; } });
			const part = this.starts[partI] ? this.starts[partI][1] : "";
			const done = steps.slice(0, this.i).reduce((n, s) => n + (CR.isPress(s) || s.kind === "basic" ? 1 : 0), 0);
			const set = this.combo.set || "Rotation";
			return {
				active: true, mode: "guide", plan: set, title: part && part !== set ? `${set} · ${part}` : set,
				part_i: this.part + partI + 1, part_n: this.part + Math.max(1, this.starts.length), idx: done + 1, n: this.nPress, style,
				steps: out, swaps, extras: [], alt: null,
				offplan: this.offplan && now - this.offplan.t <= OFFPLAN_S ? this.offplan : null, tick_epoch: this.due,
			};
		}
	};
})();
