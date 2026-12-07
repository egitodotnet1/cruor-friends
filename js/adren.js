"use strict";
// adren.js - reads the adrenaline bar (0.2.1), the idea of CRUOR's exact reader: count the gold pixels along the bar's fill.
// MEASURED on his recording (the bar's own text beside it, 10 frames): the track is 101 gold pixels long at his 34 px icons and one
// pixel is one percent (22.5 % = 22 px, 77.5 % = 78 px, 99.5 % = 100 px); 100 to 110 % all fill it, so a full bar reads "100+" (110).
// Finding it (its place is not fixed in Alt1): around the marked action bars, a row with a light frame pixel at each end, only gold or
// the dark track between them, and the gold starting at the left end. Only the adrenaline bar fills with gold (life is red, prayer
// purple, summoning teal), so at 0 % it cannot be found: the value is unknown until the bar shows some gold. Its place is kept and
// checked on every read (its left frame end still there); when it moves it is looked for again, at most once a second.
(function () {
	const CR = (window.CR = window.CR || {});
	const FULL_PX = 101;                                        // gold pixels of a full bar at 34 px icons
	const isGold = (r, g, b) => r > 170 && g > 110 && b < 90;
	const isFrame = (r, g, b) => { const m = Math.max(r, g, b), n = Math.min(r, g, b); return m >= 75 && m <= 140 && m - n <= 30; };
	const isDark = (r, g, b) => Math.max(r, g, b) < 70;
	// px(x, y) -> [r, g, b] over a w x h picture; len = the fill's length in pixels (101 at 34 px icons). Returns { y, xl } (the light
	// frame pixel at the bar's left end) or null. A full bar has no light right end (it glows), so only the left end is used.
	function findTrack(px, w, h, len) {
		let best = null, bestGold = 0;
		for (let y = 0; y < h; y++) {
			for (let xl = 0; xl + 2 + len <= w; xl++) {
				const f = px(xl, y);
				if (!isFrame(f[0], f[1], f[2])) { continue; }
				const g0 = px(xl + 2, y);
				if (!isGold(g0[0], g0[1], g0[2])) { continue; }
				let gold = 0, end = 0, other = 0;
				for (let i = 0; i < len; i++) {
					const p = px(xl + 2 + i, y);
					if (isGold(p[0], p[1], p[2])) { if (end) { other++; } else { gold++; } } else if (isDark(p[0], p[1], p[2])) { end = 1; } else { other++; }
				}
				if (gold >= 3 && other <= 3 && gold > bestGold) { best = { y, xl, len }; bestGold = gold; }
			}
		}
		return best;
	}
	// the reading on a found track: percent, or null when its left end is gone (the bar moved or is covered)
	function readTrack(px, t) {
		const a = px(t.xl, t.y);
		if (!isFrame(a[0], a[1], a[2])) { return null; }
		let n = 0;
		for (let i = 0; i < t.len; i++) { const p = px(t.xl + 2 + i, t.y); if (isGold(p[0], p[1], p[2])) { n++; } }
		if (n >= t.len) { return 110; }                         // full: 100-110 %, the overcap cannot be told apart from the fill
		return Math.min(100, Math.round((n * FULL_PX / t.len) * 10) / 10);
	}
	CR.adrenCore = { findTrack, readTrack };

	// the live reader: one small capture of the bar's row a read (a bigger one only while looking for it)
	CR.Adren = class {
		constructor() { this.track = null; this.lastFind = -1e9; this.value = null; this.t = -1e9; }
		reset() { this.track = null; this.lastFind = -1e9; this.value = null; }
		// bars as stored; now in seconds. Returns the percent or null (unknown).
		read(bars, now) {
			if (!bars || !bars.length || !CR.A.canPixel()) { this.value = null; return null; }
			if (this.track) {
				const t = this.track, w = t.len + 2, raw = CR.A.regionRaw(t.xl, t.y, w, 1);
				const v = raw ? readTrack((x) => { const i = (x - t.xl) * 4; return [raw.charCodeAt(i + 2), raw.charCodeAt(i + 1), raw.charCodeAt(i)]; }, t) : null;
				if (v != null) { this.value = v; this.t = now; return v; }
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
			const f = findTrack(px, w, h, Math.round(FULL_PX * k));
			if (!f) { this.value = null; return null; }
			this.track = { y: f.y + y0, xl: f.xl + x0, len: f.len };
			this.value = readTrack(px, f); this.t = now;
			return this.value;
		}
	};
})();
