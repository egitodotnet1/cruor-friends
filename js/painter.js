"use strict";
// painter.js - Cruor's look, the same drawing as CRUOR's own Alt1 page (alt1_highlight/index.html as of 2026-12-04 22:30), fed here by
// the local brain. One grammar, more mass = sooner:
//   press 3 = a short cream tab on the slot's top edge; press 2 = a long one; the next press = a square frame hugging the slot whose
//   top edge is three tick pieces (one lights per game tick); due = the frame closes, brighter, and stays until pressed.
//   An ember pip on the frame's corner / an ember ring on a slot = swap that first.
// The strip above the bar ("the rail"): the two presses just made (ticked off), the press in a square with its three tick pieces, the
// coming presses, and under each the key the player gave that slot. A press slides the strip one place.
// Alt1 rules kept: solid or clear pixels only (no see-through), whole pixels, nothing inside an icon, one picture per group per frame,
// clear and draw between freeze and refresh. Read-only: this draws on top of the game and sends nothing to it.
(function () {
	const CR = (window.CR = window.CR || {});
	const TICK = CR.TICK;
	const P = (CR.paint = {});
	const GROUP = "cruorf_marks", WGROUP = "cruorf_rail", TGROUP = "cruorf_test";     // own names: CRUOR's page uses cruorhl / cruorwheel
	const MARKS = CR.MARKS, PALETTES = CR.PALETTES;
	const MARK_BOX = 28;
	const mix = (r, g, b, a = 255) => (b + (g << 8) + (r << 16) + (a << 24)) | 0;      // = a1lib.mixColor
	const STYLE_ACCENT = { magic: [96, 150, 255], ranged: [96, 210, 96], melee: [232, 84, 64] };
	const $ = (id) => document.getElementById(id);
	const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
	const look = () => CR.store.data.look;
	// game-window pixels -> overlay pixels. Alt1 placed overlays 1:1 on his PC (devicePixelRatio 1 in every recording); the ratio is
	// read on every draw, and the Look tab can force another scale if a friend's marks land scaled.
	// 0.4.20: Glacies' own host draws its overlay in the game's own pixels and says so (alt1.overlayInGamePixels): no scaling there.
	// Alt1 draws in Windows' scaled units, hence the division by the screen's scale; a scale picked by hand (Look) still wins.
	const K = () => { const o = Number(look().overlayScale) || 0; return o > 0 ? 100 / o : (window.alt1 && window.alt1.overlayInGamePixels === true ? 1 : 1 / (window.devicePixelRatio > 0 ? window.devicePixelRatio : 1)); };
	P.scale = K;

	let state = null, drawTimer = null, lastKey = "", lastDrawAt = 0;

	P.setState = function (s) { state = s; schedule(); };
	// draw now, and again exactly on the next tick boundary of the press that is due
	function schedule() {
		draw();
		if (drawTimer) { clearTimeout(drawTimer); drawTimer = null; }
		if (!state || !state.active || typeof state.tick_epoch !== "number") { return; }
		const t = CR.now();
		let next = state.tick_epoch;
		if (next <= t) { next += Math.ceil((t - next) / TICK + 1e-9) * TICK; }
		drawTimer = setTimeout(schedule, Math.max(0, (next - t) * 1000));
	}
	// the Alt+1 switch's notice for 1.5 s (0.3.0: his "plain gold text on the health bar is not acceptable"): the strip's own tag grammar -
	// a solid ink plate, cream bold words, a 1 px line under it (lit gold = on, dark gold = off) and a gold pip - where the strip's tag goes,
	// above the left end of the top bar. Its own overlay group, so the marks and the strip are not touched. Solid pixels only.
	P.toast = function (text, on) {
		P.lastToast = { text, on };
		if (!CR.A.canOverlay() || typeof alt1.overLayImage !== "function") { return false; }
		const rb = P.railBox();
		if (!rb) { return false; }
		const q = rb.sc * K(), z = Math.max(1, Math.round(q)), pal = PALETTES[palName()];
		const INK = PALETTES.common.key, CREAM = PALETTES.common.cream;
		const mc = document.createElement("canvas").getContext("2d");
		const font = `bold ${Math.max(8, Math.round(10 * q))}px "Segoe UI", Arial, sans-serif`;
		mc.font = font;
		const pip = Math.round(6 * q), padX = Math.round(5 * q), th = Math.round(15 * q);
		const tw = padX + pip + padX + Math.ceil(mc.measureText(text).width) + padX;
		const c = document.createElement("canvas");
		c.width = tw; c.height = th + z;
		const g = c.getContext("2d");
		box(g, 0, 0, tw, th, INK);
		box(g, padX, Math.round((th - pip) / 2), pip, pip, on ? pal.seg_lit : pal.seg_unlit);
		g.font = font; g.textBaseline = "middle"; g.textAlign = "left";
		g.fillStyle = `rgb(${CREAM.join(",")})`;
		g.fillText(text, padX + pip + padX, th / 2 + 0.5);
		box(g, 0, th, tw, z, on ? pal.seg_lit : pal.seg_unlit);
		const x = Math.round(rb.x * K() + 4 * q), y = Math.max(0, Math.round(rb.y * K() + (R_CUR_Y - R_CUR / 2 - 26) * q));
		alt1.overLaySetGroup("cruorf_toast"); alt1.overLayClearGroup("cruorf_toast");
		alt1.overLayImage(x, y, encodeBGRA(g, c.width, c.height), c.width, 1500);
		return true;
	};
	P.clear = function () {
		lastKey = "";
		if (!CR.A.canOverlay()) { return; }
		alt1.overLaySetGroup(GROUP); alt1.overLayClearGroup(GROUP); alt1.overLayRefreshGroup(GROUP);      // the groups are kept frozen: show the clearing now
		clearRail();
	};

	function draw() {
		const s = state;
		const active = !!(s && s.active && s.steps && s.steps.length);
		const left = active ? (s.steps[0].fire - CR.now()) / TICK : 0;
		const ticks = active ? Math.max(0, Math.ceil(left - 1e-6)) : 0;               // his press: whole ticks left, rounded up
		panel(active ? s : null, ticks);
		if (!CR.A.canOverlay()) { return; }
		const L = look();
		const key = active ? JSON.stringify([s.idx, s.n, ticks, !!s.pending, s.alt && s.alt.rect, s.steps.map((x) => [x.name, x.rect, x.gear]), (s.extras || []).map((w) => w.rect), (s.swaps || []).map((w) => [w.name, w.rect]),
			L.marks, L.palette, K()]) : "idle";
		if (key === lastKey && Date.now() - lastDrawAt < 1200) { drawRail(); return; }   // nothing new on the bar (the shapes live 2 s)
		lastKey = key; lastDrawAt = Date.now();
		alt1.overLaySetGroup(GROUP);
		alt1.overLayFreezeGroup(GROUP);
		alt1.overLayClearGroup(GROUP);
		if (active && L.marks !== false) {
			if (typeof alt1.overLayImage === "function") { drawMarks(s, ticks); } else { drawPlain(s, ticks); }
		}
		alt1.overLayRefreshGroup(GROUP);
		drawRail();
	}

	// ---------- the panel (this Alt1 window's card) ----------
	function setSegs(lit, nowT) {
		const ps = $("segs").children;
		for (let i = 0; i < ps.length; i++) { ps[i].className = i < lit ? "on" : ""; }
		$("segs").className = nowT ? "now" : "";
	}
	function swapTag(g) { return g ? `<span class="swap">${esc(g)} ${esc(CR.t ? CR.t("first") : "first")}</span>` : ""; }
	function panel(s, ticks) {
		if (!$("card")) { return; }
		if (!s) {
			$("card").className = "idle";
			$("title").textContent = P.idleTitle || "standing by";
			$("prog").textContent = ""; $("fill").style.width = "0";
			$("nx").textContent = P.idleLine || "no rotation running";
			setSegs(0, false); $("then").innerHTML = "";
			return;
		}
		const nowT = ticks === 0, nx = s.steps[0];
		$("card").className = "";
		$("title").textContent = s.title || s.plan || "rotation";
		$("prog").textContent = s.mode === "predict" ? "" : `${s.idx}/${s.n}`;
		$("fill").style.width = `${Math.round(100 * Math.min(1, s.idx / Math.max(1, s.n)))}%`;
		$("nx").innerHTML = swapTag(nx.gear) + esc(nx.name);
		setSegs(nowT ? 3 : Math.max(0, Math.min(3, 3 - ticks)), nowT);
		$("then").innerHTML = (s.alt ? `<span class="or">&#9670; ${esc(s.alt.name)}</span> ` : "") + s.steps.slice(1, 3).map((x) => swapTag(x.gear) + `<b>${esc(x.name)}</b>`).join(" &rsaquo; ");
	}

	// ---------- the overlay pictures: solid rectangles only (cached per mark) ----------
	const cache = new Map();
	function cached(key, make) {
		if (!cache.has(key)) { if (cache.size > 96) { cache.clear(); } cache.set(key, make()); }
		return cache.get(key);
	}
	function encodeBGRA(g, w, h) {                        // = a1lib.encodeImageString (raw BGRA, base64), with alpha cut to solid / clear
		const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(d.length);
		for (let i = 0; i < d.length; i += 4) {
			if (d[i + 3] < 128) { continue; }               // clear (all four bytes stay 0)
			o[i] = d[i + 2] || 1; o[i + 1] = d[i + 1] || 1; o[i + 2] = d[i] || 1; o[i + 3] = 255;     // solid; never pure black
		}
		let s = "";
		for (let i = 0; i < o.length; i += 0x8000) { s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000)); }
		return btoa(s);
	}
	function colour(name, pal) { return (PALETTES[pal] && PALETTES[pal][name]) || PALETTES.common[name] || [255, 0, 255]; }
	// the v4.1 pieces were drawn for a 28 px box; they are fitted to the icon's real box: a piece on or past the far edges moves by the
	// difference, a piece across the box grows by it, the top / bottom tabs stay centred, the tick pieces split the width.
	function fitMark(name, S) {
		const d = S - MARK_BOX, out = [], tab = /^(then|again)_/.test(name);
		const segs = MARKS[name].filter((r) => r[4] === "seg_lit" || r[4] === "seg_unlit").sort((a, b) => a[0] - b[0]);
		for (const [x, y, w, h, k] of MARKS[name]) {
			if (k === "seg_lit" || k === "seg_unlit") { continue; }
			if (tab) { out.push([x + Math.floor(d / 2), y >= MARK_BOX ? y + d : y, w, h, k]); continue; }
			out.push([x >= MARK_BOX ? x + d : x, y >= MARK_BOX ? y + d : y, x < MARK_BOX && x + w >= MARK_BOX ? w + d : w,
				y < MARK_BOX && y + h >= MARK_BOX ? h + d : h, k]);
		}
		if (segs.length) {
			const s0 = segs[0][0], s1 = segs[segs.length - 1][0] + segs[segs.length - 1][2] + d, pw = Math.floor((s1 - s0) / segs.length);
			segs.forEach((r, i) => out.push([s0 + i * pw, r[1], i < segs.length - 1 ? pw : s1 - s0 - i * pw, r[3], r[4]]));
		}
		return out;
	}
	function picture(name, pal, S) {                      // one mark, fitted to an S px icon box, at its own bounding box
		return cached(`m:${name}:${pal}:${S}`, () => {
			const rects = fitMark(name, S);
			let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
			for (const [x, y, w, h] of rects) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); }
			const c = document.createElement("canvas");
			c.width = x1 - x0; c.height = y1 - y0;
			const g = c.getContext("2d");
			for (const [x, y, w, h, cn] of rects) {
				const col = colour(cn, pal);
				g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
				g.fillRect(x - x0, y - y0, w, h);             // whole pixels only
			}
			return { b64: encodeBGRA(g, c.width, c.height), iw: c.width, dx: x0, dy: y0 };
		});
	}
	function putMark(rect, name, pal) {                   // rect = the ICON box in game-window px
		const k = K(), one = Math.abs(k - 1) < 1e-6;
		// At 1:1 (his PC, measured) the mark's box IS the icon's box. At another display scale the icon's edges fall between overlay
		// pixels, so the box runs from the last whole pixel before the icon to the first whole pixel after it: a mark may sit a
		// little loose there, but no part of it is ever drawn on the icon. (Scaled displays are NOT yet checked in real Alt1.)
		const ox = one ? Math.round(rect[0] - 0.5) : Math.floor(rect[0] * k + 1e-9), oy = one ? Math.round(rect[1] - 0.5) : Math.floor(rect[1] * k + 1e-9);
		const S = one ? rect[2] : Math.ceil(rect[2] * k - 1e-9) + 1;
		const p = picture(name, pal, Math.max(8, S));
		alt1.overLayImage(ox + p.dx, oy + p.dy, p.b64, p.iw, 2000);
	}
	function palName() { const p = look().palette; return CR.own(PALETTES, p) && p !== "common" ? p : "gold_his_press"; }
	function drawMarks(s, ticks) {
		const steps = s.steps || [];
		if (!steps.length) { return; }
		const pal = palName(), nx = steps[0];
		const same = (r) => r && nx.rect && r[0] === nx.rect[0] && r[1] === nx.rect[1];
		if (steps[2] && steps[2].rect) { putMark(steps[2].rect, same(steps[2].rect) ? "again_2" : "then_2", pal); }   // press 3
		if (steps[1] && steps[1].rect) { putMark(steps[1].rect, same(steps[1].rect) ? "again_1" : "then_1", pal); }   // press 2
		if (s.alt && s.alt.rect && !same(s.alt.rect)) { putMark(s.alt.rect, "alt", pal); }                          // predict: the purple choice
		for (const w of (s.swaps || [])) { if (w.rect) { putMark(w.rect, "swap", pal); } }                           // swap this first: an ember ring
		for (const w of (s.extras || [])) { if (w.rect) { putMark(w.rect, "guard", pal); } }                         // predict: a defensive, food, Vital Drain: a blue ring
		if (!nx.rect) { return; }
		// 0.3.8: pressed, not confirmed yet: the gold slot shows the dim ring ("pressed?") until its own number confirms it, up to 1.2 s
		putMark(nx.rect, s.pending ? "busy" : (ticks === 0 ? "closed" : `next_lit${Math.max(0, Math.min(2, 3 - ticks))}`), pal);
		if (nx.gear) { putMark(nx.rect, "pip", pal); }
	}
	function drawPlain(s, ticks) {                        // an Alt1 without overLayImage: the same place as a plain outline
		const st = s.steps && s.steps[0];
		if (!st || !st.rect) { return; }
		const k = K(), [x, y, w, h] = st.rect;
		alt1.overLayRect(ticks === 0 ? mix(255, 224, 110) : mix(236, 186, 44), Math.round(x * k) - 3, Math.round(y * k) - 3, Math.round(w * k) + 6, Math.round(h * k) + 6, 2000, 2);
	}

	// ---------- the rail: one strip above the bar ----------
	// Its own units are his layout's pixels (34 px icons): 236 x 124, the press square centred at (80, 70).
	const R_W = 236, R_H = 124, R_CUR_X = 80, R_CUR_Y = 70, R_CUR = 34, R_NEXT = 24, R_NGAP = 5, R_PAST = 20, W_TURN = 180;
	const imgs = new Map();
	let railSeq = [], railSteps = [], railDone = [], railAnimT = 0, railKey = "", railDrawAt = 0;
	function img(url) {
		if (!url) { return null; }
		let h = imgs.get(url);
		if (!h) {
			h = { img: null, ok: false, fail: false };
			imgs.set(url, h);
			const im = new Image();
			im.onload = () => { h.img = im; h.ok = true; railKey = ""; drawRail(); };
			im.onerror = () => { h.fail = true; railKey = ""; drawRail(); };
			im.src = url;
		}
		return h;
	}
	// the clean icon (the RuneScape Wiki's art, bundled); with none, the picture of the player's own slot
	function iconFor(st) {
		if (!st) { return null; }
		const a = img(st.icon);
		if (a && a.ok) { return a.img; }
		if (!a || a.fail) { const b = img(st.pic); return b && b.ok ? b.img : null; }
		return null;
	}
	// where the strip goes: above the left end of the top-most marked bar (his sketch), or under the lowest bar when there is no room
	P.railBox = function () {
		const L = look(), bars = CR.store.data.bars;
		if (!bars.length) { return null; }
		let top = bars[0], low = bars[0];
		for (const b of bars) { if (b.y < top.y) { top = b; } if (b.y > low.y) { low = b; } }
		const u = top.size / 34, sc = u * (Number(L.railScale) || 100) / 100;
		const x = top.x + 8 * u + (Number(L.railDx) || 0);
		let y = top.y - (R_H + 10) * sc;
		if (y < 0) { y = low.y + low.size + 10 * u; }
		y += Number(L.railDy) || 0;
		return { x: Math.round(x), y: Math.round(y), sc, w: Math.ceil(R_W * sc), h: Math.ceil(R_H * sc) };
	};
	function railAt(p) {                                   // place p (0 = the press, 1.. the coming ones, -1 / -2 the ones just made) -> [cx, cy, size]
		const place = (q) => {
			if (q === 0) { return [R_CUR_X, R_CUR_Y, R_CUR]; }
			if (q > 0) { return [R_CUR_X + R_CUR / 2 + 12 + R_NEXT / 2 + (q - 1) * (R_NEXT + R_NGAP), R_CUR_Y + 2, R_NEXT]; }
			return [R_CUR_X - R_CUR / 2 - 14 - R_PAST / 2 - (-q - 1) * (R_PAST + 4), R_CUR_Y + 4, R_PAST];
		};
		const a = Math.floor(p), t = p - a, A = place(a), B = place(a + 1);
		return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
	}
	function dimmed(rgb, b) { return [Math.round(rgb[0] * b), Math.round(rgb[1] * b), Math.round(rgb[2] * b)]; }
	function box(g, x, y, w, h, rgb) { g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
	function edge(g, x, y, w, h, rgb, t) { box(g, x, y, w, t, rgb); box(g, x, y + h - t, w, t, rgb); box(g, x, y, t, h, rgb); box(g, x + w - t, y, t, h, rgb); }
	function chipAt(g, cx, y, text, fg, px, q) {           // the key under a tile, on a solid chip
		if (!text) { return; }
		g.font = `bold ${Math.max(7, Math.round(px * q))}px "Segoe UI", Arial, sans-serif`;
		const w = Math.ceil(g.measureText(text).width) + Math.round(6 * q), h = Math.round((px + 3) * q);
		box(g, Math.round(cx - w / 2), Math.round(y), w, h, PALETTES.common.key);
		g.fillStyle = `rgb(${fg[0]},${fg[1]},${fg[2]})`;
		g.textAlign = "center"; g.textBaseline = "middle";
		g.fillText(text, Math.round(cx), Math.round(y + h / 2 + 0.5));
	}
	function tickMark(g, x, y, s, rgb) {                   // a check mark (a press already made), blended only over the solid icon
		const Pn = [[x - s * 0.5, y], [x - s * 0.12, y + s * 0.42], [x + s * 0.55, y - s * 0.45]];
		const dist = (qx, qy) => Math.min(...[0, 1].map((i) => {
			const [ax, ay] = Pn[i], [bx, by] = Pn[i + 1], dx = bx - ax, dy = by - ay;
			const t = Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / (dx * dx + dy * dy)));
			return Math.hypot(qx - ax - t * dx, qy - ay - t * dy);
		}));
		const X0 = Math.floor(x - s), Y0 = Math.floor(y - s);
		for (const [w, col] of [[1.6, [14, 11, 9]], [0.75, rgb]]) {
			for (let yy = Y0; yy < Y0 + 2 * s; yy++) {
				for (let xx = X0; xx < X0 + 2 * s; xx++) {
					const cov = Math.max(0, Math.min(1, w + 0.5 - dist(xx + 0.5, yy + 0.5)));
					if (cov > 0.02) { g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${cov.toFixed(3)})`; g.fillRect(xx, yy, 1, 1); }
				}
			}
		}
	}
	// A special attack has no picture of its own, and every Essence of Finality necklace looks the same: the tile says WHICH special.
	// An ember diamond (hollow = the necklace's, solid = the weapon's) over the weapon's short name; over a slot picture the name stands
	// on a solid band. His 12-05 test: "the eof's read as blank spaces or wrong items".
	function specialTile(g, st, x0, y0, size, hasPic, past, b, EMBER, CREAM, INK) {
		const label = String(st.tag || "").trim(), text = !past && !!label && size >= 18;
		if (!hasPic) {                                         // the diamond, row by row in whole pixels
			const r = Math.max(2, Math.round(size * (text ? 0.15 : 0.22))), cx = x0 + Math.round(size / 2), cy = y0 + Math.round(size * (text ? 0.30 : 0.5));
			const col = dimmed(EMBER, Math.max(0.6, b)), tk = r >= 5 ? 2 : 1;
			for (let dy = -r; dy <= r; dy++) {
				const half = r - Math.abs(dy);
				if (st.kind === "eof" && 2 * half + 1 > 2 * tk + 1 && Math.abs(dy) <= r - tk) { box(g, cx - half, cy + dy, tk, 1, col); box(g, cx + half - tk + 1, cy + dy, tk, 1, col); }
				else { box(g, cx - half, cy + dy, 2 * half + 1, 1, col); }
			}
		}
		if (!text) { return; }
		g.textAlign = "center"; g.textBaseline = "middle";
		// the whole name if it fits (one size smaller at most: tiles side by side keep one look), else its first word, its initials,
		// its first letters. "BoLG", "ECB", "Dark" (Dark bow), "GB" (Gloomfire bow) on the small tiles.
		const px0 = Math.max(7, Math.round(size * 0.34)), maxW = size - 2;
		const words = label.split(/\s+/).filter(Boolean), flat = label.replace(/\s+/g, "");
		const tries = [label, words[0] || "", words.length > 1 ? words.map((w) => w[0]).join("").toUpperCase() : "", flat.slice(0, 4), flat.slice(0, 3), flat.slice(0, 2), flat.slice(0, 1)];
		let px = px0, tag = "";
		for (const cand of tries) {
			if (!cand || tag) { continue; }
			for (px = px0; px >= Math.max(7, px0 - 1); px--) {
				g.font = `bold ${px}px "Segoe UI", Arial, sans-serif`;
				if (g.measureText(cand).width <= maxW) { tag = cand; break; }
			}
		}
		if (!tag) { return; }
		const th = Math.max(px + 3, Math.round(size * 0.42)), ty = y0 + size - th;
		if (hasPic) { box(g, x0, ty, size, th, INK); }
		g.fillStyle = `rgb(${dimmed(CREAM, Math.max(0.7, b)).join(",")})`;
		g.fillText(tag, x0 + Math.round(size / 2), ty + Math.round(th / 2) + 0.5);
	}
	function clearRail() { railKey = "idle"; if (CR.A.canOverlay()) { alt1.overLaySetGroup(WGROUP); alt1.overLayClearGroup(WGROUP); alt1.overLayRefreshGroup(WGROUP); } }
	function drawRail() {
		if (!CR.A.canOverlay() || typeof alt1.overLayImage !== "function") { return; }
		const s = state, L = look();
		const active = !!(s && s.active && s.steps && s.steps.length);
		const rb = active && L.rail !== false ? P.railBox() : null;
		if (!rb) { if (railKey !== "idle") { clearRail(); } railSeq = []; railSteps = []; railDone = []; return; }
		const seq = s.steps.slice(0, 5);
		const ids = seq.map((x) => `${x.name}|${(x.rect || []).join(",")}`);
		if (railSeq.length > 1 && ids[0] === railSeq[1] && ids[0] !== railSeq[0]) {            // pressed: the strip slides one place left
			railAnimT = Date.now();
			railDone = [railSteps[0]].concat(railDone).slice(0, 2);
		} else if (railSeq.length && ids[0] !== railSeq[0] && !(railSeq[0] || "").startsWith("Basic")) { railDone = []; }   // a jump (restart, re-sync)
		railSeq = ids; railSteps = seq;
		const f = Math.max(0, 1 - (Date.now() - railAnimT) / W_TURN);
		const e = f * f * (3 - 2 * f);
		const popT = Math.max(0, 1 - Math.max(0, Date.now() - railAnimT - W_TURN) / 160);     // the new press pops, then settles
		const pop = railAnimT && f === 0 ? 1 + 0.10 * Math.sin(Math.PI * popT) * (popT < 1 ? 1 : 0) : 1;
		const left = (seq[0].fire - CR.now()) / TICK;
		const ticks = Math.max(0, Math.ceil(left - 1e-6));
		const off = s.offplan && s.offplan.name && CR.now() - s.offplan.t < 4 ? s.offplan.name : "";
		const q = rb.sc * K();
		const key = JSON.stringify([ids, s.title, s.idx, s.n, Math.round(e * 24), Math.round(pop * 50), ticks, (s.swaps || []).map((w) => w.name),
			railDone.map((d) => d && d.name), imgs.size, s.style, off, rb.x, rb.y, q, L.palette]);
		if (key === railKey && Date.now() - railDrawAt < 1200) { return; }
		railKey = key; railDrawAt = Date.now();
		const z = Math.max(1, Math.round(q));                // line weights grow only at big scales
		const c = document.createElement("canvas");
		c.width = Math.ceil(R_W * q); c.height = Math.ceil(R_H * q);
		const g = c.getContext("2d");
		const X = (x) => x * q, Y = (y) => y * q;
		const pal = PALETTES[palName()];
		const INK = PALETTES.common.key, EMBER = PALETTES.common.ember, CREAM = PALETTES.common.cream;
		const accent = STYLE_ACCENT[String(s.style || "").toLowerCase()] || CREAM;
		// the tag: the rotation's name, then where in it; a 1 px line under it fills as it goes
		if (s.n) {
			g.font = `bold ${Math.max(7, Math.round(8 * q))}px "Segoe UI", Arial, sans-serif`; g.textBaseline = "middle"; g.textAlign = "left";
			const where = `  ${s.idx}/${s.n}` + (s.part_n > 1 ? ` · p${s.part_i}/${s.part_n}` : "");
			let title = String(s.title || s.plan || "rotation");
			const maxW = (R_W - 16) * q - g.measureText(where).width;
			while (title.length > 4 && g.measureText(title).width > maxW) { title = title.slice(0, -2).replace(/…$/, "") + "…"; }
			const label = title + where, tw = Math.ceil(g.measureText(label).width) + Math.round(8 * q), th = Math.round(11 * q);
			const tx = Math.round(X(4)), ty = Math.round(Y(R_CUR_Y - R_CUR / 2 - 26));
			box(g, tx, ty, tw, th, INK);
			g.fillStyle = `rgb(${CREAM.join(",")})`;
			g.fillText(label, tx + 4 * q, ty + th / 2 + 0.5);
			box(g, tx, ty + th, tw, z, pal.seg_unlit);
			box(g, tx, ty + th, Math.round(tw * Math.min(1, Math.max(0, (s.idx - 1) / s.n))), z, pal.seg_lit);
		}
		// the tiles: the two just made, the press, the coming ones
		const swaps = (s.swaps || []).slice(0, 2);
		const items = [];
		if (!swaps.length) { railDone.forEach((st, j) => { if (st) { items.push({ st, i: -(j + 1), p: -(j + 1) + e }); } }); }
		seq.forEach((st, i) => { if (i + e <= 5.2) { items.push({ st, i, p: i + e }); } });
		let front = null;
		for (const it of items) {
			const [cxp, cyp, szp] = railAt(it.p);
			const isFront = it.i === 0 && e < 0.5;
			const size = Math.max(10, Math.round(szp * q * (it.i === 0 ? pop : 1)));
			const x0 = Math.round(X(cxp) - size / 2), y0 = Math.round(Y(cyp) - size / 2);
			const b = it.i < 0 ? 0.45 : Math.max(0.55, 1 - 0.08 * Math.max(0, it.p - 1));      // the history dim; the coming ones a step dimmer each
			const fw = (isFront ? 2 : 1) * z;
			const special = it.st.kind === "wspec" || it.st.kind === "eof";
			if (isFront) {                                    // the press: an outer ring round the square (ember on a special, hot once due), cream corners when due
				box(g, x0 - fw - 3 * z, y0 - fw - 3 * z, size + 2 * fw + 6 * z, size + 2 * fw + 6 * z, INK);
				edge(g, x0 - fw - 2 * z, y0 - fw - 2 * z, size + 2 * fw + 4 * z, size + 2 * fw + 4 * z, special ? EMBER : (ticks === 0 ? pal.hot : dimmed(pal.ring, 0.8)), z);
				if (ticks === 0) {
					const cz = 2 * z;
					box(g, x0 - fw - 2 * z, y0 - fw - 2 * z, cz, cz, CREAM); box(g, x0 + size + fw, y0 - fw - 2 * z, cz, cz, CREAM);
					box(g, x0 - fw - 2 * z, y0 + size + fw, cz, cz, CREAM); box(g, x0 + size + fw, y0 + size + fw, cz, cz, CREAM);
				}
			}
			box(g, x0 - fw - z, y0 - fw - z, size + 2 * fw + 2 * z, size + 2 * fw + 2 * z, INK);
			const im = iconFor(it.st);
			if (im) {
				g.drawImage(im, x0, y0, size, size);
				if (b < 0.999) { g.fillStyle = `rgba(0,0,0,${(1 - b).toFixed(3)})`; g.fillRect(x0, y0, size, size); }
			} else {
				box(g, x0, y0, size, size, [40, 36, 31]);
				if (it.st.kind === "basic" && size >= 18) {      // no picture for "a basic": a plain letter on the solid tile
					g.font = `bold ${Math.round(size * 0.5)}px "Segoe UI", Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
					g.fillStyle = `rgb(${dimmed(CREAM, b).join(",")})`;
					g.fillText("B", x0 + size / 2, y0 + size / 2 + 1);
				}
			}
			if (special) { specialTile(g, it.st, x0, y0, size, !!im, it.i < 0, b, EMBER, CREAM, INK); }
			const col = isFront ? (special ? EMBER : pal.hot) : (it.i < 0 ? [70, 110, 70] : accent);
			edge(g, x0 - fw, y0 - fw, size + 2 * fw, size + 2 * fw, dimmed(col, isFront ? 1 : Math.max(0.6, b)), fw);
			if (it.i < 0) { tickMark(g, x0 + size / 2, y0 + size / 2, size * 0.55, [96, 210, 96]); continue; }
			if (isFront) {
				front = { x0, y0, size, fw };
				// the tick pieces on top of the square: one a game tick, lit as they pass, all hot when it is due; they touch, nothing overlaps them
				const bx0 = x0 - fw - 3 * z, bw = size + 2 * fw + 6 * z, ph = 4 * z, by0 = y0 - fw - 3 * z - ph - z, pw = Math.floor((bw - 2 * z) / 3);
				const lit = ticks === 0 ? 3 : Math.max(0, 3 - Math.min(3, ticks));
				box(g, bx0, by0, bw, ph + z, INK);
				for (let n = 0; n < 3; n++) {
					box(g, bx0 + z + n * pw, by0 + z, n < 2 ? pw : bw - 2 * z - 2 * pw, ph, ticks === 0 ? pal.hot : (n < lit ? pal.seg_lit : pal.seg_unlit));
				}
				chipAt(g, x0 + size / 2, y0 + size + fw + 5 * q, it.st.key || "", pal.hot, 9, q);
			} else if (it.i > 0) {
				chipAt(g, x0 + size / 2, y0 + size + fw + 3 * q, it.st.key || "", CREAM, 7, q);
			}
		}
		if (off) {
			g.font = `bold ${Math.max(7, Math.round(7 * q))}px "Segoe UI", Arial, sans-serif`;
			const txt = `off-plan: ${off}`, w = Math.ceil(g.measureText(txt).width) + Math.round(6 * q);
			chipAt(g, X(4) + w / 2, Y(R_CUR_Y + 40), txt, [255, 140, 140], 7, q);
		}
		if (front && swaps.length) {                          // swap first, then press: the swaps stand left of the square, an ember chevron into it
			const bs = Math.max(10, Math.round(front.size * 0.6)), cy = front.y0 + Math.round(front.size / 2);
			const chx = front.x0 - front.fw - Math.round(9 * q) - 6 * z, chy = cy - 4 * z;
			const chev = [];
			for (let r = 0; r < 9; r++) { const d = 4 - Math.abs(4 - r); chev.push([d, r]); if (d > 0) { chev.push([d - 1, r]); } }
			chev.forEach(([px, py]) => box(g, chx + (px - 1) * z, chy + (py - 1) * z, 3 * z, 3 * z, INK));
			chev.forEach(([px, py]) => box(g, chx + px * z, chy + py * z, z, z, EMBER));
			const lft = chx - 4 * z - (bs + 6 * z);
			swaps.forEach((sw, j) => {
				const by = cy - Math.round(bs / 2) + (swaps.length > 1 ? (j === 0 ? -1 : 1) * Math.round((bs + 7 * z) / 2) : 0);
				box(g, lft, by - 3 * z, bs + 6 * z, bs + 6 * z, INK);
				edge(g, lft + z, by - 2 * z, bs + 4 * z, bs + 4 * z, EMBER, 2 * z);
				const im = iconFor(sw);
				if (im) { g.drawImage(im, lft + 3 * z, by, bs, bs); } else { box(g, lft + 3 * z, by, bs, bs, [40, 36, 31]); }
			});
		}
		alt1.overLaySetGroup(WGROUP);
		alt1.overLayFreezeGroup(WGROUP);
		alt1.overLayClearGroup(WGROUP);
		alt1.overLayImage(Math.round(rb.x * K()), Math.round(rb.y * K()), encodeBGRA(g, c.width, c.height), c.width, 2000);
		alt1.overLayRefreshGroup(WGROUP);
		if (f > 0 || (railAnimT && Date.now() - railAnimT < W_TURN + 170)) { setTimeout(drawRail, 30); }
	}

	// ---------- "Test on screen": thin boxes on the slots (and the strip's place), so the player sees whether the marks will sit right ----------
	P.testBoxes = function (rects, ms, rail) {
		if (!CR.A.canOverlay()) { return false; }
		const k = K();
		alt1.overLaySetGroup(TGROUP);
		alt1.overLayClearGroup(TGROUP);
		for (const r of rects) {
			alt1.overLayRect(mix(80, 190, 255), Math.round(r[0] * k) - 1, Math.round(r[1] * k) - 1, Math.round(r[2] * k) + 2, Math.round(r[3] * k) + 2, ms || 4000, 1);
		}
		if (rail) { alt1.overLayRect(mix(236, 186, 44), Math.round(rail.x * k), Math.round(rail.y * k), Math.round(rail.w * k), Math.round(rail.h * k), ms || 4000, 1); }
		return true;
	};
})();
