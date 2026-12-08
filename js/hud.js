"use strict";
// hud.js - finds the action bar on the screen by itself (0.3.0, from his live test on another account: the bars marked on one interface
// pointed at the wrong pixels on the other, and predict said "waiting for a fight" in the middle of one).
// RS3's main action bar always has its row of four stat bars (life, adrenaline, prayer, summoning) right above it. The life bar is found
// the way adren.js finds it (a light frame pixel, then red), anywhere in the window; the style bar sits at a fixed offset from it.
// MEASURED on two interfaces: his recording (life frame x 36, fill row 120 -> bar x 6, y 134, the two bars above at y 50 and 6) and the
// other account's screenshot of 12-07 (life row ~606 -> bar y ~620, the bars above at ~536 and ~492). Offsets are at 34 px icons.
(function () {
	const CR = (window.CR = window.CR || {});
	const DX = -30, DY = 14, UP = [-70, -114], SIZE = 34, PITCH = 40.46, COUNT = 14;
	// the bars a life track (findTrack's { xl, y }) at icon scale k stands for, or null when they would fall off the window
	function hudOf(t, k, h) {
		const x = Math.round(t.xl + DX * k), y = Math.round(t.y + DY * k);
		if (x < -4 || y + SIZE * k > h + 2) { return null; }
		const bar = (yy, name) => ({ name, x: Math.max(0, x), y: Math.round(yy), size: Math.round(SIZE * k), pitch: Math.round(PITCH * k * 1000) / 1000, slots: new Array(COUNT).fill(null).map(() => ({ ab: null, key: "", pic: null })) });
		return { k, life: t, main: bar(y, "found"), upper: UP.map((d, i) => bar(t.y + d * k, "found " + (i + 1))).filter((b) => b.y >= 0) };
	}
	// the life track inside one small window of the picture (x0..x1, y0..y1), in whole-picture coordinates, or null
	function trackIn(px, w, h, len, x0, y0, x1, y1) {
		x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1);
		if (x1 - x0 < len + 4 || y1 - y0 < 3) { return null; }
		const t = CR.adrenCore.findTrack((x, y) => px(x0 + x, y0 + y), x1 - x0, y1 - y0, len, "life");
		return t ? Object.assign(t, { xl: t.xl + x0, y: t.y + y0 }) : null;
	}
	// the whole window as px(x, y) -> the bars it holds, or null. k = icon size / 34 (tried: the marked bars' size, then 1).
	// 0.4.2 (his Felca spot 12-08: a giant pink/orange statue read as a FULL life track higher on screen than his real, full one; findTrack
	// keeps the longest run and, on a tie, the higher one, so the statue won and predict said "your marked bars are not where the action bar
	// is"): hints = the marked bars, tried first. Each is taken as the main bar: its life track would start -DX*k right of it and DY*k above
	// it, so only a small window there is searched (8 px each way). The whole window is searched only when none of them has one there
	// (bars moved or never marked), as before.
	CR.findHud = function (px, w, h, ks, hints) {
		for (const hb of hints || []) {
			if (!hb || !(hb.size > 0)) { continue; }
			const k = hb.size / SIZE, len = Math.round(100 * k);
			const ex = Math.round(hb.x - DX * k), ey = Math.round(hb.y - DY * k);
			const t = trackIn(px, w, h, len, ex - 8, ey - 8, ex + 8 + 3 + Math.ceil(len * 1.06) + 12, ey + 9);
			const r = t && hudOf(t, k, h);
			if (r) { return Object.assign(r, { hinted: true }); }
		}
		for (const k of ks || [1]) {
			const t = CR.adrenCore.findTrack(px, w, h, Math.round(100 * k), "life");
			if (!t) { continue; }
			const r = hudOf(t, k, h);
			if (r) { return r; }
		}
		return null;
	};
	// do the marked bars sit where the screen's action bar is? (the main one within 8 px of the found one)
	CR.hudMatches = function (bars, hud) {
		if (!hud) { return false; }
		return bars.some((b) => Math.abs(b.x - hud.main.x) <= 8 * hud.k && Math.abs(b.y - hud.main.y) <= 8 * hud.k && Math.abs(b.size - hud.main.size) <= 3);
	};
})();
