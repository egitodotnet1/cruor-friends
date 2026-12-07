"use strict";
// bars.js - "My bars": the player shows where their action bar is (two clicks on a picture of their own screen) and the page finds the
// slots and recognises the abilities on them from the bundled pictures. Works at any interface size (Alt1's own reader needs 100 %).
// Recognition is CRUOR's own method (cruor_icons.py): each slot against every picture by normalised correlation (a dimmed icon still
// matches), skipping the keybind label corner and the 1 px frame, over a few pixels of shift. A slot counts as read at 0.82 or more
// and 0.15 ahead of the best different ability; anything less is left for the player to set by hand.
(function () {
	const CR = (window.CR = window.CR || {});
	const B = (CR.bars = {});
	const SLOT_BG = 20, LABEL_Y = 0.60, LABEL_X = 0.80;
	B.MIN_SCORE = 0.82; B.MIN_MARGIN = 0.15;
	B.ICON_OF_STEP = 30 / 36;                               // an icon is 30 px of a 36 px slot step at 100 % interface: the same share at any size
	B.picture = null;                                       // the last picture of the game window (ImageData)

	B.take = function () {
		const s = CR.A.size();
		const img = s.w ? CR.A.capture(0, 0, s.w, s.h) : null;
		if (img) { B.picture = img; }                         // a failed retake keeps the picture that is on screen in the menu
		return img;
	};

	let icons = null, live = [];                            // icons = the full set once loaded; live = the set the matcher uses now
	B.loadIcons = function () {
		if (icons) { live = icons; return Promise.resolve(icons); }
		const list = CR.ABILITIES.filter((a) => a.icon);
		return Promise.all(list.map((a) => new Promise((res) => {
			const im = new Image();
			im.onload = () => res({ ab: a, img: im });
			im.onerror = () => res(null);
			im.src = "icons/" + a.icon;
		}))).then((r) => {
			const got = r.filter(Boolean);
			tcache.clear();
			if (got.length === list.length) { icons = got; live = got; return got; }     // all there: keep them for good
			icons = null; live = got;                                         // some missing (helper closed?): use what came, ask again next time
			return got;
		});
	};

	function unit(v) {                                      // zero mean, unit length: brightness and contrast drop out
		let m = 0;
		for (let i = 0; i < v.length; i++) { m += v[i]; }
		m /= v.length;
		let n = 0;
		for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; }
		n = Math.max(Math.sqrt(n), 1e-3);
		for (let i = 0; i < v.length; i++) { v[i] /= n; }
		return v;
	}
	const tcache = new Map();
	function templates(S) {                                 // every bundled picture at icon size S, as a vector over the compared pixels
		if (tcache.has(S)) { return tcache.get(S); }
		const ox = [], oy = [];
		for (let y = 1; y < S - 1; y++) {
			for (let x = 1; x < S - 1; x++) {
				if (y >= Math.floor(S * LABEL_Y) && x < Math.floor(S * LABEL_X)) { continue; }     // the keybind label
				ox.push(x); oy.push(y);
			}
		}
		const c = document.createElement("canvas");
		c.width = c.height = S;
		const g = c.getContext("2d", { willReadFrequently: true });
		g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
		const T = live.map((ic) => {
			g.fillStyle = `rgb(${SLOT_BG},${SLOT_BG},${SLOT_BG})`;                               // see-through corners show the slot's dark grey
			g.fillRect(0, 0, S, S);
			g.drawImage(ic.img, 0, 0, S, S);
			const d = g.getImageData(0, 0, S, S).data, v = new Float32Array(ox.length * 3);
			for (let k = 0; k < ox.length; k++) { const p = (oy[k] * S + ox[k]) * 4; v[3 * k] = d[p]; v[3 * k + 1] = d[p + 1]; v[3 * k + 2] = d[p + 2]; }
			return unit(v);
		});
		const t = { ox, oy, T, buf: new Float32Array(ox.length * 3), sc: new Float32Array(live.length) };
		if (tcache.size > 8) { tcache.clear(); }
		tcache.set(S, t);
		return t;
	}
	// every picture's score for the S x S box whose top-left corner is (sx, sy) in the picture
	function scoresAt(img, sx, sy, S, t) {
		const W = img.width, H = img.height, d = img.data, v = t.buf, n = t.ox.length;
		if (sx < 0 || sy < 0 || sx + S > W || sy + S > H) { t.sc.fill(-1); return t.sc; }
		for (let k = 0; k < n; k++) { const p = ((sy + t.oy[k]) * W + sx + t.ox[k]) * 4; v[3 * k] = d[p]; v[3 * k + 1] = d[p + 1]; v[3 * k + 2] = d[p + 2]; }
		unit(v);
		for (let i = 0; i < t.T.length; i++) {
			const a = t.T[i];
			let s = 0;
			for (let k = 0; k < v.length; k++) { s += a[k] * v[k]; }
			t.sc[i] = s;
		}
		return t.sc;
	}
	// the best picture for a slot near (sx, sy): a coarse look every 2 px out to R, then every pixel round the best spot
	B.matchSlot = function (img, sx, sy, S, R) {
		const t = templates(S), n = t.T.length;
		if (!n) { return { ab: null, score: 0, margin: 0, dx: 0, dy: 0, sure: false }; }      // no pictures to compare with: every slot is set by hand
		const best = new Float32Array(n).fill(-1);
		let top = -1, tx = 0, ty = 0;
		const look = (dx, dy) => {
			const sc = scoresAt(img, sx + dx, sy + dy, S, t);
			for (let i = 0; i < n; i++) { if (sc[i] > best[i]) { best[i] = sc[i]; } if (sc[i] > top) { top = sc[i]; tx = dx; ty = dy; } }
		};
		const step = R > 2 ? 2 : 1;
		for (let dy = -R; dy <= R; dy += step) { for (let dx = -R; dx <= R; dx += step) { look(dx, dy); } }
		if (step > 1) { const cx = tx, cy = ty; for (let dy = -1; dy <= 1; dy++) { for (let dx = -1; dx <= 1; dx++) { if (dx || dy) { look(cx + dx, cy + dy); } } } }
		let bi = 0;
		for (let i = 1; i < n; i++) { if (best[i] > best[bi]) { bi = i; } }
		let rival = -1;
		const fam = CR.family(live[bi].ab.id);
		for (let i = 0; i < n; i++) { if (CR.family(live[i].ab.id) !== fam && (rival < 0 || best[i] > best[rival])) { rival = i; } }
		const margin = best[bi] - (rival >= 0 ? best[rival] : 0);
		return { ab: live[bi].ab.id, score: best[bi], margin, dx: tx, dy: ty, sure: best[bi] >= B.MIN_SCORE && margin >= B.MIN_MARGIN };
	};

	// From two clicks (the middle of the first and of the last icon) to the bar: icon size, exact place, slot step, and what is on each slot.
	// prior = a bar already saved: every bar of one interface has the same icon size and slot step, so an unreadable bar borrows them.
	// Returns { bar: { x, y, size, pitch, count }, slots: [{ ab, score, margin, sure }], sure } or { error }.
	B.fit = function (img, first, last, count, prior) {
		const dx = last.x - first.x, dy = last.y - first.y;
		if (count < 2 || Math.abs(dx) < 20) { return { error: "close" }; }
		if (Math.abs(dy) > Math.abs(dx)) { return { error: "vertical" }; }
		const pitch0 = dx / (count - 1), S0 = Math.round(pitch0 * B.ICON_OF_STEP);
		if (S0 < 16 || S0 > 96) { return { error: "size" }; }
		const slope = dy / (count - 1);
		let pick = null;
		for (const S of [S0 - 1, S0, S0 + 1]) {
			const res = [];
			for (let c = 0; c < count; c++) {
				const sx = Math.round(first.x + c * pitch0 - S / 2), sy = Math.round(first.y + c * slope - S / 2);
				const m = B.matchSlot(img, sx, sy, S, 5);
				res.push(Object.assign(m, { c, x: sx + m.dx, y: sy + m.dy }));
			}
			const top = res.map((r) => r.score).sort((a, b) => b - a).slice(0, Math.min(5, count));
			const q = top.reduce((a, b) => a + b, 0) / top.length;
			if (!pick || q > pick.q) { pick = { S, res, q }; }
		}
		let S = pick.S;
		const sure = pick.res.filter((r) => r.sure);
		if (sure.length < 2 && prior && Math.abs(prior.size - S0) <= 3) { S = prior.size; }
		let x = first.x - S / 2, pitch = sure.length < 2 && prior && Math.abs(prior.pitch - pitch0) <= 3 ? prior.pitch : pitch0, y = (first.y + last.y) / 2 - S / 2;
		if (sure.length >= 2) {                               // a straight line through the slots that were read: slot 1's place and the step
			const n = sure.length, mc = sure.reduce((a, r) => a + r.c, 0) / n, mx = sure.reduce((a, r) => a + r.x, 0) / n;
			let num = 0, den = 0;
			for (const r of sure) { num += (r.c - mc) * (r.x - mx); den += (r.c - mc) * (r.c - mc); }
			if (den > 0 && sure[sure.length - 1].c - sure[0].c >= 3) { pitch = num / den; }
			x = mx - pitch * mc;
			y = sure.reduce((a, r) => a + r.y, 0) / n;
		} else if (sure.length === 1 && S === pick.S) { x = sure[0].x - pitch * sure[0].c; y = sure[0].y; }
		const bar = { x: Math.round(x * 100) / 100, y: Math.round(y), size: S, pitch: Math.round(pitch * 1000) / 1000, count };
		let borrowed = false;                                 // icon size, step and left edge all copied from a saved bar (exact on his bars, 12-05)
		if (sure.length < 2) {
			// Too little recognised to place the bar by its pictures (a bar of items). MEASURED on his upper bars: snapping to icon
			// edges or to the slot frames was off by 1-2 px or ran away, so: the left edge of a saved bar when this one is stacked on
			// it, the height of the best-matching icon when one comes close, else the two clicks. The arrows are there for the rest.
			if (prior && Math.abs(prior.x - bar.x) <= 6) { bar.x = prior.x; borrowed = S === prior.size && bar.pitch === prior.pitch; }
			const near = pick.res.filter((r) => r.score >= 0.8).sort((a, b) => b.score - a.score)[0];
			if (near) { bar.y = Math.round(near.y + (pick.S - S) / 2); }        // the same centre, whatever size it was matched at
		}
		// A second look, at the fitted place: an icon that is dimmed or mid-cooldown may be too unsure to NAME yet still sit exactly
		// where its picture matches best. Every slot that matches at 0.75 or more joins the straight line (MEASURED on the fight
		// recording: with 9 of 14 named the step came out 40.40, one pixel short at slot 14; his bar's is 40.46).
		const pts = [];
		for (let c = 0; c < count; c++) {
			const r = CR.slotRect(bar, c), m = B.matchSlot(img, r[0], r[1], S, 2);
			if (m.score >= 0.75) { pts.push({ c, x: r[0] + m.dx, y: r[1] + m.dy }); }
		}
		if (pts.length >= 4 && pts[pts.length - 1].c - pts[0].c >= 6) {
			const n = pts.length, mc = pts.reduce((t, r) => t + r.c, 0) / n, mx = pts.reduce((t, r) => t + r.x, 0) / n;
			let num = 0, den = 0;
			for (const r of pts) { num += (r.c - mc) * (r.x - mx); den += (r.c - mc) * (r.c - mc); }
			bar.pitch = Math.round((num / den) * 1000) / 1000;
			bar.x = Math.round((mx - bar.pitch * mc) * 100) / 100;
			bar.y = pts.map((r) => r.y).sort((u, v) => u - v)[Math.floor(n / 2)];
			borrowed = false;
		}
		// a bar that does not lie wholly inside the picture cannot be watched (two clicks at the picture's edge, a wrong slot count)
		if (bar.x < 0 || bar.y < 0 || bar.x + (count - 1) * bar.pitch + S > img.width || bar.y + S > img.height) { return { error: "close" }; }
		return { bar, slots: B.recognise(img, bar), sure: sure.length, placed: pts.length, q: pick.q, borrowed };
	};
	// what is on each slot of a bar whose place is known
	B.recognise = function (img, bar) {
		const out = [];
		for (let c = 0; c < bar.count; c++) {
			const r = CR.slotRect(bar, c), m = B.matchSlot(img, r[0], r[1], bar.size, 2);
			out.push({ ab: m.sure ? m.ab : null, guess: m.ab, score: m.score, margin: m.margin, sure: m.sure });
		}
		return out;
	};
	// a slot's own picture (for the strip's tile when Cruor has no clean icon for it: a special, an item, the player's own ability)
	B.crop = function (img, rect) {
		const c = document.createElement("canvas");
		c.width = rect[2]; c.height = rect[3];
		const g = c.getContext("2d"), part = new ImageData(rect[2], rect[3]);
		for (let y = 0; y < rect[3]; y++) {
			const src = ((rect[1] + y) * img.width + rect[0]) * 4;
			part.data.set(img.data.subarray(src, src + rect[2] * 4), y * rect[2] * 4);
		}
		g.putImageData(part, 0, 0);
		return c.toDataURL("image/png");
	};
})();
