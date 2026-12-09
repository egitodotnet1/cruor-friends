"use strict";
// icons.js - CRUOR's icon reader (cruor_icons.py), ported rule for rule (0.3.0). What sits in a bar slot, by its picture, and whether the
// slot shows the game's white countdown number. Pictures: iconart.js (CRUOR's own set, loaded as CRUOR loads them).
//   Matcher (cruor_icons.py:60-65, 79-83, 85-135): every picture as a unit vector over the compared pixels (the keybind label - bottom
//   40 % x left 80 % - and the 1 px frame left out), scored against the slot at every shift of +-3 px (SHIFT); a name only when the best
//   score >= 0.82 (MIN_SCORE) and it leads the best DIFFERENT ability (cruor_icons.canonical: a base and its greater version are one) by
//   >= 0.15 (MIN_MARGIN).
//   Countdowns (cruor_icons.py:148-229): white pixels (every channel >= 200, spread <= 45) inside the number's box (y 0.18-0.64, x
//   0.15-0.90 of the icon) that are not the picture's own white (>= 150, dilated by 2 px); 5 or more = the slot is cooling. The picture's
//   place in the slot (+-3 px) is kept only from a clear match (>= 0.80).
// px(x, y) -> [r, g, b] in game-window pixels, or null outside what was captured.
(function () {
	const CR = (window.CR = window.CR || {});
	const SHIFT = 3, MIN_SCORE = 0.82, MIN_MARGIN = 0.15, LABEL_Y = 0.60, LABEL_X = 0.80;
	const COUNTDOWN_MIN_PX = 5, COUNTDOWN_BOX = [0.18, 0.64, 0.15, 0.90];
	const ART = CR.ICONART || { sizes: [], icons: [] };
	const unit = (v) => {
		let m = 0;
		for (let i = 0; i < v.length; i++) { m += v[i]; }
		m /= v.length || 1;
		let n = 0;
		for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; }
		n = Math.max(Math.sqrt(n), 1e-3);
		for (let i = 0; i < v.length; i++) { v[i] /= n; }
		return v;
	};
	const b64 = (s) => (typeof atob === "function" ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(s, "base64")));
	// a picture at size S: the stored one, or (another size) the 34 px one resampled bilinearly
	const artCache = new Map();
	function art(i, S) {
		const k = i + ":" + S;
		if (artCache.has(k)) { return artCache.get(k); }
		const ic = ART.icons[i];
		let out = ic.art[String(S)] ? b64(ic.art[String(S)]) : null;
		if (!out) {
			const B = 34, src = b64(ic.art["34"]);
			out = new Uint8Array(S * S * 3);
			for (let y = 0; y < S; y++) {
				for (let x = 0; x < S; x++) {
					const fx = Math.min(B - 1, Math.max(0, (x + 0.5) * B / S - 0.5)), fy = Math.min(B - 1, Math.max(0, (y + 0.5) * B / S - 0.5));
					const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(B - 1, x0 + 1), y1 = Math.min(B - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
					for (let c = 0; c < 3; c++) {
						const v = (src[(y0 * B + x0) * 3 + c] * (1 - ax) + src[(y0 * B + x1) * 3 + c] * ax) * (1 - ay) + (src[(y1 * B + x0) * 3 + c] * (1 - ax) + src[(y1 * B + x1) * 3 + c] * ax) * ay;
						out[(y * S + x) * 3 + c] = Math.round(v);
					}
				}
			}
		}
		artCache.set(k, out);
		return out;
	}
	// cruor_icons._mask: the compared pixels
	const maskCache = new Map();
	function mask(S) {
		if (maskCache.has(S)) { return maskCache.get(S); }
		const ox = [], oy = [];
		for (let y = 1; y < S - 1; y++) { for (let x = 1; x < S - 1; x++) { if (y >= Math.floor(S * LABEL_Y) && x < Math.floor(S * LABEL_X)) { continue; } ox.push(x); oy.push(y); } }
		const m = { ox, oy };
		maskCache.set(S, m);
		return m;
	}
	const tplCache = new Map();
	function templates(S) {
		if (tplCache.has(S)) { return tplCache.get(S); }
		const m = mask(S);
		const T = ART.icons.map((_ic, i) => {
			const a = art(i, S), v = new Float32Array(m.ox.length * 3);
			for (let k = 0; k < m.ox.length; k++) { const p = (m.oy[k] * S + m.ox[k]) * 3; v[3 * k] = a[p]; v[3 * k + 1] = a[p + 1]; v[3 * k + 2] = a[p + 2]; }
			return unit(v);
		});
		// 0.3.2: the same numbers, also as one Float64 matrix (a picture a row) for the matcher's inner loop (~20 % faster)
		const L = m.ox.length * 3, flat = new Float64Array(T.length * L);
		T.forEach((a, i) => { for (let k = 0; k < L; k++) { flat[i * L + k] = a[k]; } });
		const NS = (2 * SHIFT + 1) * (2 * SHIFT + 1);
		// 0.3.3: the matcher's work arrays, made once per icon size (a 1.1 MB array a slot was being made and thrown away every call)
		const t = { T, m, flat, work: { bufs: new Float64Array(NS * L), buf: new Float32Array(L), sc: new Float64Array(NS), best: new Float32Array(T.length) } };
		tplCache.set(S, t);
		return t;
	}
	// the (S + 6) x (S + 6) window round a slot, read once into one array (0.3.1: one px() call per pixel, not one per pixel per shift);
	// a pixel outside what was captured is -1
	function grab(px, x0, y0, W) {
		const w = new Int16Array(W * W * 3);
		for (let y = 0; y < W; y++) {
			for (let x = 0; x < W; x++) {
				const p = px(x0 + x, y0 + y), o = (y * W + x) * 3;
				if (p) { w[o] = p[0]; w[o + 1] = p[1]; w[o + 2] = p[2]; } else { w[o] = -1; }
			}
		}
		return w;
	}
	// the window's pixels for one shift into buf (false when a compared pixel was not captured)
	function fill(win, W, dx, dy, m, buf) {
		for (let k = 0; k < m.ox.length; k++) {
			const o = ((dy + SHIFT + m.oy[k]) * W + dx + SHIFT + m.ox[k]) * 3;
			if (win[o] < 0) { return false; }
			buf[3 * k] = win[o]; buf[3 * k + 1] = win[o + 1]; buf[3 * k + 2] = win[o + 2];
		}
		return true;
	}
	// 0.3.6: the matcher in steps (SONET: with every core busy one look still ran 95-110 ms, because a slot, once started, had to finish).
	// A job = one slot's shift vectors, then the pictures scored a few at a time, in the same order and with the same sums as one call:
	// matchSlot(px, ...) = matchStart + matchStep(all) + matchResult, so the answers are identical (G3a).
	function matchStart(px, sx, sy, S, own) {
		// 0.4.15: Glacies' own learned pictures (Runic Charge, Smoke Tendrils: "learned", at the end of the list) only read countdowns;
		// naming a slot stays CRUOR's own set, so the answers are still CRUOR's (G3a)
		const t = templates(S), n = NAME_N(), L = t.m.ox.length * 3, NS = (2 * SHIFT + 1) * (2 * SHIFT + 1);
		const w = own ? (t.jobWork = t.jobWork || { bufs: new Float64Array(NS * L), buf: new Float32Array(L), sc: new Float64Array(NS), best: new Float32Array(n) }) : t.work;
		w.best.fill(-2);
		const W = S + 2 * SHIFT, win = grab(px, sx - SHIFT, sy - SHIFT, W), sh = [];
		// every shift's unit vector first, then each picture against several shifts at a time (0.3.2: the same sums in the same order,
		// the picture's numbers loaded once for several shifts)
		for (let dy = -SHIFT; dy <= SHIFT; dy++) {
			for (let dx = -SHIFT; dx <= SHIFT; dx++) {
				if (!fill(win, W, dx, dy, t.m, w.buf)) { continue; }
				unit(w.buf);
				w.bufs.set(w.buf, sh.length * L);
				sh.push([dx, dy]);
			}
		}
		return { t, w, sh, n, L, i: 0, top: -2, tsh: [0, 0] };
	}
	// score the next `count` pictures; true when every picture is done
	function matchStep(job, count) {
		const { t, w, sh, n, L } = job, flat = t.flat, bufs = w.bufs, sc = w.sc, best = w.best, ns = sh.length;
		const end = Math.min(n, job.i + count);
		for (let i = job.i; i < end; i++) {
			const o = i * L;
			let j = 0;
			for (; j + 6 < ns; j += 7) {                                       // seven shifts at a time (0.3.3: 49 = 7 x 7, ~10 % faster than four)
				const b0 = j * L, b1 = b0 + L, b2 = b1 + L, b3 = b2 + L, b4 = b3 + L, b5 = b4 + L, b6 = b5 + L;
				let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, s5 = 0, s6 = 0;
				for (let k = 0; k < L; k++) {
					const v = flat[o + k];
					s0 += v * bufs[b0 + k]; s1 += v * bufs[b1 + k]; s2 += v * bufs[b2 + k]; s3 += v * bufs[b3 + k]; s4 += v * bufs[b4 + k]; s5 += v * bufs[b5 + k]; s6 += v * bufs[b6 + k];
				}
				sc[j] = s0; sc[j + 1] = s1; sc[j + 2] = s2; sc[j + 3] = s3; sc[j + 4] = s4; sc[j + 5] = s5; sc[j + 6] = s6;
			}
			for (; j < ns; j++) { const bo = j * L; let s0 = 0; for (let k = 0; k < L; k++) { s0 += flat[o + k] * bufs[bo + k]; } sc[j] = s0; }
			for (j = 0; j < ns; j++) {
				if (sc[j] > best[i]) { best[i] = sc[j]; }
				if (sc[j] > job.top) { job.top = sc[j]; job.tsh = sh[j]; }
			}
		}
		job.i = end;
		return job.i >= n;
	}
	function NAME_N() { const k = ART.icons.findIndex((ic) => ic.learned); return k < 0 ? ART.icons.length : k; }
	function matchResult(job) {
		const { n } = job, best = job.w.best;
		if (job.top < -1) { return { id: null, score: 0, margin: 0, shift: [0, 0] }; }
		let bi = 0;
		for (let i = 1; i < n; i++) { if (best[i] > best[bi]) { bi = i; } }
		let rival = -1;
		for (let i = 0; i < n; i++) { if (ART.icons[i].canon !== ART.icons[bi].canon && (rival < 0 || best[i] > best[rival])) { rival = i; } }
		const margin = best[bi] - (rival >= 0 ? best[rival] : 0);
		const ok = best[bi] >= MIN_SCORE && margin >= MIN_MARGIN;
		return { id: ok ? ART.icons[bi].id : null, guess: ART.icons[bi].id, score: best[bi], margin, shift: job.tsh };
	}
	// the slot whose icon's top-left corner is (sx, sy), S px: { id, score, margin, shift } (id null when not sure)
	function matchSlot(px, sx, sy, S) {
		const job = matchStart(px, sx, sy, S, false);
		matchStep(job, job.n);
		return matchResult(job);
	}
	// cruor_icons._white / _dilate
	const whiteAt = (p, lo) => p && Math.min(p[0], p[1], p[2]) >= lo && Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]) <= 45;
	const allowedCache = new Map();
	function allowed(i, S) {
		const k = i + ":" + S;
		if (allowedCache.has(k)) { return allowedCache.get(k); }
		const a = art(i, S), w = new Uint8Array(S * S), out = new Uint8Array(S * S);
		for (let j = 0; j < S * S; j++) { w[j] = whiteAt([a[3 * j], a[3 * j + 1], a[3 * j + 2]], 150) ? 1 : 0; }
		for (let y = 0; y < S; y++) { for (let x = 0; x < S; x++) { if (!w[y * S + x]) { continue; } for (let dy = -2; dy <= 2; dy++) { for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < S && Y < S) { out[Y * S + X] = 1; } } } } }
		allowedCache.set(k, out);
		return out;
	}
	const index = new Map(ART.icons.map((ic, i) => [ic.id, i]));
	// the picture of an ability (or of its base / greater partner)
	function iconOf(id) {
		if (index.has(id)) { return index.get(id); }
		const f = CR.family ? CR.family(id) : id;
		for (let i = 0; i < ART.icons.length; i++) { if (ART.icons[i].canon === f || ART.icons[i].id === f) { return i; } }
		return -1;
	}
	const shiftCache = new Map();
	// countdown pixels of the slot at (sx, sy), S px, holding `id`; null when the picture is unknown (never called cooling then)
	function countdown(px, sx, sy, S, id) {
		const i = iconOf(id);
		if (i < 0) { return null; }
		const key = `${sx},${sy},${S},${id}`;
		let sh = shiftCache.get(key);
		if (!sh) {
			const { T, m } = templates(S), buf = new Float32Array(m.ox.length * 3);
			let top = -2, best = [0, 0];
			for (let dy = -SHIFT; dy <= SHIFT; dy++) {
				for (let dx = -SHIFT; dx <= SHIFT; dx++) {
					let okp = true;
					for (let k = 0; k < m.ox.length; k++) { const p = px(sx + dx + m.ox[k], sy + dy + m.oy[k]); if (!p) { okp = false; break; } buf[3 * k] = p[0]; buf[3 * k + 1] = p[1]; buf[3 * k + 2] = p[2]; }
					if (!okp) { continue; }
					unit(buf);
					let s = 0;
					for (let k = 0; k < buf.length; k++) { s += T[i][k] * buf[k]; }
					if (s > top) { top = s; best = [dx, dy]; }
				}
			}
			sh = best;
			if (top >= 0.80) { shiftCache.set(key, sh); }
		}
		const al = allowed(i, S), [y0f, y1f, x0f, x1f] = COUNTDOWN_BOX;
		let n = 0;
		for (let y = Math.floor(S * y0f); y < Math.floor(S * y1f); y++) {
			for (let x = Math.floor(S * x0f); x < Math.floor(S * x1f); x++) {
				if (al[y * S + x]) { continue; }
				if (whiteAt(px(sx + sh[0] + x, sy + sh[1] + y), 200)) { n++; }
			}
		}
		return n;
	}
	// the picture's own brightness over the reader's looked-at box (reader.js BX0..BY1), the reference of predict's lit check
	const lumCache = new Map();
	function artLum(id, S, box) {
		const i = iconOf(id);
		if (i < 0) { return null; }
		const k = i + ":" + S;
		if (lumCache.has(k)) { return lumCache.get(k); }
		const a = art(i, S), x0 = Math.round(box[0] * S), x1 = Math.round(box[1] * S), y0 = Math.round(box[2] * S), y1 = Math.round(box[3] * S);
		let s = 0, n = 0;
		for (let y = y0; y < y1; y++) { for (let x = x0; x < x1; x++) { const p = (y * S + x) * 3; s += a[p] + a[p + 1] + a[p + 2]; n++; } }
		const v = n ? s / (3 * n) : null;
		lumCache.set(k, v);
		return v;
	}
	// = CRUOR's tick clock slot_luma patch, as its predictor measures a slot (_icon_luma: x 3..31, y 1..23 of the 34 px icon, every 2nd
	// pixel, luma 0.299 r + 0.587 g + 0.114 b), scaled to an S px icon. get(x, y) -> [r, g, b] of the icon's own pixel (0, 0 = its corner).
	function patchLuma(get, S) {
		const k = S / 34;
		let sum = 0, n = 0;
		for (let y = 1; y < 23; y += 2) {
			for (let x = 3; x < 31; x += 2) {
				const p = get(Math.round(x * k), Math.round(y * k));
				if (!p) { return null; }
				sum += p[0] * 0.299 + p[1] * 0.587 + p[2] * 0.114; n++;
			}
		}
		return n ? sum / n : null;
	}
	const patchCache = new Map();
	function artPatch(id, S) {
		const i = iconOf(id);
		if (i < 0) { return null; }
		const k = i + ":" + S;
		if (!patchCache.has(k)) { const a = art(i, S); patchCache.set(k, patchLuma((x, y) => { const p = (y * S + x) * 3; return [a[p], a[p + 1], a[p + 2]]; }, S)); }
		return patchCache.get(k);
	}
	CR.icons = { warm: (S) => { templates(S); }, matchSlot, matchStart, matchStep, matchResult, countdown, artLum, artPatch, patchLuma, iconOf, COUNTDOWN_MIN_PX, has: () => ART.icons.length > 0 };
})();
