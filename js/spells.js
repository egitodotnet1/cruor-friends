"use strict";
// spells.js - 0.3.4: Incite Fear / Exsanguinate (spec CRUOR-KB\predict_spell_swaps_2026-12-07.md, rules S1-S6) and the Glacial Embrace
// stack reader.
//   CR.spellRules(state) -> { tsunamiNeed, mark, rule, tsunamiFirst }: pure, so the gates can feed it made-up states (G9).
//     state: { glacial (0-5 or null), tithe (0-12 or null), active ("incite" | "exsanguinate" | null = unknown), tsunamiCd (s left or
//     null = unknown), tsunamiFiredAgo (s since it was seen pressed, or null), adr (%), glacialAge (s since the stacks last rose) }
//   CR.Stacks: the Glacial Embrace count, CRUOR's stacks.py ported (its art strip + digit patches), searched inside the buff bar's band
//   that buffs.js found. Blood Tithe: CRUOR never read it and no picture of it exists yet, so it stays null (unknown).
(function () {
	const CR = (window.CR = window.CR || {});
	const BUILD_S = 12, EXPIRE_GUARD_S = 15, OLD_CD_S = 20, JUST_FIRED_S = 3.0;
	// S1: Tsunami's need (and cost) = max(40, 100 - 12 x Glacial) (= CRUOR's predictor :801; unknown stacks count as 0, as CRUOR)
	const tsunamiNeed = (g) => Math.max(40, 100 - 12 * (typeof g === "number" ? Math.max(0, Math.min(5, g)) : 0));
	CR.spellRules = function (st) {
		const g = typeof st.glacial === "number" ? st.glacial : null, act = st.active || null, cd = typeof st.tsunamiCd === "number" ? st.tsunamiCd : null;
		const need = tsunamiNeed(g), out = { tsunamiNeed: need, mark: null, rule: "S1", tsunamiFirst: false };
		if (!act) { return out; }                                       // the active spell is unknown: never a swap mark
		// S4, 12-08 revision: inside a Sunshine window stay on Incite Fear (its 5-stack Frost Surge, boosted by Sunshine); the swap comes when it ends
		if (act === "incite" && st.tsunamiFiredAgo != null && st.tsunamiFiredAgo <= JUST_FIRED_S && !st.sunshineOn) { return Object.assign(out, { mark: "exsanguinate", rule: "S4" }); }
		if (act === "incite" && st.sunshineOn) { return Object.assign(out, { rule: "S3" }); }
		if (act === "incite" && cd != null && cd > OLD_CD_S) { return Object.assign(out, { mark: "exsanguinate", rule: "S6" }); }
		if (act !== "incite" && (g || 0) > 0 && cd === 0 && st.adr >= need && st.glacialAge != null && st.glacialAge > EXPIRE_GUARD_S) {
			return Object.assign(out, { rule: "S5", tsunamiFirst: true });
		}
		if (act !== "incite" && cd != null && cd <= BUILD_S && (g == null || g < 5)) { return Object.assign(out, { mark: "incite_fear", rule: "S2" }); }
		if (act === "incite") { return Object.assign(out, { rule: "S3" }); }
		return out;
	};

	// ---- CRUOR's stacks.py: the art strip of the icon (13 x 24 px at x 17, y 4 of the icon), mean |diff| <= 45 and 8 better than the
	// runner-up; then the digit patch (12 x 9 at x 4, y 19), contrast-normalised grey, against learned patches, <= 0.22 ---------------------
	const ART_X = 17, ART_Y = 4, ART_W = 13, ART_H = 24, ART_MAX_SAD = 45.0, ART_MARGIN = 8.0, DIG_X = 4, DIG_Y = 19, DIG_W = 12, DIG_H = 9, DIG_MAX = 0.22;
	const b64 = (s) => (typeof atob === "function" ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(s, "base64")));
	const D = CR.STACKART || null;
	const ART = D ? Int16Array.from(b64(D.glacial_art)) : null;
	const DIGITS = D ? D.digits.map((d) => ({ n: d.n, p: Float64Array.from(d.p) })) : [];
	// rgb = Int16Array of a w x h region; -> [left, top] of the best icon box, or null (stacks.locate: every box of the band, +-3 px)
	function sadAt(rgb, w, x, y, cap) {                             // mean |diff| of the art strip at icon corner (x, y); stops past cap
		const n = ART_W * ART_H * 3, lim = cap * n;
		let s = 0;
		for (let ty = 0; ty < ART_H; ty++) {
			for (let tx = 0; tx < ART_W; tx++) { for (let c = 0; c < 3; c++) { s += Math.abs(rgb[((y + ART_Y + ty) * w + x + ART_X + tx) * 3 + c] - ART[(ty * ART_W + tx) * 3 + c]); } }
			if (s > lim) { return Infinity; }
		}
		return s / n;
	}
	// rgb = Int16Array of a w x h region; -> [left, top] of the icon box, or null. stacks.locate searches +-3 px round each of his fixed
	// boxes; a friend's buff bar has no fixed boxes, so the band is searched every 2 px, then +-1 px round the best spots
	function locate(rgb, w, h) {
		if (!ART) { return null; }
		const res = [];
		for (let y = 0; y + ART_Y + ART_H <= h; y += 2) { for (let x = 0; x + ART_X + ART_W <= w; x += 2) { const s = sadAt(rgb, w, x, y, 90); if (s < 90) { res.push([s, x, y]); } } }
		res.sort((a, b) => a[0] - b[0]);
		const top = [];
		for (const r of res) { if (top.every((t) => Math.abs(t[1] - r[1]) > 6 || Math.abs(t[2] - r[2]) > 6)) { top.push(r); } if (top.length >= 2) { break; } }
		const fine = top.map((r) => {
			let best = r;
			for (let dy = -1; dy <= 1; dy++) { for (let dx = -1; dx <= 1; dx++) { const x = r[1] + dx, y = r[2] + dy; if (x < 0 || y < 0 || x + ART_X + ART_W > w || y + ART_Y + ART_H > h) { continue; } const s = sadAt(rgb, w, x, y, best[0] + 1); if (s < best[0]) { best = [s, x, y]; } } }
			return best;
		}).sort((a, b) => a[0] - b[0]);
		if (!fine.length || fine[0][0] > ART_MAX_SAD) { return null; }
		if (fine.length > 1 && fine[1][0] - fine[0][0] < ART_MARGIN) { return null; }       // must beat every other icon by a margin
		return [fine[0][1], fine[0][2]];
	}
	function readDigit(rgb, w, x, y) {
		const p = new Float64Array(DIG_W * DIG_H);
		let lo = 1e9, hi = -1e9;
		for (let j = 0; j < DIG_H; j++) { for (let i = 0; i < DIG_W; i++) { const o = ((y + DIG_Y + j) * w + x + DIG_X + i) * 3; const v = (rgb[o] + rgb[o + 1] + rgb[o + 2]) / 3; p[j * DIG_W + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); } }
		for (let k = 0; k < p.length; k++) { p[k] = (p[k] - lo) / Math.max(hi - lo, 1); }
		let best = null;
		for (const d of DIGITS) { let s = 0; for (let k = 0; k < p.length; k++) { s += Math.abs(p[k] - d.p[k]); } s /= p.length; if (!best || s < best[0]) { best = [s, d.n]; } }
		return best && best[0] <= DIG_MAX ? best[1] : null;
	}
	// ---- 0.4.19 (OPUS 12-09, S2): the same icon at the LARGE buff-icon size (40 px boxes, his 12-09 setting), from his own recording
	// (dev/rec_scan/make_stack_big.py). The icon is see-through (the scene shows round the ice spike), so it is found by a MASKED picture:
	// only the spike's own pixels, away from the timer and the stack text. The count is read as CRUOR reads it (a grey patch of the digit
	// between the brackets, contrast-normalised, nearest learned patch), +-1 px. Any doubt -> null.
	const B = D && D.big ? D.big : null;
	const BS = B ? B.S : 0, BART = B ? Int16Array.from(b64(B.art)) : null, BMASK = [];
	if (B) { for (let k = 0; k < B.mask.length; k++) { if (B.mask[k] === "1") { BMASK.push(k); } } }
	const BDIG = B ? B.digits.map((d) => ({ n: d.n, p: Float64Array.from(d.p) })) : [];
	const BIG_MAX = 20, BIG_MARGIN = 10, BIG_DIG_MAX = 0.16, BIG_DIG_MARGIN = 0.04;
	function bigSad(rgb, w, x, y, cap) {                              // mean |diff| over the spike mask at box corner (x, y)
		const lim = cap * BMASK.length * 3;
		let s = 0;
		for (let j = 0; j < BMASK.length; j++) {
			const k = BMASK[j], ty = (k / BS) | 0, tx = k - ty * BS, o = ((y + ty) * w + x + tx) * 3, r = k * 3;
			s += Math.abs(rgb[o] - BART[r]) + Math.abs(rgb[o + 1] - BART[r + 1]) + Math.abs(rgb[o + 2] - BART[r + 2]);
			if (s > lim) { return Infinity; }
		}
		return s / (BMASK.length * 3);
	}
	// rgb = Int16Array of a w x h region -> [left, top] of the large Glacial box, or null (every 2 px, then +-1 round the best; it must beat
	// the best box elsewhere (more than 6 px away) by BIG_MARGIN)
	function locateBig(rgb, w, h, dbg) {
		if (!B || w < BS || h < BS) { return null; }
		const res = [];
		for (let y = 0; y + BS <= h; y += 2) { for (let x = 0; x + BS <= w; x += 2) { const s = bigSad(rgb, w, x, y, 60); if (s < 60) { res.push([s, x, y]); } } }
		res.sort((a, b) => a[0] - b[0]);
		if (!res.length) { if (dbg) { dbg.big = "none"; } return null; }
		let best = res[0];
		for (let dy = -1; dy <= 1; dy++) { for (let dx = -1; dx <= 1; dx++) { const x = res[0][1] + dx, y = res[0][2] + dy; if (x < 0 || y < 0 || x + BS > w || y + BS > h) { continue; } const s = bigSad(rgb, w, x, y, best[0]); if (s < best[0]) { best = [s, x, y]; } } }
		const other = res.find((r) => Math.abs(r[1] - best[1]) > 6 || Math.abs(r[2] - best[2]) > 6);
		if (dbg) { dbg.big = [best[0].toFixed(1), other ? other[0].toFixed(1) : "-"]; }
		if (best[0] > BIG_MAX || (other && other[0] - best[0] < BIG_MARGIN)) { return null; }
		return [best[1], best[2]];
	}
	function readDigitBig(rgb, w, h, x, y, dbg) {
		const { x: DX, y: DY, w: DW, h: DH } = B.dig, p = new Float64Array(DW * DH), best = {};
		for (let oy = -1; oy <= 1; oy++) {
			for (let ox = -1; ox <= 1; ox++) {
				const X = x + DX + ox, Y = y + DY + oy;
				if (X < 0 || Y < 0 || X + DW > w || Y + DH > h) { continue; }
				let lo = 1e9, hi = -1e9;
				for (let j = 0; j < DH; j++) { for (let i = 0; i < DW; i++) { const o = ((Y + j) * w + X + i) * 3, v = (rgb[o] + rgb[o + 1] + rgb[o + 2]) / 3; p[j * DW + i] = v; if (v < lo) { lo = v; } if (v > hi) { hi = v; } } }
				for (let k = 0; k < p.length; k++) { p[k] = (p[k] - lo) / Math.max(hi - lo, 1); }
				for (const d of BDIG) {                                     // each count's best over the 9 places
					let s = 0;
					for (let k = 0; k < p.length; k++) { s += Math.abs(p[k] - d.p[k]); }
					s /= p.length;
					if (!(d.n in best) || s < best[d.n]) { best[d.n] = s; }
				}
			}
		}
		const ranked = Object.entries(best).sort((a, b) => a[1] - b[1]);
		if (dbg) { dbg.dig = ranked.map(([n, s]) => n + ":" + s.toFixed(3)).join(" "); }
		if (!ranked.length || ranked[0][1] > BIG_DIG_MAX || (ranked[1] && ranked[1][1] - ranked[0][1] < BIG_DIG_MARGIN)) { return null; }
		return Number(ranked[0][0]);
	}
	// one look at a buff band (rgb, w x h): the Glacial count, 0 when the icon is not there, null when not sure. The large icons first (his
	// client since 12-09; their search costs ~2 ms), then CRUOR's small-icon search (~22 ms, as in every build before) only when no large
	// icon is there, so a small-icon client gets exactly the answers it got before.
	function readBand(rgb, w, h, dbg) {
		const ab = locateBig(rgb, w, h, dbg);
		if (ab) { return readDigitBig(rgb, w, h, ab[0], ab[1], dbg); }
		const at = locate(rgb, w, h);
		return at ? readDigit(rgb, w, at[0], at[1]) : 0;
	}
	CR.stacksCore = { locate, readDigit, locateBig, readDigitBig, readBand, tsunamiNeed };
	// live: the Glacial count inside the buff band buffs.js found. null = unknown (no band, a digit not learned); 0 = band seen, no icon
	CR.Stacks = class {
		constructor() { this.t = -1e9; this.glacial = null; this.rose = -1e9; }
		read(buffs, cap, now) {
			if (now - this.t < 1.0) { return this.glacial; }
			this.t = now;
			const b = buffs && buffs.band && buffs.band.buffs;
			if (!b || !ART || !CR.buffCore) { this.glacial = null; return null; }
			const reg = CR.buffCore.region(cap, b.x, b.y, b.w, b.h);
			if (!reg) { this.glacial = null; return null; }
			const prev = this.glacial;
			const g = readBand(reg, b.w, b.h);                                 // 0.4.19: small icons (CRUOR's), then large ones
			if (typeof g === "number" && typeof prev === "number" && g > prev) { this.rose = now; }
			this.glacial = g;
			return g;
		}
	};
})();
