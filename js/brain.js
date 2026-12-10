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
	// 0.4.18, the loop looks ahead (his 12-09 "predict must predict the best path towards the optimal dpm rotations"):
	//   OPENERS = the ultimate a burst window starts with. The rotation is written from it, so it is never given up for a lap.
	//   HOLD_S  = with the opener this close to ready, the casts that come once a window (ultimates, the two specials) wait for it.
	const HOLD_S = 8.0;
	//   NEAR_ADR = a gold this close to payable (three basics) is held and built for; further away it is passed over and waits.
	//             From the replay of his own fight of 12-09 03:18 (dev/sim_loop.js, clip 0618; Revolution on): the bar stayed between
	//             2 % and 69 % for a minute, so holding the gold on Sunshine (94 %) whatever the distance kept it there for 55.8 s.
	const NEAR_ADR = 27;
	//   NEAR_HOLD_S = how long a near gold is held: the time those three basics take. Still unpaid after that (Revolution spent the
	//             bar meanwhile: the same replay kept the gold 7.8 s on the Legatus special), it is passed over and waits like a far one.
	const NEAR_HOLD_S = 5.4;
	//   SAVING for the opener (dev/sim_path.js: a player who follows the 0.4.16 loop casts Sunshine once in ten minutes, because each
	//   spender it asks for is paid with the adrenaline Sunshine needs; his own films of 12-09 show the same: Sunshine ready for a
	//   minute and the bar never over 69 %). A spender waits when paying it would leave the bar short of the opener at the moment the
	//   opener is ready again, counting BASIC_ADR for every global cooldown until then. And when the opener IS ready again, a new lap
	//   starts: the rotation is written from it.
	//   BASIC_ADR   = what a basic gives (his films: 42 of 65 gains were +9);
	//   OPENER_CD_S = the opener's cooldown (Sunshine: wiki), used only while the seconds on its slot cannot be read;
	//   WRAP_S      = how long the opener's slot must show no countdown before the new lap starts (one flickering look is not enough).
	//   SAVE_SLACK  = a spender is still let through when it leaves the bar this much short (one basic): the opener then comes one
	//                 press late at worst, against adrenaline thrown away over a full bar while waiting for it.
	const BASIC_ADR = 9, OPENER_CD_S = 60, WRAP_S = 0.6, SAVE_SLACK = 9;
	//   SPEC_CD_S   = a special attack shows no countdown on its slot. For this long after the loop last saw one cast it is taken as
	//                 cooling (the FSoA special: 60 s, wiki; the Legatus one about 58 s by its debuff). A little short on purpose:
	//                 asked for a few seconds early does no harm, hidden while ready would.
	const SPEC_CD_S = 55;
	const OPENERS = new Set(["greater_sunshine", "sunshine", "greater_deaths_swiftness", "deaths_swiftness", "berserk"]);
	//   FLOW (magic, since the 2 March 2026 update; wiki read 12-09): a Sonic Wave that hits makes the next enhanced or ultimate
	//   magic ability within 9 s cost less: 10 (Sonic Wave) or 20 (Greater), and 35 / 45 when Runic Charge was cast before it (its
	//   charge lasts 15 s, or until Sonic Wave, Dragon Breath or Concentrated Blast takes it). Specials are not discounted and do
	//   not use it up. His films of 12-09: Wild Magic cost 4-5 instead of 25 right after a Sonic Wave, three times of three, and was
	//   cast once at a 22 % bar. The bar tag cannot tell Sonic Wave from the Greater one, so the SMALLER discount is counted:
	//   the loop then never calls a cast payable that the game keeps dark.
	//   Which one is on the bar: ui.js asks the icon reader (CR.icons.sonicKind) and sets brain.sonicGreater; not sure = the smaller.
	const FLOW_S = 9, ANIMA_S = 15, FLOW_ADR = 10, FLOW_ANIMA_ADR = 35, FLOW_G_ADR = 20, FLOW_G_ANIMA_ADR = 45;

	CR.Brain = class {
		// slotOf(abilityId) -> { rect: [x, y, w, h], key, pic } or null : where that ability is on the player's own bars
		constructor(opts) {
			opts = opts || {};
			this.slotOf = opts.slotOf || (() => null);
			this.cooling = opts.cooling || null;                // (abilityId) -> true while its slot shows a countdown number (strict mode)
			this.cdSec = opts.cdSec || null;                    // 0.4.18: (abilityId) -> seconds left on its countdown, or null when not known
			this.lang = opts.lang || (() => "en");
			this.loop = opts.loop !== false;                    // at the end: start over (his guide's way) or stop
			this.idleRestart = opts.idleRestart == null ? 20 : opts.idleRestart;    // seconds without a press before it goes back to step 1 (0 = never)
			this.following = false; this.combo = null; this.steps = []; this.starts = [];
			this.clear();
		}
		clear() {
			this.i = 0; this.basicsLeft = null; this.offplan = null; this.snap = null; this.assumed = null;
			this.due = CR.now(); this.lastSweep = 0; this.presses = 0; this.done = false; this.history = [];
			this.doneSet = new Set(); this.sweepAb = null; this.altAb = null; this.altBuild = false; this.specT = {}; this.lastNamed = null; this.dropAt = null;
			this.nearT = {};                                     // step -> since when it is held as a near gold (0.4.18)
			this.castAt = {};                                    // opener family -> when it was last seen cast (0.4.18)
			this.openFree = null;                                // since when the lap's opener shows no countdown again (0.4.18)
			this.openCooled = false;                             // its countdown was seen running since it was cast (0.4.18)
			this.flow = null; this.animaT = null;                // Sonic Wave's discount { t, until, pts }; when Runic Charge was cast (0.4.18)
			this.passed = {};                                    // step -> presses that went elsewhere while it was the castable gold (0.4.18)
			this.sweepGold = null; this.sweepCounted = false;    // the gold at the last press { j, ok: castable }; that press counted already
			this.lastSec = {};                                   // ability family -> [seconds last read off its countdown, when] (0.4.18)
		}
		// follow a rotation from one of its parts to its end
		follow(combo, part) {
			this.combo = combo; this.part = part | 0;
			this.steps = []; this.starts = [];
			combo.parts.slice(this.part).forEach((p) => { this.starts.push([this.steps.length, p.name]); this.steps.push(...p.steps); });
			this.nPress = this.steps.reduce((n, s) => n + (CR.isPress(s) || s.kind === "basic" ? 1 : 0), 0);
			// the rotation's own style (its first ability the planner knows): a special or EoF step has none of its own
			this.rotStyle = null;
			for (const s of this.steps) { const a = s.kind === "ab" ? CR.ability(s.ab) : null; if (a && CR.predictCore && CR.predictCore.PRIORITY[a.style]) { this.rotStyle = a.style; break; } }
			// 0.4.18: how long one lap takes with every step cast once, and how many openers it holds (lapOpener)
			this.lapSecs = this.steps.reduce((n, s) => n + (this.isNote(s) || (s.kind === "ab" && (CR.ability(s.ab) || {}).k === "utility") ? 0 : this.ticksOf(s) * CR.TICK * (s.kind === "basic" ? s.count || 1 : 1)), 0);
			this.openers = this.steps.reduce((n, s) => n + (this.isOpener(s) ? 1 : 0), 0);
			this.following = this.nPress > 0; this.paused = null;
			this.clear();
			return this.following;
		}
		stop() { this.following = false; this.snap = null; this.paused = null; }
		// 0.4.20 (the review of 12-09: a detour over a bar set the loop does not fit sent it back to step 1 and made it forget the
		// specials it had just seen cast): the loop steps ASIDE and comes back. Its place in the lap and what it knows of the casts stay.
		// (It comes back only to the very rotation it left: one edited meanwhile starts clean. And after more than a lap and a
		// half aside, what was left of that lap is history: a new one starts, with what the clock still knows of the casts.)
		sigOf(combo, part) { try { return JSON.stringify(combo.parts.slice(part | 0).map((p) => p.steps.map((s) => [s.kind, s.ab || s.name || "", s.count || 0]))); } catch (e) { return ""; } }
		pause() { if (!this.following) { return; } this.following = false; this.snap = null; this.paused = { combo: this.combo, part: this.part, at: CR.now(), sig: this.sigOf(this.combo, this.part) }; }
		resume(combo, part) {
			const p = this.paused;
			if (!p || p.combo !== combo || p.part !== (part | 0) || !(this.nPress > 0) || p.sig !== this.sigOf(combo, part)) { return false; }
			this.paused = null; this.following = true; this.snap = null; this.offplan = null; this.due = CR.now();
			if (CR.now() - p.at > 90) { this.i = 0; this.basicsLeft = null; this.doneSet = new Set(); this.nearT = {}; this.passed = {}; this.sweepGold = null; }
			return true;
		}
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
		// "looking ahead" is one switch with "the purple builds for the gold" (Play > Predict): off = the loop exactly as 0.4.16
		pathOn() { return this.buildFirst !== false; }
		isOpener(st) { return !!st && st.kind === "ab" && (OPENERS.has(st.ab) || OPENERS.has(CR.family(st.ab))); }
		// a cast that comes once a burst window: an ultimate, the weapon's special, the necklace's
		oncePerWindow(st) { return st.kind === "wspec" || st.kind === "eof" || (st.kind === "ab" && (CR.ability(st.ab) || {}).k === "ultimate"); }
		// 0.4.18: ready = no countdown on its slot, OR its countdown ends before the next press can be made (the seconds are read off
		// the slot). Before, a step with one second left was passed over for a later one while the global cooldown still ran.
		stepReady(st) {
			if (this.specCooling(st.kind)) { return false; }
			if (!(st.kind === "ab" && this.cooling && this.cooling(st.ab))) { return true; }
			const s = this.pathOn() && this.cdSec ? this.cdSec(st.ab) : null;
			return typeof s === "number" && s <= Math.max(0, this.due - CR.now());
		}
		// the opener that is about to be ready: this lap's first opener not done yet, cooling, with HOLD_S or less left. -1 = none (also
		// when the seconds cannot be read: then nothing is held)
		holdFrom() {
			const o = this.firstOpener();
			if (o < 0 || !this.cooling || o < this.i || this.doneSet.has(o) || !this.cooling(this.steps[o].ab)) { return -1; }   // none, done, or ready (then it is simply the gold)
			const s = this.leftOf(this.steps[o].ab);
			return typeof s === "number" && s <= HOLD_S ? o : -1;
		}
		// The opener rules cover ONE case, the one measured (dev/sim_path.js, his films): the rotation's first press is the opener.
		// An opener further down a rotation is walked like any other step.
		firstOpener() {
			if (!this.pathOn()) { return -1; }
			const o = this.nextPress(0);
			return o < this.steps.length && this.isOpener(this.steps[o]) ? o : -1;
		}
		// ... and saving for it, the new lap when it is ready again, and the restart also need a rotation that LOOPS, holds that one
		// opener, and lasts about one cooldown (his one-minute loop: 60.6 s). A two-minute rotation is not cut in half.
		lapOpener() {
			const o = this.firstOpener();
			return o >= 0 && this.loop && this.openers === 1 && this.lapSecs <= OPENER_CD_S * 1.25 ? o : -1;
		}
		// a special attack within SPEC_CD_S of the last time the loop saw it cast (its slot never shows a countdown)
		specCooling(kind) {
			if (!this.pathOn() || (kind !== "wspec" && kind !== "eof")) { return false; }
			const t = this.specT[kind], since = t != null ? CR.now() - t : null;
			return since != null && since >= 0 && since < SPEC_CD_S;
		}
		// seconds left on an ability's countdown: 0 = none on its slot, null = counting and not known. The seconds read off the slot
		// when there are any; else, for an opener seen cast, its cooldown less the time since, as long as that cast can still explain
		// a countdown (a cast no witness caught must not read as "0 s left").
		leftOf(ab) {
			if (!(this.cooling && this.cooling(ab))) { return 0; }
			const s = this.cdSec ? this.cdSec(ab) : null;
			if (typeof s === "number") { this.lastSec[CR.family(ab)] = [s, CR.now()]; return Math.max(0, s); }
			const at = this.castAt[CR.family(ab)], left = at != null ? OPENER_CD_S - (CR.now() - at) : null;
			return left != null && left > 0 ? left : null;
		}
		// seconds until the lap's opener can be cast (again): 0 = ready, null = not known
		openerLeft(o) {
			const ab = this.steps[o].ab, cooling = !!(this.cooling && this.cooling(ab)), left = this.leftOf(ab);
			if (cooling) { this.openCooled = true; return left; }                 // its countdown is running, and was seen running
			if (!(this.i > o || this.doneSet.has(o))) { return 0; }                // not cast yet this lap and no countdown: ready
			// Cast this lap, and no countdown on its slot. Right after the cast the number is not there yet; a look can miss it; a slot
			// whose number is never read would look "ready" for ever. So it is ready again only with proof.
			// The best proof: the seconds on its slot were read down to the end (3 or less, a moment ago) and the number is gone.
			const ls = this.lastSec[CR.family(ab)];
			if (this.openCooled && ls && ls[0] <= 3 && CR.now() - ls[1] <= 4) { return 0; }
			// Else: its countdown WAS seen since the cast and the cooldown's time has gone by; until then the clock since the cast answers.
			const at = this.castAt[CR.family(ab)], since = at != null ? CR.now() - at : null;
			if (since != null && since < OPENER_CD_S - 3) { return OPENER_CD_S - since; }
			return this.openCooled ? 0 : null;
		}
		// would paying `need` now (a cast that takes `secs`) leave the bar short of the lap's opener when that is ready again?
		saved(need, secs, o) {
			if (!(need > 0) || o < 0) { return false; }
			const adr = this.adrNow(), left = this.openerLeft(o);
			if (adr == null || left == null) { return false; }
			// what the opener will need THEN: a Flow running now is gone by the time it is ready (unless it is ready this moment)
			const st = this.steps[o], core = CR.predictCore;
			const full = left > 0 && core && core.needFor ? core.needFor(this.styleOf(st), st.ab, { glacial: this.glacial }) : this.needOfStep(st);
			return adr - need + BASIC_ADR * Math.floor(Math.max(0, left - secs) / CR.GCD) < full - SAVE_SLACK;
		}
		// the step to show first: the first not done whose ability is ready; all of them cooling = the first not done
		targetJ() {
			let first = -1, left = 0, far = 0, freeLeft = false;
			// 0.4.18: with the opener (Sunshine) HOLD_S or less from ready, the once-a-window casts after it wait for it like steps on
			// cooldown: Tsunami or the FSoA special spent seconds before the window opens is spent outside it
			const hold = this.holdFrom(), o = this.lapOpener(), fo = this.firstOpener();
			// 0.4.18: the opener was cast this lap and is ready AGAIN: the lap is over, whatever was left of it. A new one starts with it.
			if (o >= 0 && this.loop && !this.tailing && (this.i > o || this.doneSet.has(o)) && this.openerLeft(o) === 0) {
				const now = CR.now();
				if (this.openFree == null) { this.openFree = now; }
				if (now - this.openFree >= WRAP_S) {
					this.openFree = null; this.openCooled = false;
					for (let j = this.i; j < this.steps.length; j++) { if (!this.isNote(this.steps[j])) { this.doneSet.add(j); } }
					this.tailing = true; this.settle(); const j = this.targetJ(); this.tailing = false;
					return j;
				}
			} else if (!this.tailing) { this.openFree = null; }
			for (let j = this.i; j < this.steps.length; j++) {
				const st = this.steps[j];
				if (this.isNote(st) || this.doneSet.has(j)) { continue; }
				if (first < 0) { first = j; }
				// 0.4.18: a step the bar is FAR from paying is passed over like one on cooldown. It waits (never dropped as stale) and is
				// the gold again the moment the bar pays for it; one NEAR payable stays the gold and the purple builds for it.
				const miss = this.missing(st);
				if (!(this.needOfStep(st) > 0)) { freeLeft = true; }
				if (miss <= 0) { delete this.nearT[j]; }
				const waited = miss > 0 && this.nearT[j] != null ? CR.now() - this.nearT[j] : 0;
				// out of reach: too far, or held long enough, or saved for the opener. The opener itself is never out: ready and not paid
				// yet, it stays the gold and the purple builds for it (his "it should remain always on the best options till they are cast")
				const out = j !== fo && (miss > NEAR_ADR || waited > NEAR_HOLD_S || this.saved(this.needOfStep(st), this.ticksOf(st) * CR.TICK, o));
				if (out) { far++; }
				if (this.stepReady(st) && !out && !(hold >= 0 && j > hold && this.oncePerWindow(st))) {
					if (miss > 0 && this.nearT[j] == null) { this.nearT[j] = CR.now(); }
					return j;
				}
				left++;
			}
			// 0.4.16 (his 12-09 dummy log: the gold sat on the lap's last step, Dragon Breath, through 15 -> 11 s of cooldown): when the few
			// steps left in this lap are ALL on cooldown, they were cast already; the lap ends and the gold goes to the next lap's first
			// ready step. Only at a lap's tail (LAP_TAIL steps or fewer): mid-lap, everything cooling for a moment is normal.
			// 0.4.18: also when everything left costs adrenaline the bar is far from having (no free cast is left in the lap): the
			// lap cannot go on, the next one starts and its free casts are asked for (the opener waits there in turn)
			if (first >= 0 && (left <= LAP_TAIL || (far > 0 && !freeLeft)) && this.loop && !this.tailing) {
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
			if (this.loop) { this.i = 0; this.basicsLeft = null; this.doneSet = new Set(); this.nearT = {}; this.passed = {}; } else { this.following = false; this.done = true; }
		}
		// `name` was seen cast: the nearest step of it not done yet in this lap is done. true / false = off plan / null = not a rotation press
		markCast(name) {
			// 0.4.18: an opener "seen cast" before its cooldown can have ended is not a cast: it is the same cast seen a second time, or
			// its countdown dropping out for two looks and coming back, or its buff missed for one read. Nothing moves.
			const fam = CR.family(name), prevCast = this.castAt[fam], isOpen = OPENERS.has(name) || OPENERS.has(fam);
			if (this.pathOn() && isOpen && prevCast != null && CR.now() - prevCast < OPENER_CD_S - 3) { return null; }
			if (isOpen) { this.castAt[fam] = CR.now(); this.openFree = null; this.openCooled = false; }
			if (this.pathOn()) { this.noteFlow(name); }
			const fo = this.firstOpener();
			for (let j = this.i; j < this.steps.length; j++) {
				const st = this.steps[j];
				if (this.isNote(st) || this.doneSet.has(j) || st.kind === "basic" || !this.matches(st, name)) { continue; }
				this.doneSet.add(j);
				// 0.4.18: the opener cast LATE (steps after it were done while it cooled): the rotation is written from the opener, so those
				// steps open again and the window's own casts are asked for inside the window (what is still cooling waits, as always)
				if (j === fo) { this.doneSet.forEach((d) => { if (d > j) { this.doneSet.delete(d); } }); }
				if (this.pathOn()) { this.passBy(j, name); }
				else {
					for (let k = this.i; k < j; k++) {                    // 0.4.10: a step left behind by STALE_N later casts is dropped
						if (this.isNote(this.steps[k]) || this.doneSet.has(k)) { continue; }
						let later = 0;
						this.doneSet.forEach((d) => { if (d > k) { later++; } });
						if (later >= STALE_N) { this.doneSet.add(k); }
					}
				}
				this.settle();
				return true;
			}
			// 0.4.18: the lap's opener cast when this lap has no opener step left (it was cast again before the loop saw its countdown end):
			// the rotation is written from the opener, so the lap starts again right after it. Never "off plan". (A sighting before its
			// cooldown can have ended never gets here: see the top of this function.)
			const o = this.lapOpener();
			if (o >= 0 && this.matches(this.steps[o], name)) {
				this.i = o + 1; this.basicsLeft = null; this.doneSet = new Set(); this.nearT = {}; this.passed = {};
				this.settle();
				return true;
			}
			return this.rotationPress(name) ? false : null;
		}
		// 0.4.18, the stale rule of the loop that looks ahead (0.4.10's: "a ready step Revolution never casts is dropped after 4 later
		// casts"). A step is dropped only when it WAS the gold, castable, at the press, and STALE_N presses went to other steps of the
		// rotation instead. A step that waits (on cooldown, not payable, saved, held) or never had its turn is not "passed by". Before,
		// the builders (later steps of the lap, cast while an unpaid gold was held) got steps dropped that were never asked for, and
		// the app's own bar read, taken between a press and its name, dropped a waiting Tsunami at the cast that made it payable.
		passBy(j, name) {
			const g = this.sweepGold, a = CR.ability(name);
			if (!g || !g.ok || g.j === j || this.sweepCounted || this.doneSet.has(g.j) || g.j === this.firstOpener() || (a && a.k === "utility")) { return; }
			this.sweepCounted = true;
			this.passed[g.j] = (this.passed[g.j] || 0) + 1;
			if (this.passed[g.j] >= STALE_N) { this.doneSet.add(g.j); }
		}
		// ---- 0.4.11 the purple (his 12-09: "it has to always have another option in case sunshine isnt available, in purple, this other
		// option then triggers the next stage of the golden outline, it has to fit the adrenaline at the moment and be optimal"):
		// the planner's own priority list (CRUOR's _pick) over what is on the bars, not cooling, and paid by the adrenaline read now;
		// the gold step's ability is left out (an ultimate in gold leaves out every ultimate, as the planner's purple does).
		styleOf(st) {
			const core = CR.predictCore, a = st && st.kind === "ab" ? CR.ability(st.ab) : null;
			return (a && core && core.PRIORITY[a.style] ? a.style : null) || this.rotStyle || (a && a.style) || "magic";
		}
		// 0.4.17: what a step needs before it can be cast (adrenaline %), from the one table (predict.js needFor); Tsunami by the Glacial
		// Embrace stacks last read; 0.4.18: less Sonic Wave's Flow while it lasts
		needOfStep(st) {
			const core = CR.predictCore;
			if (!core || !core.needFor || !st || st.kind === "basic" || this.isNote(st)) { return 0; }
			const id = st.kind === "ab" ? st.ab : st.kind;
			return Math.max(0, core.needFor(this.styleOf(st), id, { glacial: this.glacial }) - this.flowOff(id));
		}
		// what Flow takes off an ability's cost right now (0 = nothing: no Flow, or not an enhanced / ultimate magic ability)
		flowOff(id) {
			const f = this.flow, a = this.pathOn() && f && CR.now() <= f.until ? CR.ability(id) : null;
			return a && a.style === "magic" && (a.k === "enhanced" || a.k === "ultimate") ? f.pts : 0;
		}
		// every cast the screen names: Runic Charge charges, Sonic Wave turns the charge (or nothing) into Flow, the next enhanced or
		// ultimate magic ability uses Flow up
		noteFlow(name) {
			const f = CR.family(name), a = CR.ability(name), now = CR.now();
			if (f === "runic_charge") { this.animaT = now; return; }
			const anima = this.animaT != null && now - this.animaT <= ANIMA_S;
			if (f === "greater_sonic_wave") {
				if (this.flow && now - this.flow.t < 3) { return; }                      // the same cast, seen a second time (its buff after its number)
				const g = this.sonicGreater === true;                                   // the icon reader is sure it is the Greater one
				this.flow = { t: now, until: now + FLOW_S, pts: anima ? (g ? FLOW_G_ANIMA_ADR : FLOW_ANIMA_ADR) : (g ? FLOW_G_ADR : FLOW_ADR) }; this.animaT = null;
				return;
			}
			if (f === "dragon_breath" || f === "greater_concentrated_blast") { this.animaT = null; }
			if (a && a.style === "magic" && (a.k === "enhanced" || a.k === "ultimate")) { this.flow = null; }
		}
		// the adrenaline read now (0-100), or null when the bar could not be read
		adrNow() { return this.adr == null || Number.isNaN(Number(this.adr)) ? null : Math.max(0, Math.min(100, Number(this.adr))); }
		// is this step out of reach of the bar right now? Only with a real adrenaline read, and only while "build first" is on
		shortFor(st) { return this.missing(st) > 0; }
		// how much adrenaline the bar is short of a step: 0 = it can be paid (also when the bar is not read, or looking ahead is off)
		missing(st) {
			const adr = this.adrNow();
			return this.buildFirst !== false && adr != null ? Math.max(0, this.needOfStep(st) - adr) : 0;
		}
		// an opener of this lap that is ready (no countdown) but that the bar cannot pay yet; -1 = none
		waitingOpener(but) {
			const k = this.firstOpener();
			if (k < 0 || k === but || k < this.i || this.doneSet.has(k)) { return -1; }
			return !(this.cooling && this.cooling(this.steps[k].ab)) && this.missing(this.steps[k]) > 0 ? k : -1;
		}
		// 0.4.17 (his 12-09 "predict must predict the best path towards the optimal dpm rotations"): two kinds of purple.
		//   - The gold cannot be PAID yet: the purple BUILDS for it. It is the next basic of this lap that is ready (casting it early also
		//     ticks its own step), else the planner's best ability that costs nothing. Casting it does not pass the gold: Sunshine at 41 %
		//     is built for, not skipped for a whole lap. (Before, the purple could be a spender that took the bar further from the gold,
		//     and one cast of it passed the gold.) Needs a real adrenaline read; with none, the 0.4.12 way below.
		//   - The gold can be paid: the purple is the other choice, as since 0.4.11, and casting it passes the gold.
		// Both now count what things really need (needFor): Tsunami less 12 % a Glacial Embrace stack, the FSoA special 45 %, the
		// Legatus special 35 %.
		altFor(j) {
			const core = CR.predictCore, st = j >= 0 ? this.steps[j] : null;
			this.altBuild = false;
			if (!core || !st) { return null; }
			const style = this.styleOf(st), lst = core.PRIORITY[style] || [], ults = core.ULTS[style] || [];
			const needOf = (id) => (core.needFor ? Math.max(0, core.needFor(style, id, { glacial: this.glacial }) - this.flowOff(id)) : this.costOf(id));
			const give = (id, fallback, build) => {
				const slot = this.slotOf(id), a = CR.ability(id);
				this.altBuild = !!build;
				return { id, name: a ? CR.abilityName(a, this.lang()) : fallback, rect: slot ? slot.rect : null, build: !!build };
			};
			const idOfNm = (nm) => core.idOf(nm), slotNm = (nm) => this.slotOf(idOfNm(nm));
			const goldNames = lst.map((e) => e[0]).filter((nm) => (st.kind === "ab" ? CR.family(idOfNm(nm)) === CR.family(st.ab) : idOfNm(nm) === st.kind));
			const exclude = goldNames.some((nm) => ults.includes(nm)) ? ults.concat(goldNames) : goldNames;
			// 0.4.18: the other choice is never a spender that is being saved for the opener (also beside the opener itself, ready and
			// payable in gold: a spender cast in its place would take the bar away from it)
			const o = this.lapOpener();
			const ready = (nm) => { const id = idOfNm(nm); return !!slotNm(nm) && !(this.cooling && this.cooling(id)) && !this.specCooling(id) && !this.saved(needOf(id), CR.GCD, o); };
			// 0.4.12 (his "lack of adren can screw the readings"): no adrenaline read = 0 %, so the purple is always one he can pay
			const adr = this.adr == null || Number.isNaN(Number(this.adr)) ? 0 : Math.max(0, Math.min(100, Number(this.adr)));
			// the purple builds: for a gold the bar cannot pay yet; and, while the gold is itself a spender, for an opener that is
			// ready and waiting for adrenaline ("or build for Sunshine"): the gold keeps the rotation moving, the purple is the way back to it
			if (this.shortFor(st) || (this.needOfStep(st) > 0 && this.waitingOpener(j) >= 0)) {
				for (let k = j + 1; k < this.steps.length; k++) {
					const s2 = this.steps[k];
					if (this.isNote(s2) || this.doneSet.has(k) || s2.kind !== "ab") { continue; }
					const a2 = CR.ability(s2.ab);
					if (!a2 || a2.k !== "basic" || needOf(s2.ab) > 0 || !this.slotOf(s2.ab) || (this.cooling && this.cooling(s2.ab))) { continue; }
					return give(s2.ab, s2.name, true);
				}
				const free = core.pick(style, (nm) => ready(nm) && needOf(idOfNm(nm)) <= 0, 0, { n: 1, exclude });
				if (free.length) { return give(idOfNm(free[0]), free[0], true); }
			}
			const needs = {};
			for (const e of lst) { needs[e[0]] = needOf(idOfNm(e[0])); }
			const got = core.pick(style, ready, adr, { n: 1, exclude, needs });
			if (!got.length) { return null; }
			return give(idOfNm(got[0]), got[0], false);
		}
		// a cast of the purple: the gold step is passed (the gold moves to the next stage), then the cast counts as usual
		takeAlt(name) {
			if (!this.altAb || CR.family(this.altAb) !== CR.family(name)) { return false; }
			if (this.altBuild) { return "build"; }                              // 0.4.17: it was building for the gold: the gold stays
			const j = this.targetJ(), st = j >= 0 ? this.steps[j] : null;
			if (!st || (st.kind === "ab" && this.matches(st, name))) { return false; }
			if (j === this.firstOpener()) { return "build"; }                    // 0.4.18: the opener is never passed: it stays the gold until it is cast
			// 0.4.18: a basic is no stand-in for a gold he can cast. With Revolution on the game casts basics by itself, and each one that
			// happened to be the purple threw a ready, payable special or ultimate out of the lap. Only another spender passes the gold.
			const a = CR.ability(name);
			if (this.pathOn() && a && a.k === "basic" && this.needOfStep(st) > 0) { return "build"; }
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
			if (core.needFor) { return core.needFor(this.rotStyle || "magic", id, { glacial: this.glacial }); }   // 0.4.17: the one table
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
				// 0.4.18: the gold as it stood at this press, and whether he could cast it (the stale rule, passBy)
				this.sweepGold = j >= 0 && this.pathOn() ? { j, ok: this.stepReady(this.steps[j]) && this.missing(this.steps[j]) <= 0 } : null; this.sweepCounted = false;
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
				steps: out, swaps, extras: [], alt: alt ? { name: alt.name, rect: alt.rect, build: !!alt.build } : null,
				offplan: this.offplan && now - this.offplan.t <= OFFPLAN_S ? this.offplan : null, tick_epoch: this.due,
			};
		}
	};
})();
