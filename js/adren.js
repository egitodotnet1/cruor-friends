"use strict";
// adren.js - reads the adrenaline bar (0.2.1) and the life bar (0.3.0, CR.Life, the same way with red), the idea of CRUOR's exact reader: count the gold pixels along the bar's fill.
// MEASURED on his recording (the bar's own text beside it, 10 frames): the track is 101 gold pixels long at his 34 px icons and one
// pixel is one percent (22.5 % = 22 px, 77.5 % = 78 px, 99.5 % = 100 px); 100 to 110 % all fill it, so a full bar reads "100+" (110).
// Finding it (its place is not fixed in Alt1): around the marked action bars, a row with a light frame pixel at each end, only gold or
// the dark track between them, and the gold starting at the left end. Only the adrenaline bar fills with gold (life is red, prayer
// purple, summoning teal), so at 0 % it cannot be found: the value is unknown until the bar shows some gold. Its place is kept and
// checked on every read (its left frame end still there); when it moves it is looked for again, at most once a second.
(function () {
	const CR = (window.CR = window.CR || {});
	const FULL_PX = 101;                                        // gold pixels of a full bar at 34 px icons
	// 0.4.7 (his Felca frame at the Christmas area, 12-08 17:12: lime-green ground (153, 171, 52) passed the end-blend rule below and, 98
	// px long, out-filled his real 9 % bar, so the card said 100 %): the bar's gold is always redder than green (29,547 fill pixels on 248
	// real frames: red - green >= 3; that grass: -18)
	const isGold = (r, g, b) => r > 170 && g > 110 && b < 90 && r > g;
	// 0.3.4 (SONET's live run: at the game's 100 % the 101st pixel is the bar end's blend, (176, 151, 94), so a full bar read 99 and a
	// 100 % ultimate was never allowed): the fill also takes that blend
	const isFill = (r, g, b) => isGold(r, g, b) || (r >= 150 && g >= 120 && b <= 110 && r - b >= 50 && r > g);
	// CRUOR's life reader (CRUOR's life reader) takes r > 140, g < 70, b < 70. On the other account's interface (12-07 screenshot) the bar's
	// top rows are a lighter red (244, 122, 90): "much redder than green and blue" takes both and never the gold adrenaline (241, 191, 44).
	const isRed = (r, g, b) => r > 140 && r - g >= 70 && r - b >= 80;
	const isFrame = (r, g, b) => { const m = Math.max(r, g, b), n = Math.min(r, g, b); return m >= 75 && m <= 140 && m - n <= 30; };
	const isDark = (r, g, b) => Math.max(r, g, b) < 70;
	// The two bars this file reads. off = where the fill starts after the light frame pixel, first = the first pixel that must be filled
	// (life's first column is a darker red), len = the fill's length at 34 px icons.
	//   adrenaline: gold, from frame + 2, 101 px, value = gold pixels (one a percent; a full bar = 110, the overcap);
	//   life (0.3.0): red, from frame + 3, 100 px, value = the last red pixel's place, as CRUOR's read_hp (life points 0-100 %).
	const KINDS = {
		// a full track = 110 (100-110 %, the overcap cannot be told apart); one pixel short of it = 100 (the game's 99.5-100 %)
		adren: { fill: isFill, run: isGold, off: 2, first: 2, len: 101, pair: true, value: (n, last, len) => (n >= len ? 110 : (n >= len - 1 ? 100 : Math.min(100, Math.round((n * FULL_PX / len) * 10) / 10))) },
		life: { fill: isRed, off: 3, first: 4, len: 100, mid: true, value: (n, last, len) => Math.max(0, Math.min(100, Math.round(((last + 1) * 100 / len) * 10) / 10)) },
	};
	// px(x, y) -> [r, g, b] over a w x h picture. Returns { y, xl, len } (xl = the light frame pixel at the bar's left end) or null.
	// A full bar has no light right end (it glows), so only the left end is used.
	function findTrack(px, w, h, len, kind) {
		const K = KINDS[kind || "adren"];
		let best = null, bestN = 0;
		const rows = [];
		for (let y = 0; y < h; y++) {
			for (let xl = 0; xl + K.off + len <= w; xl++) {
				const f = px(xl, y);
				if (!isFrame(f[0], f[1], f[2])) { continue; }
				const g0 = px(xl + K.first, y);
				if (!K.fill(g0[0], g0[1], g0[2])) { continue; }
				let n = 0, end = 0, other = 0;
				for (let i = 0; i < len; i++) {
					const p = px(xl + K.off + i, y);
					if (K.fill(p[0], p[1], p[2])) { if (end) { other++; } else { n++; } } else if (isDark(p[0], p[1], p[2])) { end = 1; } else if (!end && i < K.first - K.off + 1) { n++; } else { other++; }
				}
				if (n >= 3 && other <= 3 && !K.pair && n > bestN) { best = { y, xl, len: measure(px, w, y, xl, len, K) }; bestN = n; }
				if (n >= 3 && other <= 3) { rows.push([y, xl, n]); }
			}
		}
		// 0.4.7, adrenaline (pair): the bar is several pixel rows tall, so a row counts only when the row right above or below it starts at
		// the same left end too (on 248 real frames the chosen row always had one; the Christmas grass streak had none). Among those, the
		// most fill wins, the first in reading order on a tie, as before
		if (K.pair) {
			const at = new Set(rows.map((r) => r[0] + "," + r[1]));
			for (const r of rows) {
				if (r[2] > bestN && (at.has((r[0] - 1) + "," + r[1]) || at.has((r[0] + 1) + "," + r[1]))) { best = { y: r[0], xl: r[1] }; bestN = r[2]; }
			}
			if (best) { best.len = measure(px, w, best.y, best.xl, len, K); }
		}
		// life: the middle of the rows that read as fully as the best one (its top rows are lighter, its bottom ones darker), the row
		// CRUOR reads (625 on his client = 120 on the recording), and the anchor hud.js measures the action bar from
		if (best && K.mid) {
			const ys = rows.filter((r) => r[1] === best.xl && r[2] >= bestN - 1).map((r) => r[0]);
			best.y = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
		}
		return best;
	}
	// 0.3.0 (the tester's Felca frames: 33 px icons scaled the track to 98 px, the real one is 101, every read ~3 % high): the track's own
	// length. Its right end = the first light frame pixel after the dark part of the track (101 px on both of his interfaces). A full bar
	// has no light right end (it glows): then the fill's own run is the length. Either must be within -5 % / +6 % of the scaled guess.
	function measure(px, w, y, xl, len, K) {
		let x = xl + K.off, run = 0;
		while (x < w && (K.run || K.fill)(...px(x, y))) { x++; run++; }       // the run is measured with the strict gold (the end blend and the glow past it do not count)
		if (K.run && x < w && K.fill(...px(x, y))) { run++; }                  // ...but the one end-blend pixel right after it is the track's last pixel
		let dark = 0;
		for (; x < w && x <= xl + K.off + Math.ceil(len * 1.06) + 1; x++) {
			const p = px(x, y);
			if (isFrame(p[0], p[1], p[2]) && dark) { const L = x - xl - K.off - 1; return L >= 0.95 * len && L <= 1.06 * len ? L : len; }
			dark = Math.max(p[0], p[1], p[2]) < 120 ? 1 : 0;
		}
		return run >= 0.95 * len && run <= 1.06 * len ? run : len;
	}
	// the reading on a found track: percent, or null when its left end is gone (the bar moved or is covered)
	function readTrack(px, t, kind) {
		const K = KINDS[kind || "adren"];
		const a = px(t.xl, t.y);
		if (!isFrame(a[0], a[1], a[2])) { return null; }
		let n = 0, last = -1;
		for (let i = 0; i < t.len; i++) { const p = px(t.xl + K.off + i, t.y); if (K.fill(p[0], p[1], p[2])) { n++; last = i; } }
		return K.value(n, last, t.len);
	}
	CR.adrenCore = { findTrack, readTrack, KINDS };

	// the live reader: one small capture of the bar's row a read (a bigger one only while looking for it)
	class BarReader {
		constructor(kind) { this.kind = kind; this.track = null; this.lastFind = -1e9; this.value = null; this.t = -1e9; }
		reset() { this.track = null; this.lastFind = -1e9; this.value = null; }
		// bars as stored; now in seconds. Returns the percent or null (unknown).
		read(bars, now) {
			const K = KINDS[this.kind];
			if (!bars || !bars.length || !CR.A.canPixel()) { this.value = null; return null; }
			if (this.track) {
				// 0.4.4: read a 3-row strip (t.y-1 .. t.y+1) so a 1-px HUD shift or single-row glow/compression glitch never drops the read.
				const t = this.track, w = t.len + K.off, yTop = Math.max(0, t.y - 1), hRow = t.y > 0 ? 3 : 2;
				const raw = CR.A.regionRaw(t.xl, yTop, w, hRow);
				if (raw) {
					const readRow = (ry) => {
						const rowOff = (ry - yTop) * w;
						return readTrack((x) => { const i = (rowOff + (x - t.xl)) * 4; return [raw.charCodeAt(i + 2), raw.charCodeAt(i + 1), raw.charCodeAt(i)]; }, { xl: t.xl, y: ry, len: t.len }, this.kind);
					};
					const vals = [];
					const v0 = readRow(t.y);
					if (v0 != null) { vals.push([v0, t.y]); }
					if (t.y > yTop) { const vu = readRow(t.y - 1); if (vu != null) { vals.push([vu, t.y - 1]); } }
					if (t.y + 1 < yTop + hRow) { const vd = readRow(t.y + 1); if (vd != null) { vals.push([vd, t.y + 1]); } }
					if (vals.length) {
						let v = v0;
						if (v == null) { v = vals[0][0]; t.y = vals[0][1]; }
						else if (vals.length >= 3) {
							const near = vals.map((x) => x[0]).filter((x) => Math.abs(x - v0) <= 3).sort((a, b) => a - b);
							if (near.length === 3) { v = near[1]; }
						}
						this.value = v; this.t = now; return v;
					}
				}
				this.track = null;
			}
			if (now - this.lastFind < 1.0) { this.value = null; return null; }
			this.lastFind = now;
			const sz = CR.A.size(), S = Math.max(...bars.map((b) => b.size)), k = S / 34;
			const x0 = Math.max(0, Math.round(Math.min(...bars.map((b) => b.x)) - 60 * k));
			const x1 = Math.min(sz.w || 1e9, Math.round(Math.max(...bars.map((b) => b.x + b.pitch * b.slots.length)) + 300 * k));
			const y0 = Math.max(0, Math.round(Math.min(...bars.map((b) => b.y)) - 160 * k));
			const y1 = Math.min(sz.h || 1e9, Math.round(Math.max(...bars.map((b) => b.y + b.size)) + 160 * k));
			const w = x1 - x0, h = y1 - y0;
			if (w < 20 || h < 4 || w * h * 4 > 4000000) { this.value = null; return null; }
			const raw = CR.A.regionRaw(x0, y0, w, h);
			if (!raw) { this.value = null; return null; }
			const px = (x, y) => { const i = (y * w + x) * 4; return [raw.charCodeAt(i + 2), raw.charCodeAt(i + 1), raw.charCodeAt(i)]; };
			const f = findTrack(px, w, h, Math.round(K.len * k), this.kind);
			if (!f) { this.value = null; return null; }
			this.track = { y: f.y + y0, xl: f.xl + x0, len: f.len };
			this.value = readTrack(px, f, this.kind); this.t = now;
			return this.value;
		}
	}
	CR.Adren = class extends BarReader { constructor() { super("adren"); } };
	CR.Life = class extends BarReader { constructor() { super("life"); } };
})();
