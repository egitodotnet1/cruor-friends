"use strict";
// barsets.js - 0.4.20: which action-bar SET each marked bar shows right now, and what sits on a set the player never marked.
// His report (12-09): "notice how it goes loco a bit if I swap to bar 15, it should have the same recognition of when i swap to ranged,
// so that the player doesnt havent to click anything on the plugin, reload nothing". The tags a player sets in My bars belong to ONE set
// of a bar: the one it showed when it was marked. The game prints the set's number at the bar's right end (CR.icons.barNumber). Per
// marked bar this file keeps:
//   num    the set number on screen now. A new number counts once it is read again CONFIRM_S after its first sighting; "not known" keeps
//          the last sure number for HOLD_S, after which the bar is "set not known" and everything is as before 0.4.20 (the marked tags).
//   home   the set the tags were made on. Learned by itself: the first sure number read while the tagged slots show their tags' own
//          pictures (AGREE_MIN of them, or every one when fewer can be read by picture) and at most one says otherwise. Kept with the
//          bar in the profile, and checked against the pictures once each session (a kept home that plainly shows another set's
//          icons under the tags is forgotten). A set found later to hold the same tagged abilities counts as home too ("alike").
//   away   the bar shows a set that is not home: its slots are then named by their PICTURES, and the names are kept per bar and set
//          number in the profile, so the next visit knows them at once. The marked tags are never changed.
//          (Home not learned yet and the pictures plainly another set's: away as well, until the tags' own set is seen.)
// THE SAME-FRAME RULE: a slot's picture is read only on a look whose own picture shows the bar's sure number. On the look a bar
// changes set the number in force is still the old one, and the new set's icons must not be filed under it.
// A bar whose number cannot be read (another interface look, a digit no picture exists of yet), or with no tag a picture can name,
// is never "away": nothing is lost there. Nothing here draws or presses anything. The file knows no screen: the reads come in
// through the functions it is given.
(function () {
	const CR = (window.CR = window.CR || {});
	const CONFIRM_S = 0.25;                                 // a new number counts when it is read again this long after it was first seen
	const CAND_S = 1.5;                                     // ... and a number seen once and never again is forgotten after this
	const HOLD_S = 3.0;                                     // "not known" keeps the last sure number this long
	const READ_S = 3.0;                                     // an away bar's named slots are read again this often (a name can change)
	const FILL_S = 1.0;                                     // ... its slots with no name yet this often (an icon dimmed a moment ago)
	const AGREE_MIN = 3;                                    // tagged slots that must show their tag's picture: "these tags were made on this set"
	// One slot read by its picture costs about 9 ms (measured 12-09, node, his PC). So, for ALL bars together, in one look:
	const PER_LOOK = 2;                                     // slots read ...
	const ARRIVE_PER_LOOK = 4;                              // ... while a bar that just arrived is being read (14 slots: four looks)
	const PLANNER_PER_LOOK = 1, PLANNER_ARRIVE_PER_LOOK = 2;   // ... and half of that while the planner reads pictures of its own
	// One case reads a whole bar in one look (about 130 ms, once): the planner is running and the bar arrives on a set never seen
	// (no kept names). The planner would sit on few names for a third of a second otherwise; it used to read such a bar whole itself.
	// Only that bar, and at most one such look every WHOLE_GAP_S (three bars arriving together are not three long looks in a row).
	const WHOLE_GAP_S = 0.5;
	const HOME_WAIT_MAX_S = 24;                             // a check of the tags that settles nothing is tried again later and later
	const keyOf = (b) => `${Math.round(b.x)},${Math.round(b.y)},${b.size}`;
	const okSet = (v) => Number.isInteger(v) && v >= 1 && v <= 15;

	CR.BarSets = class {
		// opts.number(bar)        -> 1-15, or null when not sure: the set number printed at that bar's right end, on the newest look
		// opts.name(bar, col)     -> an ability id, or null when not sure: what that slot's picture is, on the newest look
		// opts.canName(id)        -> can a picture ever name this ability (a hand-set tag such as a weapon's special cannot be)
		// opts.family(id)         -> an ability and its greater version answer for each other
		// opts.load() / save(obj) -> the names kept per bar and set: { "<x>,<y>,<size>": { "<set>": { "<col>": id } } }
		// opts.onHome(i, set)     -> bar i's home set was learned (the caller keeps it with the bar)
		constructor(opts) {
			const o = opts || {};
			this.number = o.number || (() => null);
			this.name = o.name || (() => null);
			this.canName = o.canName || (() => true);
			this.family = o.family || ((id) => id);
			this.load = o.load || (() => null);
			this.save = o.save || (() => {});
			this.onHome = o.onHome || (() => {});
			this.reset([]);
		}
		// marked = the bars as the player marked them ({ x, y, size, slots: [{ ab }], set }). What was learned on screen starts over.
		reset(marked) {
			let mem = null;
			try { mem = this.load(); } catch (e) { mem = null; }
			this.mem = mem && typeof mem === "object" && !Array.isArray(mem) ? mem : {};
			this.lastNow = null; this.seen = null; this.looked = false; this.lastStamp = null; this.wholeT = -1e9;
			this.st = (marked || []).map((b) => {
				const tags = (b.slots || []).map((s) => (s && s.ab) || null), can = tags.map((t) => !!t && !!this.canName(t));
				// a kept home counts only where a picture could ever have taught it (and can correct it): a bar of hand tags is never away
				return { key: keyOf(b), n: tags.length, tags, can, home: okSet(b.set) && can.some(Boolean) ? b.set : null, alike: new Set(), others: new Set(),
					ver: false, num: null, sureT: -1e9, cand: null, candT: -1e9, candN: 0, away: null, fillT: -1e9, fullT: -1e9, job: null, ok: false, okSince: null, homeWait: READ_S };
			});
		}
		// a bar marked again a pixel or two off is still the same bar (as the learned names of ui.js)
		memKey(s) {
			if (this.mem[s.key]) { return s.key; }
			const [x, y, sz] = s.key.split(",").map(Number);
			for (const k of Object.keys(this.mem)) { const [a, b, c] = k.split(",").map(Number); if (c === sz && Math.abs(a - x) <= 3 && Math.abs(b - y) <= 3) { return k; } }
			return s.key;
		}
		stored(s, set) {
			const m = (this.mem[this.memKey(s)] || {})[set], out = new Array(s.n).fill(null);
			if (m && typeof m === "object") { for (let c = 0; c < s.n; c++) { if (typeof m[c] === "string" && m[c]) { out[c] = m[c]; } } }
			return out;
		}
		keep(s) {
			const k = this.memKey(s), cols = {};
			s.away.abs.forEach((id, c) => { if (id) { cols[c] = id; } });
			this.mem[k] = this.mem[k] && typeof this.mem[k] === "object" && !Array.isArray(this.mem[k]) ? this.mem[k] : {};
			this.mem[k][s.away.set] = cols;
			try { this.save(this.mem); } catch (e) { /* kept for this session only */ }
		}
		// the set number on one bar of the newest picture: 1-15, or null (not sure, or the reader failed)
		read(b) {
			let v = null;
			try { v = this.number(b); } catch (e) { v = null; }
			return okSet(v) ? v : null;
		}
		// the set a bar is away on, or null: at home (or on a set found to hold the same tagged abilities), or nothing is known
		awaySet(s) {
			if (s.num == null) { return null; }
			if (s.home != null) { return s.num === s.home || s.alike.has(s.num) ? null : s.num; }
			return s.others.has(s.num) ? s.num : null;
		}
		// Right after a look's picture is taken (geo as in update; stamp = that picture's own time). Does it show, on a bar, another
		// number than the one in force?  any = yes, on `bars` (this very picture holds another set's icons under the names in force:
		// read nothing from it by those names);  first = and it is that number's first sighting (the looks before showed the other
		// set: compare nothing with them).  The numbers read here are kept for the update() of the same picture.
		peek(geo, stamp) {
			const v = this.st.map((_s, i) => (geo && geo[i] ? this.read(geo[i]) : null));
			this.seen = { stamp, v };
			const bars = [];
			let first = false;
			this.st.forEach((s, i) => { if (v[i] != null && s.num != null && v[i] !== s.num) { bars.push(i); if (v[i] !== s.cand) { first = true; } } });
			return { any: bars.length > 0, first, bars };
		}
		// One look. geo = the same bars where the screen has them now ({ x, y, size, pitch }, one per marked bar), or null when they cannot
		// be placed; o.read = false when there is no fresh picture of the bars; o.planner = the planner is naming slots itself
		// (predict.js), so here an away bar's NAMED slots are left to it; o.stamp = the picture's own time (see peek). Returns
		// { sets, names }: a bar went away or came home / a slot of an away bar took a name, or an arriving bar has now been read whole.
		// Either way the caller reads the bars again through away().
		update(now, geo, o) {
			const out = { sets: false, names: false }, planner = !!(o && o.planner);
			// The same picture as last time (the capture in between failed): there is nothing new in it. Reading it again would let
			// ONE picture confirm a number, and one picture is no confirmation. Such a look counts as a look with no picture: what
			// is held runs out as it should, and nothing is read by the same-frame rule.
			const again = !!o && o.stamp != null && o.stamp === this.lastStamp;
			if (o && o.stamp != null) { this.lastStamp = o.stamp; }
			const read = (!o || o.read !== false) && !again;
			if (this.lastNow != null && now < this.lastNow - 1) {                      // the clock was set back: nothing timed is trusted
				for (const s of this.st) { s.cand = null; s.candT = -1e9; s.sureT = -1e9; s.fillT = -1e9; s.fullT = -1e9; }
			}
			this.lastNow = now;
			if (read && geo) { this.looked = true; }
			const seen = o && o.stamp != null && this.seen && this.seen.stamp === o.stamp ? this.seen.v : null;   // peek() read this picture already
			const work = [];
			this.st.forEach((s, i) => {
				const b = geo && geo[i] ? geo[i] : null;
				const v = b && read ? (seen ? seen[i] : this.read(b)) : null;
				if (v != null && v === s.num) { s.sureT = now; s.cand = null; }
				else if (v != null) {
					if (s.cand === v) { s.candN++; } else { s.cand = v; s.candT = now; s.candN = 1; }
					// (a new number in force: what there is to check on this set is checked at once, not at the old set's next turn)
					if (s.candN >= 2 && now - s.candT >= CONFIRM_S - 1e-9) { s.num = v; s.sureT = now; s.cand = null; s.fullT = -1e9; s.fillT = -1e9; s.homeWait = READ_S; }
				} else if (s.cand != null && now - s.candT > CAND_S) { s.cand = null; }
				if (s.num != null && now - s.sureT > HOLD_S) { s.num = null; }
				// where the bar is
				const set = this.awaySet(s);
				if ((s.away ? s.away.set : null) !== set) {
					s.away = set != null ? { set, abs: this.stored(s, set), pend: {}, seenT: [], fresh: true, changed: true } : null;
					if (s.away) { s.away.bare = !s.away.abs.some(Boolean); }                // a set never seen: nothing is kept of it
					s.job = null; s.fillT = -1e9; s.fullT = -1e9; out.sets = true;
				}
				// a job belongs to one number and one stay: anything else changed under it, and what it read so far is not trusted
				if (s.job && (s.num !== s.job.num || s.job.aw !== s.away)) { s.job = null; }
				s.ok = !!b && read && s.num != null && v === s.num;                    // the same-frame rule
				if (!s.ok) { s.okSince = null; return; }
				if (s.okSince == null) { s.okSince = now; }
				// the pictures: an away bar whole on arrival, then its unnamed slots every FILL_S and (when no planner names them) every
				// slot every READ_S; a bar whose home is not known yet, or sits on a kept home not checked yet this session: its
				// tagged slots against their tags every READ_S until that is settled (then nothing is read at home any more)
				if (!s.job) {
					if (s.away) {
						const full = s.away.fresh || (!planner && now - s.fullT >= READ_S);
						if (full || now - s.fillT >= FILL_S) {
							const cols = [];
							for (let c = 0; c < s.n; c++) { if (full || !s.away.abs[c]) { cols.push(c); } }
							if (full) { s.fullT = now; }
							s.fillT = now;
							if (cols.length) { s.job = { kind: "away", cols, k: 0, dirty: false, first: s.away.fresh, num: s.num, aw: s.away }; }
							else { s.away.fresh = false; }
						}
					} else if ((s.home == null || (s.num === s.home && !s.ver)) && now - s.fullT >= s.homeWait && s.can.some(Boolean)) {
						s.fullT = now;
						s.job = { kind: "home", cols: s.tags.map((_t, c) => c).filter((c) => s.can[c]), k: 0, agree: 0, dis: 0, first: false, num: s.num, aw: null };
					}
				}
				if (s.job) { work.push([s, i, b]); }
			});
			// the reads of this look, for all bars together: an arriving bar first
			const arriving = work.some((w) => w[0].job.first);
			// the one whole-bar look: a never-seen set arriving while the planner runs. That bar only, nothing else on that look.
			const bare = planner && now - this.wholeT >= WHOLE_GAP_S ? work.find((w) => w[0].job.first && w[0].away.bare) : null;
			if (bare) { this.wholeT = now; this.work(bare[0], bare[1], bare[2], now, bare[0].n, out); }
			else {
				let left = arriving ? (planner ? PLANNER_ARRIVE_PER_LOOK : ARRIVE_PER_LOOK) : (planner ? PLANNER_PER_LOOK : PER_LOOK);
				work.sort((a, b) => (b[0].job.first ? 1 : 0) - (a[0].job.first ? 1 : 0));
				for (const [s, i, b] of work) { left = this.work(s, i, b, now, left, out); }
			}
			this.st.forEach((s, i) => { if (s.ok && s.away && s.away.changed && !s.job) { s.away.changed = false; this.heal(s, i, out); } });
			return out;
		}
		// reads up to `left` slots of this bar's job; returns what is left of the look's reads
		work(s, i, b, now, left, out) {
			const j = s.job;
			while (left > 0 && j.k < j.cols.length) {
				const c = j.cols[j.k];
				let id = null;
				try { id = this.name(b, c) || null; } catch (e) { id = null; }
				left--; j.k++;
				if (j.kind === "home") { if (id) { if (this.family(id) === this.family(s.tags[c])) { j.agree++; } else { j.dis++; } } continue; }
				if (this.put(s, c, id, j.first, now)) { j.dirty = true; out.names = true; }
			}
			if (j.k < j.cols.length) { return left; }
			s.job = null;
			if (j.kind === "home") {
				// what a picture can check agrees (three slots, or all of fewer), and at most one slot says otherwise (a tag gone stale).
				// (Two or more against settle nothing: a set that only looks alike, seen first, would be kept as home for good.)
				if (j.agree >= Math.min(AGREE_MIN, j.cols.length) && j.dis <= 1 && j.dis < j.agree) {
					s.ver = true; s.homeWait = READ_S;
					if (s.home !== s.num) { s.home = s.num; s.others.delete(s.num); this.onHome(i, s.home); }
				} else if (j.dis >= AGREE_MIN && j.dis > 2 * j.agree) {
					// plainly another set's icons under these tags: read by its pictures from here on. A home kept for this very number
					// was wrong (learned on a look-alike, a restored backup): forgotten, the tags' own set still to be found.
					if (s.home === s.num) { s.home = null; this.onHome(i, null); }
					s.others.add(s.num); s.homeWait = READ_S;
				} else { s.homeWait = Math.min(HOME_WAIT_MAX_S, s.homeWait * 2); }       // nothing settled: asked again later, not every 3 s for ever
				return left;
			}
			s.away.fresh = false;
			if (j.dirty) { this.keep(s); s.away.changed = true; }
			if (j.first) { out.names = true; }                                       // the arriving bar has been read whole: the caller may judge it now
			return left;
		}
		// A slot of an away bar read as `id` (null = not sure: nothing changes). A slot with no name takes a sure read at once, and so does
		// every slot on the first read after the bar arrived (what the screen shows now beats what was kept); a named slot changes on the
		// second same read in a row.
		put(s, c, id, first, now) {
			const a = s.away;
			if (!id) { return false; }
			if (a.abs[c] === id) { delete a.pend[c]; a.seenT[c] = now; return false; }
			if (a.abs[c] && !first && a.pend[c] !== id) { a.pend[c] = id; return false; }
			delete a.pend[c];
			// The same ability named on another slot: a name its own picture has not confirmed lately is a stale one (the ability was
			// moved) and goes; one read a moment ago stays (the ability sits in both slots).
			for (let k = 0; k < a.abs.length; k++) { if (k !== c && a.abs[k] === id && !(now - (a.seenT[k] == null ? -1e9 : a.seenT[k]) <= 2 * READ_S + 1)) { a.abs[k] = null; } }
			a.abs[c] = id; a.seenT[c] = now;
			return true;
		}
		// the planner named (or dropped the name of) a slot of an away bar by its own rules (predict.js observeSlot, which keeps an
		// ability in one slot of a bar): kept the same way. true = what the bars hold changed.
		note(i, c, id, clear) {
			const s = this.st[i], a = s && s.away;
			if (!a || !(c >= 0 && c < s.n)) { return false; }
			if (clear) { if (!a.abs[c]) { return false; } a.abs[c] = null; }
			else {
				if (!id || a.abs[c] === id) { return false; }
				for (let k = 0; k < a.abs.length; k++) { if (k !== c && a.abs[k] === id) { a.abs[k] = null; } }
				a.abs[c] = id; a.seenT[c] = this.lastNow == null ? 0 : this.lastNow;
			}
			delete a.pend[c];
			a.changed = true;
			this.keep(s);
			return true;
		}
		// The "away" set turns out to hold the tags' own abilities: every tag a picture can name is confirmed by its slot's own name,
		// and no name on a tagged slot says otherwise. With no home learned yet, this is it; else the set counts as home too.
		heal(s, i, out) {
			const a = s.away;
			let agree = 0, of = 0;
			for (let c = 0; c < s.n; c++) {
				const t = s.tags[c], id = a.abs[c];
				if (!t) { continue; }
				const same = !!id && this.family(id) === this.family(t);
				if (s.can[c]) { of++; if (same) { agree++; } else { return; } }
				else if (id && !same) { return; }
			}
			if (of < 1 || agree !== of) { return; }
			if (s.home == null) { s.home = s.num; s.ver = true; this.onHome(i, s.home); } else { s.alike.add(s.num); }
			s.others.delete(s.num); s.away = null; s.job = null; out.sets = true;
		}
		// what bar i shows instead of its tags: { set, abs: [id or null per slot] }, or null (at home, or set not known)
		away(i) { const s = this.st[i]; return s && s.away ? { set: s.away.set, abs: s.away.abs } : null; }
		homeOf(i) { const s = this.st[i]; return s ? s.home : null; }
		// for how long (seconds) every look's own picture has shown bar i's sure number, without a break; 0 = not on the last look.
		// What is read off a picture taken a moment ago (the planner's naming picture) is only that bar's while this is long enough.
		okFor(i, now) { const s = this.st[i]; return s && s.ok && s.okSince != null ? Math.max(0, now - s.okSince) : 0; }
		okAt(i) { const s = this.st[i]; return !!(s && s.ok); }
		// has a fresh picture been looked at since reset()? Before that nothing is known of any bar, not even that it cannot be read
		ready() { return this.looked === true; }
		// a bar arrived on another set a moment ago and has not been read whole yet (its kept names are in force meanwhile)
		settling() { return this.st.some((s) => !!s.away && s.away.fresh); }
		// bar i: a number other than the one in force has been seen and waits for its second read (the bar may be changing right now)
		unsettledAt(i) { const s = this.st[i]; return !!s && s.cand != null && s.cand !== s.num; }
		unsettled() { return this.st.some((s) => s.cand != null && s.cand !== s.num); }
		// for the report: per bar, the number on screen, its home, and how many slots of an away set are named
		info() { return this.st.map((s) => ({ num: s.num, home: s.home, away: s.away ? s.away.set : null, named: s.away ? s.away.abs.filter(Boolean).length : null, slots: s.n })); }
	};
	CR.BarSets.CONST = { CONFIRM_S, CAND_S, HOLD_S, READ_S, FILL_S, AGREE_MIN, PER_LOOK, ARRIVE_PER_LOOK, PLANNER_PER_LOOK, PLANNER_ARRIVE_PER_LOOK };
})();
