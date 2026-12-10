"use strict";
// alt1x.js - every READ of the game goes through this file (painter.js makes the overlay drawing calls). Reading the screen and drawing
// on it: there is no call in this app (or in Alt1) that presses a key or moves the mouse. Calls and byte order checked against Alt1's own source (github.com/skillbert/alt1, src/base/alt1api.ts, wrapper.ts).
(function () {
	const CR = (window.CR = window.CR || {});
	CR.TICK = 0.6;                                          // one game tick, seconds
	CR.GCD = 1.8;                                           // the global cooldown: three ticks
	// seconds, from the PC clock (the tests replace this). The reader starts clean if this ever runs backwards (the clock was set back).
	CR.now = () => Date.now() / 1000;
	const A = (CR.A = {});
	const MAXT = 4000000;                                   // Alt1's wrapper splits transfers above this many bytes

	A.has = () => typeof window.alt1 !== "undefined";
	A.linked = () => A.has() && !!alt1.rsLinked;
	A.canPixel = () => A.linked() && !!alt1.permissionPixel;
	A.canOverlay = () => A.linked() && !!alt1.permissionOverlay;
	A.size = () => (A.linked() ? { w: alt1.rsWidth | 0, h: alt1.rsHeight | 0 } : { w: 0, h: 0 });
	A.interval = () => Math.max(0, (A.has() && Number(alt1.captureInterval)) || 0);       // Alt1's advised pause between captures, ms
	A.identify = () => { if (A.has()) { try { alt1.identifyAppUrl("./appconfig.json"); } catch (e) { /* not fatal */ } } };

	// 0.4.20: Glacies' own host hands the pixels over as bytes (alt1.getRegionBytes -> a Uint8Array, B G R A per pixel), so nothing
	// is turned into base64 text and back on the way. Alt1 itself has no such call: there everything below is as it always was.
	const hasBytes = () => typeof alt1.getRegionBytes === "function";
	const bytesToBin = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 32768) { s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); } return s; };
	// One region of the game window as raw bytes (B, G, R, A per pixel, row after row) in a binary string: the reader's fast path.
	A.regionRaw = function (x, y, w, h) {
		if (!A.canPixel() || w <= 0 || h <= 0) { return null; }
		try {
			if (hasBytes()) {
				const u8 = alt1.getRegionBytes(x | 0, y | 0, w | 0, h | 0);
				return u8 && u8.length >= w * h * 4 ? bytesToBin(u8.length === w * h * 4 ? u8 : u8.subarray(0, w * h * 4)) : null;
			}
			const s = alt1.getRegion(x | 0, y | 0, w | 0, h | 0);
			if (!s) { return null; }
			const bin = atob(s);
			return bin.length >= w * h * 4 ? bin : null;
		} catch (e) { return null; }
	};

	// A region as an ImageData (R, G, B, A). A big one (the whole game window) comes over in strips, as Alt1's own wrapper does it.
	A.capture = function (x, y, w, h) {
		if (!A.canPixel() || w <= 0 || h <= 0) { return null; }
		x |= 0; y |= 0; w |= 0; h |= 0;
		const img = new ImageData(w, h), out = img.data;
		const put = (bin, ox, sw) => {
			for (let r = 0; r < h; r++) {
				let i = r * sw * 4, o = (r * w + ox) * 4;
				for (let c = 0; c < sw; c++, i += 4, o += 4) {
					out[o] = bin.charCodeAt(i + 2); out[o + 1] = bin.charCodeAt(i + 1); out[o + 2] = bin.charCodeAt(i); out[o + 3] = 255;
				}
			}
		};
		try {
			if (hasBytes()) {                                             // the own host: any size in one piece, straight into the picture
				const u8 = alt1.getRegionBytes(x, y, w, h);
				if (!u8 || u8.length < w * h * 4) { return null; }
				for (let i = 0, end = w * h * 4; i < end; i += 4) { out[i] = u8[i + 2]; out[i + 1] = u8[i + 1]; out[i + 2] = u8[i]; out[i + 3] = 255; }
				return img;
			}
			if (w * h * 4 <= MAXT) {
				const bin = A.regionRaw(x, y, w, h);
				if (!bin) { return null; }
				put(bin, 0, w);
				return img;
			}
			// Alt1 keeps ("binds") one captured picture and hands out pieces of it. Its own code disagrees on whether a piece is asked for
			// from that picture's corner or from the game window's (wrapper.ts capture() against imgref.ts read()). So the picture kept
			// always starts at the window's corner, where the two are the same.
			const ref = alt1.bindRegion(0, 0, x + w, y + h);
			if (!(ref > 0)) { return null; }
			const strip = Math.max(1, Math.floor(MAXT / 4 / h));
			for (let x1 = 0; x1 < w; x1 += strip) {
				const sw = Math.min(strip, w - x1);
				const s = alt1.bindGetRegion(ref, x + x1, y, sw, h);
				if (!s) { return null; }
				put(atob(s), x1, sw);
			}
			return img;
		} catch (e) { return null; }
	};
})();
