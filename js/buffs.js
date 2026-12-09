"use strict";
// buffs.js - CRUOR's buff reader (buffs.py), ported rule for rule (0.3.1): is a buff's icon on the buff bar?
//   score = 1 - mean |picture - screen| / 96 over the 24 x 14 upper part of the icon (buffs.py:37-39 _score);
//   search = a coarse pass on 2x-downsampled copies, then a +-2 px refine at full size (buffs.py:42-59 best_match);
//   on the bar when the score >= 0.88 (SEEN, buffs.py:27).
// Pictures: buffart.js (CRUOR's own: Balance by Force, Death's Swiftness, Limitless, Split Soul; debuffs: Deathspore arrows' cooldown,
// the adrenaline potion's and Limitless' cooldowns).
// The place: CRUOR reads fixed boxes of his own client (buffs.py:17-18, buffs under the job gauges, debuffs under the minimap). A friend's
// buff bar can be anywhere, so the window's left and right sides are searched (one picture over 24 rows a read) until one is found; then
// a band round that spot is read once a second (CRUOR reads them once a second too). Nothing found = unknown, never "off".
(function () {
	const CR = (window.CR = window.CR || {});
	const SEEN = 0.88, BAND_UP = 24, BAND_DOWN = 48, BAND_W = 560, SEARCH_ROWS = 24, SIDE_W = 640;
	const b64 = (s) => (typeof atob === "function" ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(s, "base64")));
	// 0.4.14: an optional mask (1 = the icon's own art) for see-through icons; the band is 560 wide for the large (40 px) icons
	const PICS = (CR.BUFFART || []).map((p) => ({ name: p.name, side: p.side, w: p.w, h: p.h, rgb: Int16Array.from(b64(p.rgb)), mask: p.mask ? Uint8Array.from(b64(p.mask)) : null }));
	const down2 = (a, w, h) => {                               // a 2x-downsampled copy (the mean of each 2 x 2 block)
		const w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2 * 3);
		for (let y = 0; y < h2; y++) { for (let x = 0; x < w2; x++) { for (let c = 0; c < 3; c++) { const i = (2 * y * w + 2 * x) * 3 + c; o[(y * w2 + x) * 3 + c] = (a[i] + a[i + 3] + a[i + w * 3] + a[i + w * 3 + 3]) / 4; } } }
		return { a: o, w: w2, h: h2 };
	};
	PICS.forEach((p) => {
		p.d = down2(p.rgb, p.w, p.h);
		if (p.mask) {                                              // the mask at half size: a 2 x 2 block counts when most of it is art
			const w2 = p.w >> 1, h2 = p.h >> 1, m2 = new Uint8Array(w2 * h2);
			for (let y = 0; y < h2; y++) { for (let x = 0; x < w2; x++) { const i = 2 * y * p.w + 2 * x; m2[y * w2 + x] = p.mask[i] + p.mask[i + 1] + p.mask[i + p.w] + p.mask[i + p.w + 1] >= 3 ? 1 : 0; } }
			p.d.m = m2; p.d.mn = Math.max(1, m2.reduce((s, v) => s + v, 0)); p.mn = Math.max(1, p.mask.reduce((s, v) => s + v, 0));
		}
	});
	// = buffs.best_match on a region given as rgb (Int16Array / Uint8Array, w x h x 3): [score, x, y]
	function bestMatch(reg, rw, rh, p) {
		if (rh < p.h || rw < p.w) { return [0, 0, 0]; }
		const r2 = down2(reg, rw, rh), t2 = p.d, n2 = (t2.m ? t2.mn : t2.w * t2.h) * 3;
		let bm = Infinity, xc = 0, yc = 0;
		for (let y = 0; y + t2.h <= r2.h; y++) {
			for (let x = 0; x + t2.w <= r2.w; x++) {
				let s = 0;
				for (let ty = 0; ty < t2.h && s < bm * n2; ty++) { for (let tx = 0; tx < t2.w; tx++) { if (t2.m && !t2.m[ty * t2.w + tx]) { continue; } for (let c = 0; c < 3; c++) { s += Math.abs(r2.a[((y + ty) * r2.w + x + tx) * 3 + c] - t2.a[(ty * t2.w + tx) * 3 + c]); } } }
				if (s / n2 < bm) { bm = s / n2; xc = x; yc = y; }
			}
		}
		let best = -1, at = [0, 0];
		const n = (p.mask ? p.mn : p.w * p.h) * 3;
		for (let y = Math.max(0, yc * 2 - 2); y <= Math.min(rh - p.h, yc * 2 + 2); y++) {
			for (let x = Math.max(0, xc * 2 - 2); x <= Math.min(rw - p.w, xc * 2 + 2); x++) {
				let s = 0;
				for (let ty = 0; ty < p.h; ty++) { for (let tx = 0; tx < p.w; tx++) { if (p.mask && !p.mask[ty * p.w + tx]) { continue; } for (let c = 0; c < 3; c++) { s += Math.abs(reg[((y + ty) * rw + x + tx) * 3 + c] - p.rgb[(ty * p.w + tx) * 3 + c]); } } }
				const sc = 1 - s / n / 96;
				if (sc > best) { best = sc; at = [x, y]; }
			}
		}
		return [best, at[0], at[1]];
	}
	// a region of the game window as rgb. cap(x, y, w, h) -> an ImageData-like { data (RGBA), width, height } (CR.A.capture), or null
	function region(cap, x0, y0, w, h) {
		const img = cap(x0, y0, w, h), a = new Int16Array(w * h * 3);
		if (!img) { return null; }
		for (let i = 0, j = 0; i < w * h; i++, j += 4) { a[3 * i] = img.data[j]; a[3 * i + 1] = img.data[j + 1]; a[3 * i + 2] = img.data[j + 2]; }
		return a;
	}
	CR.buffCore = { bestMatch, region, SEEN, pics: () => PICS.map((p) => p.name), pic: (name) => PICS.find((p) => p.name === name) || null, picAt: (k) => PICS[k] || null };   // picAt: 0.4.19, two pictures may share a name

	const SIZE = (p) => (p.w >= 30 ? "large" : "small");
	// which sizes each name has a picture at, per side (a name with no picture at the live size cannot be seen: "not known", null)
	const SIZES = { buffs: {}, debuffs: {} };
	PICS.forEach((p) => { (SIZES[p.side][p.name] = SIZES[p.side][p.name] || new Set()).add(SIZE(p)); });
	// LOCK_HOLD: the lock holds only while a picture of the locked size was seen in the last LOCK_HOLD s (a client switched to the other
	// icon size, or a false first sighting, frees it); the other size must have been unseen for LOCK_OTHER s
	const LOCK_HOLD = 30, LOCK_OTHER = 60;
	// the live reader. read(cap, w, h, now) -> { balance_by_force: true / false, ... } for the side whose bar has been found, or null
	CR.Buffs = class {
		constructor() { this.reset(); }
		reset() { this.band = { buffs: null, debuffs: null }; this.scanY = 0; this.pi = 0; this.t = -1e9; this.state = null; this.pic = []; this.seen = { buffs: { small: -1e9, large: -1e9 }, debuffs: { small: -1e9, large: -1e9 } }; }
		// 0.4.19: the icon size this side's pictures have been seen at ("small" = CRUOR's 24 px wide, "large" = the 34 px wide), or null
		sawSize(p, now) { this.seen[p.side][SIZE(p)] = now; }
		sizeOf(side, now) {
			const s = this.seen[side];
			if (s.large > s.small && s.small < now - LOCK_OTHER && s.large >= now - LOCK_HOLD) { return "large"; }
			if (s.small > s.large && s.large < now - LOCK_OTHER && s.small >= now - LOCK_HOLD) { return "small"; }
			return null;                                                       // not locked: every picture is read
		}
		read(cap, w, h, now) {
			if (!PICS.length || !(w > 30) || !(h > 20)) { return this.state; }
			if (now - this.t < 1.0) { return this.state; }
			this.t = now;
			// look for the bars, a little each read (the page has one thread): one picture over SEARCH_ROWS rows of the left side of the
			// window (buffs) or of its right side (debuffs: CRUOR's sit under the minimap), then the next picture, then the next rows
			if (!this.band.buffs || !this.band.debuffs) {
				const p = PICS[this.pi % PICS.length];
				if (!this.band[p.side]) {
					const y0 = this.scanY, rh = Math.min(h - y0, SEARCH_ROWS + p.h), sw = Math.min(w, SIDE_W), x0 = p.side === "buffs" ? 0 : w - sw;
					if (rh >= p.h) {
						const reg = region(cap, x0, y0, sw, rh);
						const [sc, x, y] = reg ? bestMatch(reg, sw, rh, p) : [0, 0, 0];
						if (sc >= SEEN) { this.band[p.side] = { x: Math.max(0, x0 + x - BAND_W / 2), y: Math.max(0, y0 + y - BAND_UP), w: BAND_W, h: BAND_UP + BAND_DOWN }; this.sawSize(p, now); }
					}
				}
				this.pi = (this.pi + 1) % PICS.length;
				if (!this.pi) { this.scanY = this.scanY + SEARCH_ROWS >= h ? 0 : this.scanY + SEARCH_ROWS; }
			}
			const out = {};
			let any = false;
			this.half = this.half ? 0 : 1;
			for (const side of ["buffs", "debuffs"]) {
				const b = this.band[side];
				if (!b) { continue; }
				const bw = Math.min(b.w, w - b.x), bh = Math.min(b.h, h - b.y), reg = region(cap, b.x, b.y, bw, bh);
				if (!reg) { continue; }
				// 0.4.14: with the five large magic pictures a full read took ~60 ms; the pictures are read in two halves on alternate
				// reads (a buff is seen within 2 s instead of 1 s), the other half keeps its last answer
				// 0.4.19 (OPUS 12-09): a buff may have two pictures (CRUOR's small one and one at the large icon size, same name); each
				// picture keeps its own answer (this.pic). The name is on when any of its pictures is seen; unknown when none is seen and
				// one has not been read yet (it might be the one that is there); off only when every picture says no
				// A client shows ONE buff-icon size. While a picture of one size has been seen on this side in the last LOCK_HOLD s (finding the
				// bar needs one) and none of the other size for LOCK_OTHER s, the other size's pictures are not read: they count as false when
				// the name also has a picture at the live size (so a small-icon client gets exactly CRUOR's small-picture answers, as 0.4.18),
				// and as null ("not known": the app cannot see that buff on this client) when it has none. Fewer pictures read than 0.4.18.
				this.pic = this.pic || [];
				const sz = this.sizeOf(side, now);
				PICS.forEach((p, k) => {
					if (p.side !== side) { return; }
					any = true;
					if (sz && SIZE(p) !== sz) { this.pic[k] = SIZES[side][p.name].has(sz) ? false : null; }   // no picture at the live size: not known
					else if ((k & 1) === this.half) { this.pic[k] = bestMatch(reg, bw, bh, p)[0] >= SEEN; if (this.pic[k]) { this.sawSize(p, now); } }
					const v = this.pic[k] == null ? null : this.pic[k], had = Object.prototype.hasOwnProperty.call(out, p.name), cur = had ? out[p.name] : undefined;
					if (!had) { out[p.name] = v; }
					else if (cur === true || v === true) { out[p.name] = true; }
					else if (cur === null || v === null) { out[p.name] = null; }
					else { out[p.name] = false; }
				});
			}
			this.state = any ? out : null;
			return this.state;
		}
	};
})();
