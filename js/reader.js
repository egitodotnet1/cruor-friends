"use strict";
// reader.js - follows the player from the screen alone (study section 6, measured on his recordings):
//   1. every ability used starts the global cooldown: all icons on the bar go dark at once = a SWEEP;
//   2. the ability that was used then shows a countdown number on its own slot = which one it was.
// It looks only INSIDE the icons (the marks are all drawn outside them), a few times a second, and only at the marked bars.
// ONE capture per look, whatever the number of bars: with Alt1's OpenGL capture every capture waits for the next frame the game
// draws, so three captures a look made a slow game three times slower to read (the first live run, 12-05: 4 of 9 presses seen).
(function () {
	const CR = (window.CR = window.CR || {});
	// the part of an icon that is looked at, as fractions of its size (rows 3-21 and columns 6-30 of a 34 px icon)
	const BX0 = 0.176, BX1 = 0.912, BY0 = 0.088, BY1 = 0.647;
	const WHITE = 205;                                      // a pixel is "white" (a countdown digit) when every channel is at least this
	const DROP = 0.78;                                      // an icon "went dark" when it falls under this share of the read before
	const SHARE = 0.5;                                      // a sweep needs this share of the lit ability icons going dark together (at least 2)
	const FLOOR = 18;                                       // under this brightness a slot is empty or already black
	const SWEEP_GAP = 1.0;                                  // two sweeps are at least this far apart, seconds
	const PRE0 = 0.5, PRE1 = 0.1, POST0 = 0.3, POST1 = 0.9; // the number is looked for 0.3-0.9 s after the sweep, against 0.5-0.1 s before
	const LATE = 1.7;                                       // with looks far apart: the first look after that window still counts, up to here
	const GAIN = 0.0295;                                    // new white pixels needed, as a share of the looked-at box (14 px of 475)
	const KEEP = 3.0;
	const COLOUR_MIN = 110;                                 // = CRUOR's style vote: only pixels brighter than this count for the colour                                       // seconds of reads kept
	const ONE_MAX = 1600000;                                // bytes: bars that fit a box this small are read with ONE capture (Alt1 moves 4,000,000 at most)
	const clock = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());   // only for the "how long did it take" numbers

	CR.Reader = class {
		constructor() {
			this.bars = []; this.slots = []; this.samples = []; this.box = null; this.one = false;
			this.lastSweep = -1e9; this.pending = null; this.last = null; this.peak = new Float32Array(0); this.watch = new Uint8Array(0); this.known = new Uint8Array(0);
			this.occludedBars = []; this.occludedSlots = new Uint8Array(0); this.prevOccluded = new Uint8Array(0);
			this.onSweep = null; this.onIdent = null;
			this.reads = 0; this.fails = 0; this.lastOk = 0; this.sweeps = 0; this.log = []; this.black = 0; this.lastBusy = 0;
			this.times = [];                                    // [when, capture ms, whole look ms] of the last looks, for the report
		}
		// bars: [{ x, y, size, pitch, count, watch }] in game-window pixels (x, y = the first icon's top-left corner).
		// watch: one value per slot. false / 0 = nothing set; true / 1 = an ability; 2 = a special-attack ability (it darkens with the others
		// but never shows a countdown number, so it is counted for the sweep and never named). With none set anywhere, every slot is watched.
		// 0.3.0: a slot with nothing set is watched like a special (counted for the sweep, never named).
		setBars(bars) {
			this.bars = []; this.slots = [];
			const any = (bars || []).some((b) => (b.watch || []).some(Boolean));
			const flags = [];
			(bars || []).forEach((b, bi) => {
				const S = b.size, n = b.count | 0;
				if (!(S >= 12) || n < 1) { return; }
				const by0 = Math.round(b.y + BY0 * S), by1 = Math.round(b.y + BY1 * S);
				const cols = [];
				for (let c = 0; c < n; c++) {
					const sx = b.x + c * b.pitch;
					cols.push([Math.round(sx + BX0 * S), Math.round(sx + BX1 * S)]);
				}
				const rx = cols[0][0], rw = cols[n - 1][1] - rx;
				// 0.3.0: the capture takes each whole icon and 4 px round it (CRUOR's icon reader looks +-3 px round a slot); the brightness,
				// white and colour above are still measured on the same part of each icon as before
				const cx = Math.floor(b.x) - 4, cy0 = Math.floor(b.y) - 4, bot = Math.ceil(b.y + S) + 4;
				const cw0 = Math.ceil(b.x + (n - 1) * b.pitch + S) + 4 - cx;
				// 0.4.20: the same capture also takes the bar's SET number, which the game prints right of the 14th slot
				// (CR.icons.barNumber looks at x + 14 pitch - 0.05 S .. + 0.75 S and from y - 0.15 S down), so reading it costs no
				// capture of its own. With bigger icons that box starts above the 4 px margin: the rows are taken too (the review
				// of 12-09: from 37 px icons on, a lone bar's number could never be read).
				const cwT = Math.max(cw0, Math.ceil(b.x + 14 * b.pitch + 0.75 * S) + 1 - cx);
				let cyT = Math.min(cy0, Math.round(b.y - 0.15 * S));
				if (cyT < 0) { cyT = cy0; }
				this.bars.push({ x: b.x, y: b.y, size: S, pitch: b.pitch, rx, ry: by0, rw, rh: by1 - by0, cols, first: this.slots.length, cx, cy: cy0, cy0, cyT, cw: cw0, cw0, cwT, ch: bot - cy0, bot });
				for (let c = 0; c < n; c++) {
					this.slots.push({ bar: bi, col: c, area: (cols[c][1] - cols[c][0]) * (by1 - by0) });
					// 0.3.0 (the tester's replay of Felca's fight: 2 of 28 slots set, 15 of 46 sweeps seen): a slot with nothing set still counts
					// for the sweep, like a special (2); only a slot with an ability set may name a press (1)
					flags.push(any ? (b.watch && b.watch[c] ? (b.watch[c] === 2 ? 2 : 1) : 2) : 1);
				}
			});
			this.tailWant = true; this.layout(true);
			this.geo = JSON.stringify((bars || []).map((b) => [b.x, b.y, b.size, b.pitch, b.count | 0]));
			this.watch = Uint8Array.from(flags);
			this.known = new Uint8Array(this.slots.length);     // slots seen going dark in a sweep, or getting brighter: their lit look is known
			this.samples = []; this.pending = null; this.last = null; this.lastSweep = -1e9; this.lastBusy = 0; this.times = [];
			this.peak = new Float32Array(this.slots.length);      // the brightest each slot has been: "lit" is judged against it
			this.occludedBars = new Array(this.bars.length).fill(false);
			this.occludedSlots = new Uint8Array(this.slots.length);
			this.prevOccluded = new Uint8Array(this.slots.length);
		}
		isBarOccluded(bi) { return !!(this.occludedBars && this.occludedBars[bi]); }
		isSlotOccluded(bi, col) { const b = this.bars[bi]; return !!(b && this.occludedSlots && this.occludedSlots[b.first + col]); }
		anyOccluded() { return !!(this.occludedBars && this.occludedBars.some(Boolean)); }
		// The one box that holds every bar's looked-at strip. Bars far apart make it too big to move in one piece: then one capture a bar.
		// 0.4.20: tail = each bar's strip runs on to its set number. Never at the price of the one-capture look: where the wider box
		// no longer fits one piece and the plain one does, the plain one is kept (the set numbers are then simply not read).
		layout(tail) {
			const mk = (t) => {
				if (!this.bars.length) { return { box: null, one: false }; }
				const w = (b) => (t ? b.cwT : b.cw0), top = (b) => (t ? b.cyT : b.cy0);
				const x0 = Math.min(...this.bars.map((b) => b.cx)), y0 = Math.min(...this.bars.map(top));
				const x1 = Math.max(...this.bars.map((b) => b.cx + w(b))), y1 = Math.max(...this.bars.map((b) => b.bot));
				const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
				return { box, one: box.w * box.h * 4 <= ONE_MAX };
			};
			let L = mk(!!tail);
			if (tail && !L.one && mk(false).one) { tail = false; L = mk(false); }
			this.tail = !!tail;
			for (const b of this.bars) { b.cw = this.tail ? b.cwT : b.cw0; b.cy = this.tail ? b.cyT : b.cy0; b.ch = b.bot - b.cy; }
			this.box = L.box; this.one = L.one;
		}
		// 0.4.20: are these the bars this reader looks at already (same places, sizes, slot counts)? Then which slots may name a press
		// can change (setWatch) without the reader starting over: what it knows of the fight stays (the review of 12-09).
		sameBars(bars) { return this.geo === JSON.stringify((bars || []).map((b) => [b.x, b.y, b.size, b.pitch, b.count | 0])); }
		// the watch flags setBars would set for these bars (same rule), for setWatch
		static flagsOf(bars) {
			const any = (bars || []).some((b) => (b.watch || []).some(Boolean)), out = [];
			(bars || []).forEach((b) => { const n = b.count | 0; if (!(b.size >= 12) || n < 1) { return; } for (let c = 0; c < n; c++) { out.push(any ? (b.watch && b.watch[c] ? (b.watch[c] === 2 ? 2 : 1) : 2) : 1); } });
			return out;
		}
		// one look at the bars. Returns false when the game could not be seen. (t = the clock before the look; the look is stamped
		// with the clock AFTER its capture, which is when those pixels were on screen.)
		sample(t) {
			const n = this.slots.length;
			if (!n) { return false; }
			// 0.4.20: the set-number strips are read only while they lie inside the game window (a bar docked at its right edge)
			const gw = CR.A && CR.A.size ? CR.A.size().w : 0, fits = !(gw > 0) || this.bars.every((b) => b.cx + b.cwT <= gw);
			if (fits !== this.tailWant) { this.tailWant = fits; this.layout(fits); }
			const c0 = clock();
			const lum = new Float32Array(n), white = new Int16Array(n);
			// 0.3.0: each slot's colour (the mean of its bright pixels, r + g + b > COLOUR_MIN): the combat style, read like CRUOR's bar style
			const col = new Float32Array(3 * n), coln = new Int16Array(n);
			const whole = this.one ? CR.A.regionRaw(this.box.x, this.box.y, this.box.w, this.box.h) : null;
			if (this.one && !whole) { this.fails++; return false; }
			const pix = [];
			if (whole) { pix.push({ bin: whole, x: this.box.x, y: this.box.y, w: this.box.w, h: this.box.h }); }
			// 0.4.22: detect RS3 hover tooltips covering a bar by checking inter-slot divider gaps AND the bar's outer top/bottom bezel rows.
			// A real GCD dims icons only and never alters the outer bar frame; an RS3 tooltip paints flat dark fill (RGB 5..24, spread <= 8)
			// across both consecutive divider gaps and the top or bottom bezel right outside the icons. Zero hits on clean or GCD-dimmed bars.
			const occBars = new Array(this.bars.length).fill(false);
			const occSlots = new Uint8Array(n);
			const isFlatTT = (bin, sw, sh, x0, x1, y0, y1) => {
				x0 = Math.max(0, x0); x1 = Math.min(sw, x1); y0 = Math.max(0, y0); y1 = Math.min(sh, y1);
				if (x1 <= x0 || y1 <= y0) { return false; }
				let hit = 0, tot = (x1 - x0) * (y1 - y0);
				for (let y = y0; y < y1; y++) {
					let i = (y * sw + x0) * 4;
					for (let x = x0; x < x1; x++, i += 4) {
						const bl = bin.charCodeAt(i), g = bin.charCodeAt(i + 1), rd = bin.charCodeAt(i + 2);
						const mn = bl < g ? (bl < rd ? bl : rd) : (g < rd ? g : rd);
						const mx = bl > g ? (bl > rd ? bl : rd) : (g > rd ? g : rd);
						if (mn >= 5 && mx <= 24 && mx - mn <= 8) { hit++; }
					}
				}
				return hit * 100 >= 55 * tot;
			};
			for (let bi = 0; bi < this.bars.length; bi++) {
				const b = this.bars[bi];
				const bin = whole || CR.A.regionRaw(b.cx, b.cy, b.cw, b.ch);
				if (!bin) { this.fails++; return false; }
				if (!whole) { pix.push({ bin, x: b.cx, y: b.cy, w: b.cw, h: b.ch }); }
				const sw = whole ? this.box.w : b.cw, sh = whole ? this.box.h : b.ch, gx = whole ? this.box.x : b.cx, gy = whole ? this.box.y : b.cy;
				const oy = b.ry - gy;
				for (let c = 0; c < b.cols.length; c++) {
					const x0 = b.cols[c][0] - gx, x1 = b.cols[c][1] - gx;
					let sum = 0, wh = 0, cr = 0, cg = 0, cb = 0, cn = 0;
					for (let r = 0; r < b.rh; r++) {
						let i = ((r + oy) * sw + x0) * 4;
						for (let x = x0; x < x1; x++, i += 4) {
							const bl = bin.charCodeAt(i), g = bin.charCodeAt(i + 1), rd = bin.charCodeAt(i + 2);
							sum += bl + g + rd;
							if (bl + g + rd > COLOUR_MIN) { cr += rd; cg += g; cb += bl; cn++; }
							if (bl >= WHITE && g >= WHITE && rd >= WHITE) { wh++; }
						}
					}
					lum[b.first + c] = sum / (3 * (x1 - x0) * b.rh);
					white[b.first + c] = wh;
					const ci = b.first + c;
					coln[ci] = cn;
					if (cn) { col[3 * ci] = cr / cn; col[3 * ci + 1] = cg / cn; col[3 * ci + 2] = cb / cn; }
				}
				if (b.cols.length >= 2) {
					const dy0 = Math.round(b.y + 4) - gy, dy1 = Math.round(b.y + b.size - 4) - gy;
					const ty0 = Math.round(b.y - 3) - gy, ty1 = Math.round(b.y) - gy;
					const by0f = Math.round(b.y + b.size + 1) - gy, by1f = Math.round(b.y + b.size + 4) - gy;
					const gapHit = new Uint8Array(b.cols.length - 1);
					let gCount = 0;
					for (let c = 0; c < b.cols.length - 1; c++) {
						const sx = Math.round(b.x + c * b.pitch);
						const dx0 = sx + b.size + 1 - gx, dx1 = Math.round(b.x + (c + 1) * b.pitch) - 1 - gx;
						const fx0 = sx + 4 - gx, fx1 = sx + b.size - 4 - gx;
						if (isFlatTT(bin, sw, sh, dx0, dx1, dy0, dy1) && (isFlatTT(bin, sw, sh, fx0, fx1, ty0, ty1) || isFlatTT(bin, sw, sh, fx0, fx1, by0f, by1f))) {
							gapHit[c] = 1; gCount++;
						}
					}
					if (gCount >= 2) {
						occBars[bi] = true;
						for (let c = 0; c < b.cols.length; c++) {
							if ((c > 0 && gapHit[c - 1]) || (c < gapHit.length && gapHit[c])) { occSlots[b.first + c] = 1; }
						}
					}
				}
			}
			const prevOcc = this.occludedSlots && this.occludedSlots.length === n ? this.occludedSlots : new Uint8Array(n);
			this.prevOccluded = prevOcc; this.occludedSlots = occSlots; this.occludedBars = occBars;
			const c1 = clock();
			const now = CR.now();
			t = t == null || now > t ? now : t;
			if (this.samples.length && t < this.samples[this.samples.length - 1].t) {     // the clock went backwards: start clean
				this.samples = []; this.pending = null; this.lastSweep = -1e9; this.lastBusy = 0;
			}
			this.reads++; this.lastOk = t;
			let top = 0;
			for (let i = 0; i < n; i++) { if (lum[i] > top) { top = lum[i]; } }
			this.black = top < FLOOR ? this.black + 1 : 0;      // reads in a row with every slot near black
			this.pix = pix;                                     // the newest look's pictures, for px()
			// 0.4.20 (the review of 12-09): a bar shows ANOTHER SET on this very look (this.changing, set by ui.js: barsets.js sees
			// another set number on the picture than the one in force, for the first time). The icons are other icons now, so nothing
			// of the looks before may be compared with this one: it read as a press, and a press made a moment earlier was named by a
			// slot of the other set. A press still waiting for its name is settled with what was seen before; the fight's own clock
			// (lastSweep, lastBusy) stays.
			if (this.changing && this.samples.length && this.changing()) {
				this.finishPending(t, true);
				this.samples = []; this.known.fill(0); this.peak.fill(0);
			}
			const prev = this.samples.length ? this.samples[this.samples.length - 1] : null;
			this.samples.push({ t, lum, white, col, coln });
			while (this.samples.length && t - this.samples[0].t > KEEP) { this.samples.shift(); }
			// A sweep = the lit ability icons go dark TOGETHER. Counting slots (not their middle value) keeps it working when most
			// abilities are already cooling. Only slots that hold an ability are counted: items never darken and would hide a sweep.
			// MEASURED on his two recordings: at a real sweep at least half of the lit icons drop (5-21 of them); other events move 2.
			// Some icons get BRIGHTER at a sweep (an ability whose own cooldown ends on that tick goes from black to cooldown-grey),
			// so brighter icons do not rule a sweep out; they only may not outnumber the darker ones (a bar switch).
			// "Lit" counts only icons whose lit look is KNOWN (seen going dark in a sweep, or getting brighter). At the start nothing is
			// known, so an icon that is part-way through a cooldown when Follow is pressed mid-fight cannot pass for lit and raise the bar
			// a sweep has to clear (a reviewer's made-up bar with 8 of 14 abilities cooling: 0 of 4 presses seen before this).
			let drops = 0, rises = 0, lit = 0;
			const went = [];
			if (prev) {
				for (let i = 0; i < n; i++) {
					if (occSlots[i] || prevOcc[i]) { continue; }
					const p = prev.lum[i];
					if (p > this.peak[i]) { this.peak[i] = p; }
					if (!this.watch[i]) { continue; }
					if (p < FLOOR) { if (lum[i] > 2 * FLOOR) { rises++; this.known[i] = 1; } continue; }
					if (this.known[i] && p >= 0.6 * this.peak[i]) { lit++; }
					if (lum[i] < DROP * p) { drops++; went.push(i); } else if (lum[i] * DROP > p) { rises++; this.known[i] = 1; }
				}
			}
			this.last = { drops, rises, lit };
			// "Busy" = the global cooldown is running right now: icons whose lit look is known are there (not black: a cooldown's first
			// frames are, and so is a bar that went away), and not one of them is lit.
			// It tells a fight that is still going from a fight that ended even when sweeps were missed (see brain.idle).
			let knownSeen = 0, knownLit = 0;
			for (let i = 0; i < n; i++) {
				if (occSlots[i] || !this.watch[i] || !this.known[i] || lum[i] < FLOOR) { continue; }
				knownSeen++;
				if (lum[i] >= 0.6 * this.peak[i]) { knownLit++; }
			}
			if (knownSeen >= 2 && knownLit === 0) { this.lastBusy = t; }
			// (Tried 12-05 and dropped: "icons that go BLACK are the bar going away, not a press". On his recordings a real cooldown takes
			// most icons under the black floor for its first frames: that rule lost 9 of 20 real presses.)
			const anyOcc = occBars.some(Boolean);
			const minDrops = Math.max(anyOcc ? 4 : 2, Math.ceil(SHARE * lit));
			if (prev && drops >= minDrops && drops > rises && t - this.lastSweep > SWEEP_GAP) {
				// the cooldown started somewhere between the read before and this one
				const ts = (prev.t + t) / 2;
				this.finishPending(t, true);
				this.lastSweep = t; this.sweeps++;
				for (const i of went) { this.known[i] = 1; }
				// "before" = the looks 0.5-0.1 s earlier; when looks come further apart than that (a slow capture), the look just before
				// (without one, a slot ALREADY showing a number would be named as the one just pressed)
				const pre = new Int16Array(n);
				let had = false;
				for (const s of this.samples) {
					if (s.t >= t - PRE0 && s.t <= t - PRE1) { had = true; for (let i = 0; i < n; i++) { if (s.white[i] > pre[i]) { pre[i] = s.white[i]; } } }
				}
				if (!had) { pre.set(prev.white); }
				// Which slots may name the press: the ones that hold an ability (a special's slot shows no number). See named() for the rest.
				const cand = new Uint8Array(n);
				for (let i = 0; i < n; i++) { if (this.watch[i] === 1 && !occSlots[i]) { cand[i] = 1; } }
				this.pending = { at: t, ts, pre, post: new Int16Array(n), seen: 0, cand };
				if (this.onSweep) { this.onSweep(ts); }
			} else if (this.pending) {
				const p = this.pending;
				// Inside the window. Or, when looks come so far apart that none fell inside it, the first look after it: the number
				// stays on the slot for the whole cooldown, so a late look still names the press (before this, such a press went
				// unnamed and was taken as the expected step: two wrong steps on the first live run).
				if (t >= p.at + POST0 && (t <= p.at + POST1 || (p.seen === 0 && t <= p.at + LATE))) {
					p.seen++;
					for (let i = 0; i < n; i++) { if (!occSlots[i] && white[i] > p.post[i]) { p.post[i] = white[i]; } }
					if (t > p.at + POST1 || this.named(p).hit) { this.finishPending(t, false); }   // the number is there: no need to wait
				} else if (t > p.at + POST1) { this.finishPending(t, false); }
			}
			this.times.push([t, c1 - c0, clock() - c0]);
			if (this.times.length > 120) { this.times.shift(); }
			return true;
		}
		// 0.3.5: which slots may name a press, changed without starting over (predict names slots by picture while it runs; SONET's live
		// run watched only the 2 slots she had set, so every other press read "no number"). Same values as setBars' watch.
		setWatch(flags) {
			if (!flags || flags.length !== this.watch.length) { return; }
			for (let i = 0; i < flags.length; i++) { this.watch[i] = flags[i] === 2 ? 2 : (flags[i] ? 1 : 0); }
		}
		// a pixel of the newest look, in game-window pixels: [r, g, b], or null outside what was captured
		px(x, y) {
			for (const p of this.pix || []) {
				const X = x - p.x, Y = y - p.y;
				if (X >= 0 && Y >= 0 && X < p.w && Y < p.h) { const i = (Y * p.w + X) * 4; return [p.bin.charCodeAt(i + 2), p.bin.charCodeAt(i + 1), p.bin.charCodeAt(i)]; }
			}
			return null;
		}
		// Which slot shows a NEW countdown number since just before the sweep.
		//  - only a slot that holds an ability: an item's stack count (arrows) changes too and would fake one;
		//  - the number must have APPEARED: the slot's white pixels grow to at least 1.7 times what they were. An ability that was
		//    already cooling cannot be the one pressed, yet its countdown keeps changing digits and would be named instead whenever
		//    the real press shows no number (a special, a basic); the rotation then stalls with an "off-plan" chip (his 12-05 test).
		//    MEASURED on the 36 recorded presses: a real press takes its slot from 0-6 white pixels to 27-57 (Rapid Fire, whose lit
		//    picture has 14-17 of its own: x1.88 and x2.36); a running countdown changing digits grows x1.50 at most (16 to 24).
		//    Tried first and dropped: "the slot went dark at this sweep". The pressed slot's own bright number keeps it from going
		//    dark enough (Greater Death's Swiftness and Deadshot lost their names on the recordings).
		named(p) {
			let best = -1, bg = 0;
			for (let i = 0; i < this.slots.length; i++) {
				const g = p.post[i] - p.pre[i];
				if (p.cand[i] && g > bg && 10 * p.post[i] >= 17 * p.pre[i]) { bg = g; best = i; }
			}
			return { best, bg, hit: best >= 0 && bg >= Math.max(6, Math.round(GAIN * this.slots[best].area)) };
		}
		finishPending(t, cut) {
			const p = this.pending;
			if (!p) { return; }
			this.pending = null;
			const { best, bg, hit } = this.named(p);
			const res = { t: p.ts, slot: hit ? this.slots[best] : null, gain: bg, best: best >= 0 ? this.slots[best] : null, cut: !!cut, looks: p.seen };
			this.log.push(res);
			if (this.log.length > 60) { this.log.shift(); }
			if (this.onIdent) { this.onIdent(p.ts, res.slot, res); }
		}
		// looks a second and what a look costs, over the last `span` seconds (for the menu and the report)
		pace(t, span) {
			const xs = this.times.filter((x) => t - x[0] <= (span || 10));
			if (xs.length < 2) { return null; }
			const dur = xs[xs.length - 1][0] - xs[0][0];
			const avg = (k) => xs.reduce((s, x) => s + x[k], 0) / xs.length;
			return { rate: dur > 0 ? (xs.length - 1) / dur : 0, capture: avg(1), look: avg(2), n: xs.length };
		}
		// for the "what I see" line in the menu
		status(t) {
			return { reads: this.reads, fails: this.fails, age: this.lastOk ? t - this.lastOk : null, sweeps: this.sweeps,
				sinceSweep: this.lastSweep > -1e8 ? t - this.lastSweep : null, slots: this.slots.length, black: this.black >= 20,
				pace: this.pace(t, 10), captures: this.one ? 1 : this.bars.length };
		}
	};
})();
