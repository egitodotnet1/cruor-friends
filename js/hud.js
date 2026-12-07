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
	// the whole window as px(x, y) -> the bars it holds, or null. k = icon size / 34 (tried: the marked bars' size, then 1).
	CR.findHud = function (px, w, h, ks) {
		for (const k of ks || [1]) {
			const t = CR.adrenCore.findTrack(px, w, h, Math.round(100 * k), "life");
			if (!t) { continue; }
			const x = Math.round(t.xl + DX * k), y = Math.round(t.y + DY * k);
			if (x < -4 || y + SIZE * k > h + 2) { continue; }
			const bar = (yy, name) => ({ name, x: Math.max(0, x), y: Math.round(yy), size: Math.round(SIZE * k), pitch: Math.round(PITCH * k * 1000) / 1000, slots: new Array(COUNT).fill(null).map(() => ({ ab: null, key: "", pic: null })) });
			return { k, life: t, main: bar(y, "found"), upper: UP.map((d, i) => bar(t.y + d * k, "found " + (i + 1))).filter((b) => b.y >= 0) };
		}
		return null;
	};
	// do the marked bars sit where the screen's action bar is? (the main one within 8 px of the found one)
	CR.hudMatches = function (bars, hud) {
		if (!hud) { return false; }
		return bars.some((b) => Math.abs(b.x - hud.main.x) <= 8 * hud.k && Math.abs(b.y - hud.main.y) <= 8 * hud.k && Math.abs(b.size - hud.main.size) <= 3);
	};
})();
