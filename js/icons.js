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
	// 0.4.20: the slot against EVERY picture, also the ones Glacies learned itself (Runic Charge, Smoke Tendrils), which matchSlot
	// leaves out so that its own answers stay CRUOR's (G3a). Only barsets.js asks this, for a slot of a bar that shows another set:
	// there the player's hand tag for such an ability does not apply. The same rule: score >= 0.82 and a lead of 0.15 over every
	// other ability's picture.
	function matchAny(px, sx, sy, S) {
		const job = matchStart(px, sx, sy, S, false);
		job.n = ART.icons.length;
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
	// ---- 0.4.18 (S1, OPUS 12-09): the whole SECONDS shown by a slot's countdown -------------------------------------------------------
	// The game writes the seconds left as white digits (every channel >= 200, spread <= 45), 9 px tall at the 33 / 34 px icon sizes, with a
	// soft grey edge and a black outline 2 px out; plain seconds, up to three digits ("100" seen on the recorded frames, no minutes).
	// Read: the slot's place (countdown()'s shift, same cache, same >= 0.80 rule; no shift when the id has no picture), the white pixels of
	// a box a little wider than COUNTDOWN_BOX (the "1" of "100" starts 1 px left of it), split into glyphs at empty columns. Every glyph
	// must be 8-10 px tall, at most 6 wide, inside the box, ringed in black (>= 80 % of the pixels 2 px out are dark), and nearest to ONE
	// digit's pictures by a clear margin; the glyphs must share their top row and sit close together. Any doubt -> null (a wrong number is
	// worse than none). Pictures: digit_templates.json (dev/cdsec), cut from his recorded fights, at 33 and 34 px only (other sizes: null).
	// DIGITS-BEGIN (generated by dev/cdsec/gen_digits.py from dev/cdsec/digit_templates.json; do not edit by hand)
	const DIGITS = {"33":[[1,"008628208208208"],[1,"000e18208208208"],[1,"008e08208208208"],[3,"00c58208c0820be"],[3,"00c48208c0820be"],[3,"00858208c0820be"],[3,"00c58208c1820be"],[2,"00c58208610843e"],[2,"00c58208210843e"],[5,"01cc2083c0821bc"],[5,"000c2083c0821bc"],[5,"01cc2082c0821bc"],[5,"000c2081c0821bc"],[4,"0021862924be082"],[4,"00218e2924be082"],[6,"00442083c8a289c"],[6,"00042083c8a289c"],[6,"00c42083c8a289c"],[6,"00842083c8a289c"],[3,"01898211c1821bc"],[3,"01890211c1021bc"],[3,"01898211c1820bc"],[3,"01898211c1021bc"],[3,"01898211c1020bc"],[3,"00890211c1021bc"],[3,"01090211c1021bc"],[3,"01890211c1020bc"],[3,"00898211c1021bc"],[7,"03e184104208610"],[7,"026184104208610"],[7,"038184104208610"],[7,"03c184104208610"],[7,"020184104208610"],[4,"00410c5149be184"],[4,"00010c5149be184"],[8,"008da2d1cd228bc"],[8,"008da2d1c5228bc"],[8,"008d22d1cd228bc"],[8,"000da2d1cd228bc"],[6,"00661083eca249e"],[6,"006610c3eca249e"],[6,"006610c3ecb249e"],[5,"01e410c1e0820bc"],[0,"0085b28a28a249e"],[0,"008d228a28a299c"],[0,"0085228a28a2c9c"],[0,"0085228a28a289c"],[2,"008902184210c3e"],[2,"008982184218c3e"],[2,"018902184210c3e"],[5,"03c82083c104138"],[9,"0085a28b268209c"],[9,"008d228a678213c"],[9,"000d228a678213c"],[9,"008d228a678211c"],[7,"03c104308210430"],[0,"00c5b28a28a249e"],[0,"0045928a28b249e"],[0,"004592ca28b249e"],[0,"000592ca28b249e"],[0,"0045928a2cb249e"],[0,"0005928a28b249e"],[0,"00c5928a28b249e"],[8,"00c49249c5a289e"],[8,"00c49249c4a289e"]],"34":[[1,"008628208208208"],[1,"008e08208208208"],[1,"008e28208208208"],[1,"000628208208208"],[1,"000e18208208208"],[1,"018e08208208208"],[1,"000e18208208608"],[1,"000e08208208208"],[1,"000e18208608208"],[2,"00c58208610843e"],[2,"00c58208210843e"],[2,"00c48208610863f"],[2,"00458208610843e"],[2,"00c48208610843e"],[2,"00048208210843e"],[2,"00c48208630843e"],[2,"00448208210843e"],[2,"00c48208610863e"],[2,"00c58208610863e"],[2,"00058208210843e"],[2,"00458208210843e"],[2,"00c48208210843e"],[2,"00c58208630843e"],[4,"0021862924be082"],[4,"00218e2924be082"],[4,"0001862924be082"],[4,"0021862824be082"],[5,"03c82083c104138"],[5,"03c82082c104138"],[5,"03c82083c186138"],[5,"03c82082c186138"],[5,"03c82080c104138"],[5,"01c82082c186138"],[5,"01c82083c104138"],[5,"02c82083c104138"],[3,"00c58208c0820be"],[3,"00858208c0820be"],[3,"00c48208c0820be"],[3,"00458208c0820be"],[3,"00c18208c0820be"],[3,"00418208c0820be"],[3,"00c58208c0830be"],[3,"00818208c0820be"],[3,"01898211c1820bc"],[3,"01890611c1021bc"],[3,"01898211c1821bc"],[3,"00898211c1820bc"],[3,"01890211c1021bc"],[3,"01898211c1021bc"],[3,"00898211c1821bc"],[3,"00890611c1021bc"],[3,"00898211c1021bc"],[3,"00818211c1820bc"],[3,"00898211c1020bc"],[8,"00c49249c4a289e"],[8,"00c49249c4a2c9e"],[8,"00c4b249c5a289e"],[8,"00c49249c5a289e"],[8,"00c49248c4b2c9e"],[8,"00c4b249c4a289e"],[8,"0084b249c4a289e"],[8,"00449249c4a289e"],[8,"00849249c4a289e"],[8,"00c49248c4a2c9e"],[5,"01cc2083c0821bc"],[5,"01cc2080c0821bc"],[5,"01cc2083c1821bc"],[5,"01cc2082c0821bc"],[5,"00cc2082c0821bc"],[5,"014c2083c0821bc"],[5,"00cc2081c0821bc"],[5,"018c2082c0821bc"],[5,"01cc2082c1821bc"],[5,"01cc2081c0821bc"],[5,"00cc2080c0821bc"],[6,"00661083eca249e"],[6,"006610c3eca249e"],[6,"006610c3ecb249e"],[6,"00461083eca249e"],[6,"002610c3eca249e"],[6,"006210c3eca249e"],[6,"002610c3ecb249e"],[7,"03c104308210430"],[7,"03c104308210410"],[7,"03c104108210410"],[7,"038104108210410"],[7,"038104308210410"],[7,"03c104308218410"],[9,"0085a28b268209c"],[9,"0085b289268209c"],[9,"00c4b289268209c"],[9,"0085b28b268209c"],[9,"00c4b2c9268209c"],[9,"00c4a28b268209c"],[9,"00c5a289268209c"],[9,"00c5b289268209c"],[9,"00c5b28b268209c"],[0,"00c5b28a28a249e"],[0,"0085228a28a2c9c"],[0,"0085b28a28a249e"],[0,"00c5a28a28a249c"],[0,"0085a28a28a2c9c"],[0,"01c5228a28a2c9c"],[0,"0085a28a28a249c"],[0,"008d228a28a299c"],[0,"0085228a28a289c"],[0,"0005228a28a299c"],[0,"018d228a28a299c"],[0,"0085228a28a299c"],[0,"008d228a28a291c"],[0,"000d228a28a299c"],[0,"0189268a28a291c"],[5,"01e410c1e0820bc"],[5,"01e41041e0820bc"],[5,"01e410c0608209c"],[5,"01e410c060820bc"],[5,"00a410c160820bc"],[5,"016410c1e0820bc"],[9,"008d228a678213c"],[9,"018d228a6682138"],[9,"008d228a678211c"],[9,"008d228a6782138"],[2,"008902184210c3e"],[2,"01c982184210c3e"],[2,"01c982084210c3e"],[2,"01c982084218c3e"],[2,"01c906184210c3e"],[2,"008902084210c3e"],[2,"01890410c210c3e"],[2,"018906184210c3e"],[2,"008906104210c3e"],[2,"01890410421083c"],[2,"018b0410421083c"],[2,"01890410421083e"],[2,"01c906104210c3e"],[2,"018b0410421083e"],[2,"018b04104210c3c"],[4,"00430c52493c104"],[4,"00430c52493e104"],[4,"00618e5969be186"],[4,"00418e5949be186"],[4,"00010c5969be186"],[4,"00418e5969be186"],[4,"00018e5969be186"],[4,"00418e5969be184"],[4,"00018e1949be186"],[4,"00010e5949be186"],[4,"00410c5969be186"],[4,"00410e5969be186"],[4,"00410e5949be186"],[4,"00410c1969be186"],[9,"0085a28b278209c"],[9,"0005a28b268209c"],[9,"0085a289268209c"],[9,"0005b289268209c"],[9,"00c5a28b268209c"],[8,"008d22d1cd228bc"],[8,"008d22d1c9228bc"],[1,"030c10410410410"],[1,"010c10410410410"],[0,"00c5928a28a249e"],[0,"00c492cb2cb249e"],[0,"00c5928a28b249e"],[0,"00c4b28a28b249e"],[0,"00c492ca28b249e"],[0,"0085928a28a249e"],[2,"008d82084218c3e"],[2,"008d82184218c3e"],[2,"008d82184210c3e"],[3,"01c18211c1820bc"],[3,"01c18211c1821bc"],[3,"01c18611c1821bc"],[4,"00410c5149be184"],[4,"00410c1949be184"],[4,"00410c5949be186"],[4,"00410c5049be184"],[4,"00010e1169be184"],[4,"00410e1169be184"],[4,"00410e1949be184"],[5,"01cc20c060821bc"],[5,"03cc20c0e0821bc"],[5,"01ec20c060821bc"],[7,"03e184104208610"],[7,"03e186104208610"],[7,"03c184104208610"],[3,"03810411810613c"],[3,"018b0411810413c"],[6,"00442083c8a289c"],[6,"00c42083c8a289c"],[6,"00042083c8a289c"],[6,"00c4208368a289c"],[6,"00c4208368a2c9c"],[0,"0005928a28a249e"],[0,"0005b28a28a249e"],[7,"03e082184108218"],[4,"00010c1169be182"],[4,"00010c1169be186"],[4,"00018e1949be184"],[4,"00010e1949be184"],[4,"00010e11493e186"],[4,"00010e1149be184"],[3,"01c08208c0820be"],[3,"01c08208c0830be"],[8,"01cda2d1cd228bc"],[8,"01cda251cda289c"],[2,"00090410421083c"],[2,"00090410c21083c"],[0,"018d248a28a693c"],[0,"018d248a29a693c"],[0,"0189249a69a693c"],[1,"004724104104104"],[1,"00472c104104104"]]};
	// DIGITS-END
	const SEC_Y0 = 0.12, SEC_Y1 = 0.70, SEC_X0 = 0.03, SEC_X1 = 0.97, SEC_MAXD = 3, SEC_MARGIN = 3, SEC_RING = 0.3, DW = 6, DH = 10;
	// SEC_NEAR: how far beside the number other white still counts as touching it, and the widest gap inside one number (this font leaves
	// 8 px after a "1": in crop_t6s5.png the second 1 of "11" starts 8 px after the first ends)
	const SEC_NEAR = 10;
	const digitCache = new Map();
	function digitsFor(S) {
		if (digitCache.has(S)) { return digitCache.get(S); }
		const rows = DIGITS[String(S)];
		let out = null;
		if (rows && rows.length) {
			out = rows.map(([d, hex]) => {
				const v = new Uint8Array(DW * DH);
				for (let k = 0; k < DW * DH; k++) { v[k] = (parseInt(hex[k >> 2], 16) >> (3 - (k & 3))) & 1; }
				return { d, v };
			});
		}
		digitCache.set(S, out);
		return out;
	}
	// the place of the slot's picture (+-SHIFT), exactly as countdown() finds it, sharing its cache
	function slotShift(px, sx, sy, S, id) {
		const i = id == null ? -1 : iconOf(id);
		if (i < 0) { return [0, 0]; }
		const key = `${sx},${sy},${S},${id}`;
		const c = shiftCache.get(key);
		if (c) { return c; }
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
		if (top >= 0.80) { shiftCache.set(key, best); }
		return best;
	}
	// whole seconds on the slot's countdown, or null (no number, or not sure)
	function seconds(px, sx, sy, S, id, dbg) {                                       // dbg (tests only): { why } on a null
		const no = (why) => { if (dbg) { dbg.why = why; } return null; };
		const tpl = digitsFor(S);
		if (!tpl) { return null; }
		const sh = slotShift(px, sx, sy, S, id);
		const bx0 = Math.floor(S * SEC_X0), bx1 = Math.ceil(S * SEC_X1), by0 = Math.floor(S * SEC_Y0), by1 = Math.ceil(S * SEC_Y1), M = 2;
		const W = bx1 - bx0 + 2 * M, H = by1 - by0 + 2 * M, X = sx + sh[0] + bx0 - M, Y = sy + sh[1] + by0 - M;
		const wh = new Uint8Array(W * H), lt = new Uint8Array(W * H), dk = new Uint8Array(W * H);
		let any = false;
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const p = px(X + x, Y + y);
				if (!p) { if (x >= M && y >= M && x < W - M && y < H - M) { return null; } continue; }
				const lo = Math.min(p[0], p[1], p[2]), hi = Math.max(p[0], p[1], p[2]);
				if (lo >= 200 && hi - lo <= 45) { if (x >= M && y >= M && x < W - M && y < H - M) { wh[y * W + x] = 1; any = true; } }
				else if (lo >= 140 && hi - lo <= 60) { lt[y * W + x] = 1; }
				else if (hi < 80) { dk[y * W + x] = 1; }
			}
		}
		if (!any) { return no("blank"); }
		// blobs = 8-connected white pixels; a digit is a blob 8-10 px tall and at most 6 wide. Other white (the icon's own art, specks) is
		// left alone, unless it touches the number (then a digit may be hidden or joined to it: null).
		const own = new Int16Array(W * H).fill(-1), blobs = [], stack = [];
		for (let y = M; y < H - M; y++) {
			for (let x = M; x < W - M; x++) {
				const k0 = y * W + x;
				if (!wh[k0] || own[k0] >= 0) { continue; }
				const g = { id: blobs.length, x0: x, x1: x, t: y, b: y, n: 0 };
				own[k0] = g.id; stack.push(k0);
				while (stack.length) {
					const k = stack.pop(), cx = k % W, cy = (k - cx) / W;
					if (wh[k]) {                                                // the box and size count the white core only
						g.n++;
						if (cx < g.x0) { g.x0 = cx; } if (cx > g.x1) { g.x1 = cx; } if (cy < g.t) { g.t = cy; } if (cy > g.b) { g.b = cy; }
					}
					for (let dy = -1; dy <= 1; dy++) {
						for (let dx = -1; dx <= 1; dx++) {
							const xx = cx + dx, yy = cy + dy, kk = yy * W + xx;
							// joined through light pixels too: a digit whose white is broken by the art behind it stays ONE blob (it then
							// fails the shape match and reads null, instead of its pieces being taken for "not a digit" and left out)
							if (xx < M || yy < M || xx >= W - M || yy >= H - M || !(wh[kk] || lt[kk]) || own[kk] >= 0) { continue; }
							own[kk] = g.id; stack.push(kk);
						}
					}
				}
				blobs.push(g);
			}
		}
		// a digit: 8-10 tall, at most 6 wide, and at least 8 white pixels (a "1" has ~11; sparse art strung together by light pixels, like
		// Wild Magic's lit fingers, has 4-5)
		const isDigit = (g) => { const h = g.b - g.t + 1; return h >= 8 && h <= DH && g.x1 - g.x0 + 1 <= DW && g.n >= 8; };
		if (dbg) { dbg.rows = []; for (let y = 0; y < H; y++) { let r = ""; for (let x = 0; x < W; x++) { const k = y * W + x; r += wh[k] ? (own[k] >= 0 ? String.fromCharCode(65 + own[k]) : "?") : (lt[k] ? (own[k] >= 0 ? "+" : ",") : (dk[k] ? "." : " ")); } dbg.rows.push(r); } dbg.shift = sh; }
		if (dbg) { dbg.blobs = blobs.map((g) => `${g.x0 - M},${g.t - M} ${g.x1 - g.x0 + 1}x${g.b - g.t + 1} n${g.n}${isDigit(g) ? " D" : ""}`); }
		const cand = blobs.filter(isDigit).sort((a, b) => a.x0 - b.x0);
		if (!cand.length) { return no("nodigit"); }
		// one number: the digits share their top row (+-1) and sit close together; a second number in the box = not sure
		for (let j = 1; j < cand.length; j++) { if (Math.abs(cand[j].t - cand[0].t) > 1 || cand[j].x0 - cand[j - 1].x1 > SEC_NEAR) { return no("apart"); } }
		const nx0 = cand[0].x0, nx1 = cand[cand.length - 1].x1, nt = Math.min(...cand.map((g) => g.t)), nb = Math.max(...cand.map((g) => g.b));
		// A minute or more is written m:ss ("1:31" = 91 s, crop_t0s1.png): the colon is two dots (<= 2 x 2 px) between the first and second
		// digit, one in the upper half of the number's rows, one in the lower half. Found here so the touch rule below leaves them be.
		const colon = new Set();
		if (cand.length >= 2) {
			const mid = (nt + nb) / 2, dots = blobs.filter((g) => !isDigit(g) && g.x1 - g.x0 <= 1 && g.b - g.t <= 1 && g.x0 > cand[0].x1 && g.x1 < cand[1].x0 && g.t >= nt && g.b <= nb);
			const up = dots.filter((g) => g.b < mid), dn = dots.filter((g) => g.t > mid);
			if (up.length === 1 && dn.length === 1 && Math.abs(up[0].x0 - dn[0].x0) <= 1) { colon.add(up[0].id); colon.add(dn[0].id); }
		}
		// Other white beside the number, in the LOWER half of the number's rows (a glint or art poking into its upper half is let be, as on the
		// Greater Concentrated Blast orbs, crop_b122s4.png; a hidden or joined digit always reaches the lower half): 3 or more such
		// pixels of one blob = a digit may be hidden there or joined to that white (a "11" whose second 1 touches white art read "1" before
		// this rule: crop_t6s5.png) -> null.
		const near = new Map();
		for (let y = Math.ceil((nt + nb) / 2); y <= nb; y++) {
			for (let x = Math.max(M, nx0 - SEC_NEAR); x <= Math.min(W - M - 1, nx1 + SEC_NEAR); x++) {
				const k = y * W + x, o = own[k];
				if (o >= 0 && wh[k] && !isDigit(blobs[o]) && !colon.has(o)) { near.set(o, (near.get(o) || 0) + 1); }
			}
		}
		if (dbg) { dbg.near = [...near].map(([o, c]) => o + ":" + c).join(",") + " box " + [nx0 - M, nx1 - M, nt - M, nb - M].join(","); }
		for (const [o, c] of near) { if (c >= 3) { const g = blobs[o]; return no(`touched ${g.x1 - g.x0 + 1}x${g.b - g.t + 1} n${g.n} (${c} px in the number's rows)`); } }
		const digits = [];
		for (const g of cand) {
			const w = g.x1 - g.x0 + 1, h = g.b - g.t + 1;
			if (g.x0 <= M || g.x1 >= W - M - 1 || g.t <= M || g.b >= H - M - 1) { return no("edge"); }   // cut by the box edge
			// the black outline: the ring 2 px out from this digit's own white (not next to it: that is its soft grey edge)
			let ring = 0, dark = 0;
			for (let y = g.t - 2; y <= g.b + 2; y++) {
				for (let x = g.x0 - 2; x <= g.x1 + 2; x++) {
					const k = y * W + x;
					if (own[k] === g.id && wh[k]) { continue; }
					let d1 = false, d2 = false;
					for (let dy = -2; dy <= 2 && !d1; dy++) {
						for (let dx = -2; dx <= 2; dx++) {
							const ad = Math.abs(dx) + Math.abs(dy);
							if (ad === 0 || ad > 2) { continue; }
							const xx = x + dx, yy = y + dy;
							if (xx < 0 || yy < 0 || xx >= W || yy >= H || own[yy * W + xx] !== g.id || !wh[yy * W + xx]) { continue; }
							if (ad === 1) { d1 = true; break; }
							d2 = true;
						}
					}
					if (d1 || !d2) { continue; }
					ring++;
					if (dk[k]) { dark++; }
				}
			}
			if (!ring || dark / ring < SEC_RING) { return no("ring " + (ring ? (dark / ring).toFixed(2) : 0)); }
			// nearest digit picture: the digit left / bottom aligned in a 6 x 10 box
			const v = new Uint8Array(DW * DH), off = DH - h;
			for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { if (own[(g.t + y) * W + g.x0 + x] === g.id && wh[(g.t + y) * W + g.x0 + x]) { v[(y + off) * DW + x] = 1; } } }
			const bestOf = new Array(10).fill(99);
			for (const tp of tpl) {
				let d = 0;
				for (let k = 0; k < DW * DH && d < 12; k++) { if (tp.v[k] !== v[k]) { d++; } }
				if (d < bestOf[tp.d]) { bestOf[tp.d] = d; }
			}
			let d1 = 99, d2 = 99, lab = -1;
			for (let d = 0; d < 10; d++) { if (bestOf[d] < d1) { d2 = d1; d1 = bestOf[d]; lab = d; } else if (bestOf[d] < d2) { d2 = bestOf[d]; } }
			if (d1 > SEC_MAXD || d2 - d1 < SEC_MARGIN) { return no("shape " + lab + " d" + d1 + "/" + d2); }
			digits.push(lab);
		}
		if (!digits.length || digits.length > 3 || (digits.length > 1 && digits[0] === 0)) { return no("count " + digits.join("")); }
		// m:ss needs its colon and seconds under 60; plain seconds (1-2 digits) must have none (3 digits with no colon do not happen)
		if (digits.length === 3) {
			if (colon.size !== 2 || digits[1] > 5) { return no("m:ss " + digits.join("") + (colon.size ? "" : " no colon")); }
			return digits[0] * 60 + digits[1] * 10 + digits[2];
		}
		if (colon.size) { return no("colon " + digits.join("")); }
		return digits.reduce((s, d) => s * 10 + d, 0);
	}
	// ---- 0.4.19 (OPUS 12-09, for the loop's Sonic Wave saving): plain or Greater Sonic Wave on a slot. The two pictures differ (plain = waves
	// from a source on the left, Greater = a centred burst). The slot is matched as matchSlot does (synchronous: the predictor's stepped job
	// keeps its own work arrays), then the two pictures' own scores are compared. On his frames the winner leads by 0.15-0.20 on every look
	// (plain: live034 12-05..08 slot 6; Greater: his 12-09 recording 20261209-0528-53 slot 7). SONIC_GAP = 0.08 leaves ~0.07 each side.
	// -> { kind: "greater" | "plain" | null (not sure, or the slot not named a Sonic Wave this look), named (it was), gap (greater minus plain), score }
	const SONIC_GAP = 0.08;
	function sonicKind(px, sx, sy, S) {
		const iP = index.get("sonic_wave"), iG = index.get("greater_sonic_wave");
		if (iP == null || iG == null) { return { kind: null, gap: null, score: null }; }
		const job = matchStart(px, sx, sy, S, false);
		matchStep(job, job.n);
		const r = matchResult(job), b = job.w.best, gap = b[iG] - b[iP];
		const fam = r.id === "sonic_wave" || r.id === "greater_sonic_wave";
		const kind = !fam ? null : (gap >= SONIC_GAP ? "greater" : (gap <= -SONIC_GAP ? "plain" : null));
		return { kind, named: fam, gap: Math.round(gap * 1000) / 1000, score: Math.round(r.score * 1000) / 1000 };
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
	// 0.4.20: can a picture ever NAME this ability on a slot (matchSlot)? Not one whose picture was only learned to read its countdown
	const canName = (id) => { const i = iconOf(id); return i >= 0 && i < NAME_N(); };
	CR.icons = { warm: (S) => { templates(S); }, matchSlot, matchAny, matchStart, matchStep, matchResult, countdown, seconds, sonicKind, artLum, artPatch, patchLuma, iconOf, canName, COUNTDOWN_MIN_PX, has: () => ART.icons.length > 0 };
})();
// ---- 0.4.20 (OPUS 12-09): CR.icons.barNumber(px, bar): the action-bar SET number the game prints
// at the bar's right end ("3", "15"), so the app knows which set is up the moment it changes (OMEN FABLE's ask; his report 12-09: swapping
// to set 15 confused the loop).
//   bar = { x, y, size, pitch } as the app stores a marked bar (icon size S px, slots `pitch` apart, 14 slots).
//   The number: TAN digits (max channel >= 100, red >= blue + 20, blue <= 150; the box's grey outline has red ~ blue) in a rounded box
//   right of the 14th slot. Everything is measured in units of the bar's own icon size S, and each digit is compared after being scaled
//   from its own box to a 6 x 10 grid, so another interface scale can still be read (his rule 12-09: "another player in another pc ... can
//   get the same benefits"); where it does not fit, the answer is null.
//   -> 1-15, or null: not sure (covered, mid-redraw, a digit never seen: 0 4 7 9 have no picture yet, so sets 4 7 9 10 14 read null).
(function () {
	const CR = (window.CR = window.CR || {});
	CR.icons = CR.icons || {};
	// BARNUM-BEGIN (generated by dev/rec_scan/barnum_wip/gen_barnum.py from barnum_templates.json; do not edit by hand)
	const BN = [[6,"000110011110110000110000111110110011100001100001110011011110","live034 A"],[5,"011110111100110000110000111110000010000011000011000010111110","live034 A"],[3,"001000111110000010000010000110011110000010000011000011111110","live034 A"],[6,"000110011110010000100000111110110011100001100001110011011110","live034 A"],[3,"001000111110000010000010000110011110000010000011000010111110","live034 A"],[6,"000110011110010000110000111110110011100001100001110011011110","live034 A"],[6,"000110011110110000110000111110110011100001100001110011011110","live034 B"],[5,"011110111100110000110000111110000010000011000011000010111110","live034 B"],[3,"001000111110000010000010000110011110000010000011000010111110","live034 B"],[6,"000110011110010000110000111110110011100001100001110011011110","live034 B"],[6,"000110011110110000110000111110110011100001100001110011011110","live034 W"],[5,"011110111100110000110000111110000010000011000011000010111110","live034 W"],[3,"001000111110000010000010000110011110000010000011000010111110","live034 W"],[3,"001000111110000010000010000110011110000010000011000011111110","live034 W"],[6,"000110011100010000010000011110010011000011000000110011011110","clip B"],[1,"000111111111000111000111000111000111000111000111000111000111","clip B"],[6,"001110111110100000100000111110100001000001000001100001111110","clip B"],[5,"111110111100100000100000111110000010000001000001000010111110","clip B"],[1,"000011111111000011000011000011000011000011000011000011000011","clip B"],[5,"111110111110100000100000111110000010000001000001000010111110","clip B"],[6,"001110111100100000100000111110100001000001000001100001111110","clip B"],[5,"111110111100100000100000111110000011000001000001001110111110","clip B"],[1,"001111111111000011000011000011000011000011000011000011000011","clip B"],[5,"111110111100100000100000111110000011000001000001000010111110","clip B"],[5,"111110111100100000100000111110000010000001000001001110111110","clip B"],[6,"001110111110100000000000111110100001000001000001100001111110","clip B"],[5,"111110111110100000100000111110000011000001000001000010111110","clip B"],[5,"011110011100010000010000011110000011000001000001000010111110","clip B"],[6,"001110111100100000000000111110100001000001000001100011111110","clip B"],[5,"011110011110010000010000011110000010000001000001000010111110","clip B"],[6,"001110111100100000000000111110100001000001000001100001111110","clip B"],[6,"001110111110100000100000011110100011000001000001100011111110","clip B"],[5,"011110011100010000010000011110000010000001000001000110111110","clip B"],[6,"001110111100100000100000111110100011000001000001100001111110","clip B"],[2,"011100110110000010000010000010000100001100011000110000111111","12-07 fight"],[1,"001111111111110011000011000011000011000011000011000011000011","12-07 fight"],[8,"001100111110110011110010011110011110110011100011100011111110","12-07 fight"],[5,"111110110000100000100000111110000011000011000001000000111110","18:52 ranged"],[1,"001111111111000011000011000011000011000011000011000011000011","18:52 ranged"],[6,"001110111110100000100000111110100011000001000001100011111110","18:52 ranged"],[5,"111110110000100000100000111110000001000011000011000001111110","18:52 ranged"],[1,"111111111111000011000011000011000011000011000011000011000011","18:52 ranged"],[5,"111110110000100000100000111110000001000011000011000011111110","18:52 ranged"],[5,"111110110000100000100000111110000001000001000011000011111110","18:52 ranged"],[5,"111110110000100000100000111110000001000001000001000001111110","18:52 ranged"],[5,"111110110000100000100000111110000001000011000001000001111110","18:52 ranged"],[5,"111110110000100000100000111110000011000011000011000001111110","18:52 ranged"],[5,"111110110000100000100000111110000001000001000011000001111110","18:52 ranged"],[5,"111110110000100000100000111110000011000011000001000001111110","18:52 ranged"],[6,"001110111110100000000000111110100011000001000001100011111110","18:52 ranged"],[6,"111100100000000000111110100001100001000001000001100001111110","19:59 ranged"],[5,"111110110000100000100000111110000010000001000001000010111110","19:59 ranged"],[1,"001111111111000011000011000011000011000011000011000011000011","19:59 ranged"],[6,"111100100000100000111110100001100001000001000001100001111110","19:59 ranged"],[5,"111110111110100000100000111110000010000001000001000010111110","19:59 ranged"],[6,"001110111100100000100000111110100001000001000001100001111110","19:59 ranged"],[5,"111110111100100000100000111110000010000001000001000010111110","19:59 ranged"],[1,"000011111111000011000011000011000011000011000011000011000011","19:59 ranged"],[6,"001110111110100000100000111110100001000001000001100001111110","19:59 ranged"],[6,"001110111110100000000000111110100001000001000001100001111110","19:59 ranged"],[6,"111110100000100000111110100011100011000001000001100011111110","21:09 magic"],[3,"111110000000000000001110111110111110000000000001000011111110","21:09 magic"],[6,"111110100000100000111110100011100011000001000001100001111110","21:09 magic"],[5,"111110111110100000100000111110000010000001000001000010111110","21:09 magic"],[3,"111110000000000000000110011110011110000001000001000011011110","21:09 magic"],[6,"001110111110100000100000111110100001000001000001100001111110","21:09 magic"],[3,"010000111110000000000000001110111110000001000001000011111110","21:09 magic"],[6,"001110111110100000000000111110100001000001000001100001111110","21:09 magic"],[5,"111110111100100000100000111110000010000001000001000010111110","21:09 magic"],[6,"111100100000000000111110100001100001000001000001100001111110","21:09 magic"],[6,"111110100000000000111110100001100001000001000001100001111110","21:09 magic"],[3,"111110000000000000000110011110011110000000000001000011011110","21:09 magic"],[6,"111100100000100000111110100001100001000001000001100001111110","21:09 magic"],[3,"001000111110000000000000000110011110000001000001000011011110","21:09 magic"],[3,"001000011110000000000000000110011110000001000001000011111110","21:09 magic"],[6,"111110100000100000111110100001100001000001000001100001111110","21:09 magic"],[3,"111110000000000000001110111110111110000001000001000011111110","21:09 magic"],[3,"010000111110000000000000001110111110000000000001000011111110","21:09 magic"],[6,"001110111100100000100000111110100001000001000001100001111110","21:09 magic"],[6,"110000100000100000111110100001100001000001000001100001111110","21:09 magic"],[6,"001110111100100000000000111110100001000001000001100001111110","21:09 magic"],[6,"001110111100100000000000111110100011000001000001100011111110","21:09 magic"],[6,"111100100000000000111110100011100011000001000001100011111110","21:09 magic"],[6,"110000100000000000111110100011100011000001000001100011111110","21:09 magic"],[5,"111110101100100000100000111110000010000001000001000010111110","21:09 magic"],[3,"011100111110000000000000001110111110000001000001000011111110","21:09 magic"],[3,"010000111110000010000010001110111110000000000001000011111110","21:09 magic"],[3,"011110000000000000000110011110011110000001000001000011111110","21:09 magic"],[6,"000010111110100000100000111110100001000001000001100001111110","21:09 magic"],[5,"011110011100010000010000011110000010000001000001000010111110","21:09 magic"],[3,"011100111110000010000010001110111110000000000001000011111110","21:09 magic"],[6,"000110011110110000110000111110110011100001100001110011011110","bar-15 shot"],[5,"011110111100110000110000111110000011000011000011000010111110","bar-15 shot"],[1,"001111111111000011000011000011000011000011000011000011000011","bar-15 shot"],[5,"011111010000010000011110011111011111000001000001000011111111","bar-15 shot"]];
	// BARNUM-END
	const GW = 6, GH = 10, BN_MAXD = 7, BN_MARGIN = 5;
	// (tests only: CR.BN_EXCLUDE = a source name drops the pictures cut from that recording, for the leave-one-recording-out check)
	const tpl = BN.filter((t) => !CR.BN_EXCLUDE || t[2] !== CR.BN_EXCLUDE).map(([d, bits]) => ({ d, v: Uint8Array.from(bits, (c) => (c === "1" ? 1 : 0)) }));
	const tan = (p) => { if (!p) { return false; } const hi = Math.max(p[0], p[1], p[2]); return hi >= 100 && p[2] <= 150 && p[0] - p[2] >= 20; };
	const dim = (p) => { if (!p) { return false; } const hi = Math.max(p[0], p[1], p[2]); return hi >= 70 && p[2] <= 150 && p[0] - p[2] >= 14; };   // joins pieces only
	function barNumber(px, bar, dbg) {
		const no = (why) => { if (dbg) { dbg.why = why; } return null; };
		if (!bar || !(bar.size > 10) || !(bar.pitch > bar.size)) { return no("bar"); }
		const S = bar.size, X0 = Math.round(bar.x + 14 * bar.pitch - 0.05 * S), X1 = Math.round(bar.x + 14 * bar.pitch + 0.75 * S);
		const Y0 = Math.round(bar.y - 0.15 * S), Y1 = Math.round(bar.y + 0.70 * S), W = X1 - X0, H = Y1 - Y0;
		const m = new Uint8Array(W * H), lt = new Uint8Array(W * H);
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const p = px(X0 + x, Y0 + y);
				if (p === null && x > 0 && y > 0 && x < W - 1 && y < H - 1) { return no("uncaptured"); }
				if (tan(p)) { m[y * W + x] = 1; } else if (dim(p)) { lt[y * W + x] = 1; }
			}
		}
		// 8-connected blobs of tan pixels, joined through dimmer warm pixels too: in a compressed picture a thin stroke of a "3" or "6" dips
		// under the tan rule and the digit fell into two pieces (21:09 recording); size, count and shape still come from the tan pixels only
		const own = new Int16Array(W * H).fill(-1), blobs = [], st = [];
		for (let k0 = 0; k0 < W * H; k0++) {
			if (!m[k0] || own[k0] >= 0) { continue; }
			const g = { id: blobs.length, x0: W, x1: -1, t: H, b: -1, n: 0, pix: [] };
			own[k0] = g.id; st.push(k0);
			while (st.length) {
				const k = st.pop(), cx = k % W, cy = (k - cx) / W;
				if (m[k]) {
					g.n++; g.pix.push(k);
					if (cx < g.x0) { g.x0 = cx; } if (cx > g.x1) { g.x1 = cx; } if (cy < g.t) { g.t = cy; } if (cy > g.b) { g.b = cy; }
				}
				for (let dy = -1; dy <= 1; dy++) { for (let dx = -1; dx <= 1; dx++) { const xx = cx + dx, yy = cy + dy, kk = yy * W + xx; if (xx >= 0 && yy >= 0 && xx < W && yy < H && (m[kk] || lt[kk]) && own[kk] < 0) { own[kk] = g.id; st.push(kk); } } }
			}
			blobs.push(g);
		}
		const hMin = 0.24 * S, hMax = 0.36 * S, wMax = 0.30 * S;
		// a digit sits INSIDE the number box (x 0.03-0.65 S of this window: the box is ~0.06-0.58 S); what is right of it is the bar's edge or
		// scenery seen past the bar (21:09 recording)
		const isDigit = (g) => { const h = g.b - g.t + 1, w = g.x1 - g.x0 + 1; return h >= hMin && h <= hMax && w <= wMax && g.n >= 6 && g.x0 >= 0.03 * S && g.x1 <= 0.65 * S; };
		const cand = blobs.filter(isDigit).sort((a, b) => a.x0 - b.x0);
		if (dbg) { dbg.blobs = blobs.map((g) => `${g.x0},${g.t} ${g.x1 - g.x0 + 1}x${g.b - g.t + 1} n${g.n}${isDigit(g) ? " D" : ""}`); }
		if (!cand.length) { return no("nodigit"); }
		// one number: the same top row (+-1), close together (a 2-digit set is "1" + a digit), at most 2 digits
		if (cand.length > 2) { return no("toomany"); }
		if (cand.length === 2 && (Math.abs(cand[1].t - cand[0].t) > 1 || cand[1].x0 - cand[0].x1 > 0.2 * S)) { return no("apart"); }
		const nt = Math.min(...cand.map((g) => g.t)), nb = Math.max(...cand.map((g) => g.b)), nx0 = cand[0].x0, nx1 = cand[cand.length - 1].x1;
		// other tan white beside the number in its rows (a digit hidden / joined): null
		for (const g of blobs) {
			if (cand.includes(g) || g.n < 4) { continue; }
			// the number's own box: its outline is sometimes warm enough to pass as tan (a ring that ENCLOSES the digits), and the box's /
			// bar's straight edges (thin lines): neither can be a hidden digit
			if (g.x0 <= nx0 && g.x1 >= nx1 && g.t <= nt && g.b >= nb) { continue; }
			if ((g.x1 - g.x0 <= 2 && g.b - g.t + 1 >= 0.4 * S) || (g.b - g.t <= 2 && g.x1 - g.x0 + 1 >= 0.4 * S)) { continue; }
			{ const w = g.x1 - g.x0 + 1, h = g.b - g.t + 1; if (w >= 0.45 * S && g.n < 0.3 * w * h) { continue; } }   // a piece of the box outline: wide and mostly empty
			if (g.x1 >= nx0 - 3 && g.x0 <= nx1 + 3 && g.b >= nt + 2 && g.t <= nb - 2) { return no("touched"); }
		}
		const digits = [];
		for (const g of cand) {
			const h = g.b - g.t + 1, w = g.x1 - g.x0 + 1, v = new Uint8Array(GW * GH);
			for (let y = 0; y < GH; y++) {
				for (let x = 0; x < GW; x++) {
					const sy = g.t + Math.min(h - 1, Math.floor((y + 0.5) * h / GH)), sx = g.x0 + Math.min(w - 1, Math.floor((x + 0.5) * w / GW));
					v[y * GW + x] = own[sy * W + sx] === g.id && m[sy * W + sx] ? 1 : 0;
				}
			}
			const best = new Array(10).fill(99);
			for (const t of tpl) { let d = 0; for (let k = 0; k < v.length; k++) { if (t.v[k] !== v[k]) { d++; } } if (d < best[t.d]) { best[t.d] = d; } }
			let d1 = 99, d2 = 99, lab = -1;
			for (let d = 0; d < 10; d++) { if (best[d] < d1) { d2 = d1; d1 = best[d]; lab = d; } else if (best[d] < d2) { d2 = best[d]; } }
			if (dbg) { (dbg.shape = dbg.shape || []).push(`${lab} d${d1}/${d2}`); (dbg.vecs = dbg.vecs || []).push(Array.from(v).join("")); }
			if (dbg && dbg.collect) { digits.push(-1); continue; }                   // (tests: collect the shapes, do not judge)
			if (d1 > BN_MAXD || d2 - d1 < BN_MARGIN) { return no("shape " + lab + " d" + d1 + "/" + d2); }
			digits.push(lab);
		}
		const n = digits.length === 1 ? digits[0] : digits[0] * 10 + digits[1];
		if (n < 1 || n > 15 || (digits.length === 2 && digits[0] !== 1)) { return no("range " + digits.join("")); }
		return n;
	}
	CR.icons.barNumber = barNumber;
})();
