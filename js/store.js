"use strict";
// store.js - everything the player set up, kept in this page's own storage on their PC (an Alt1 app cannot read or write files):
// their rotations, their bars, their own ability names, and how it should look. Nothing is sent anywhere.
(function () {
	const CR = (window.CR = window.CR || {});
	const KEY = "cruor.friends.v1";
	// railScale 110: his word after his own test (12-05), the strip "should be about 10% bigger". v = the version of these settings.
	const LOOK = { palette: "gold_his_press", rail: true, marks: true, railDx: 0, railDy: 0, railScale: 110, overlayScale: 0, lang: "", loop: true, idleRestart: 20, predict: true, v: 2 };
	// combos and words are looked up by names the player (or a pasted backup) chose: they are plain lists with NO inherited names, so a
	// rotation called "constructor" is just a rotation and cannot be mistaken for one that exists
	const fresh = () => ({ v: 1, combos: Object.create(null), order: [], active: null, bars: [], custom: [], words: Object.create(null), look: Object.assign({}, LOOK), samples: 0 });

	// Stored or pasted data is never trusted as it comes: a damaged save, or a backup someone else sent, is rebuilt field by field.
	// Anything of the wrong kind is dropped; a slot picture must be a PNG held in the text itself (never an address to fetch).
	const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
	const KINDS = ["ab", "wspec", "eof", "basic", "gear", "note"];
	const str = (x, max) => (typeof x === "string" ? x.slice(0, max) : "");
	function cleanStep(t) {
		const o = { kind: t.kind, name: str(t.name, 120), raw: str(t.raw, 200) };
		if (t.kind === "ab") { o.ab = str(t.ab, 80); }
		if (t.kind === "basic") { o.count = Math.max(1, Math.min(99, t.count | 0 || 1)); }
		if (t.unknown === true) { o.unknown = true; }
		return o;
	}
	function sane(d) {
		const f = fresh();
		if (!isObj(d) || d.v !== 1) { return f; }
		if (isObj(d.combos)) {
			for (const [k, c] of Object.entries(d.combos)) {
				if (!isObj(c) || !Array.isArray(c.parts) || !k.trim()) { continue; }
				const name = k.slice(0, 120);
				f.combos[name] = { set: name, note: str(c.note, 400), parts: c.parts.filter((q) => isObj(q) && Array.isArray(q.steps)).slice(0, 60).map((q) => ({
					name: str(q.name, 120) || "Part", steps: q.steps.filter((t) => isObj(t) && KINDS.includes(t.kind) && (t.kind !== "ab" || typeof t.ab === "string")).slice(0, 3000).map(cleanStep) })) };
				if (typeof c.note_pt === "string") { f.combos[name].note_pt = c.note_pt.slice(0, 400); }
			}
		}
		f.order = Array.isArray(d.order) ? d.order.filter((n, i, all) => typeof n === "string" && f.combos[n] && all.indexOf(n) === i) : [];
		for (const k of Object.keys(f.combos)) { if (!f.order.includes(k)) { f.order.push(k); } }
		if (Array.isArray(d.bars)) {
			f.bars = d.bars.filter((b) => isObj(b) && Number.isFinite(b.x) && Number.isFinite(b.y) && b.size >= 12 && b.size <= 200 && b.pitch >= 8 && b.pitch <= 400
				&& Array.isArray(b.slots) && b.slots.length >= 1 && b.slots.length <= 40).slice(0, 12).map((b) => ({
				name: str(b.name, 60) || "Bar", x: b.x, y: Math.round(b.y), size: Math.round(b.size), pitch: b.pitch,
				slots: b.slots.map((t) => ({ ab: isObj(t) && typeof t.ab === "string" ? t.ab.slice(0, 80) : null, key: isObj(t) ? str(t.key, 8) : "",
					pic: isObj(t) && typeof t.pic === "string" && t.pic.startsWith("data:image/png;base64,") && t.pic.length < 60000 ? t.pic : null })) }));
		}
		if (Array.isArray(d.custom)) {
			f.custom = d.custom.filter((c) => isObj(c) && typeof c.en === "string" && CR.norm(c.en)).slice(0, 300).map((c) => ({ id: "c_" + CR.norm(c.en), en: c.en.slice(0, 60) }));
		}
		if (isObj(d.words)) { for (const [k, v] of Object.entries(d.words)) { if (v === "note" && k.length < 80) { f.words[k] = "note"; } } }
		if (isObj(d.look)) {
			const L = d.look, num = (x, lo, hi, def) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : def);
			f.look = { palette: typeof L.palette === "string" && CR.own(CR.PALETTES, L.palette) && L.palette !== "common" ? L.palette : LOOK.palette,
				rail: L.rail !== false, marks: L.marks !== false, railDx: num(L.railDx, -3000, 3000, 0), railDy: num(L.railDy, -3000, 3000, 0),
				// settings saved before v2 held the strip's old size, 100: they move to 110 once
				railScale: [75, 100, 110, 125, 150].includes(L.railScale) ? (L.railScale === 100 && !(L.v >= 2) ? 110 : L.railScale) : 110, v: 2, overlayScale: [0, 100, 125, 150, 175, 200].includes(L.overlayScale) ? L.overlayScale : 0,
				lang: L.lang === "en" || L.lang === "pt" ? L.lang : "", loop: L.loop !== false, idleRestart: num(L.idleRestart, 0, 600, 20), predict: L.predict !== false };
		}
		f.active = isObj(d.active) && typeof d.active.set === "string" && f.combos[d.active.set] ? { set: d.active.set, part: Math.max(0, d.active.part | 0) } : null;
		f.samples = d.samples ? 1 : 0;
		return f;
	}

	const store = (CR.store = { data: fresh(), ok: true });
	store.load = function () {
		let d = null;
		try { const raw = window.localStorage.getItem(KEY); d = raw ? JSON.parse(raw) : null; store.ok = true; } catch (e) { store.ok = false; d = null; }
		store.data = sane(d);
		CR.rebuildLookup();
		return store.data;
	};
	store.save = function () {
		try { window.localStorage.setItem(KEY, JSON.stringify(store.data)); store.ok = true; } catch (e) { store.ok = false; }
		return store.ok;
	};
	store.reset = function () { store.data = fresh(); store.save(); CR.rebuildLookup(); };
	// everything as one text, to move it to another PC or keep a copy
	store.exportAll = () => JSON.stringify(store.data);
	store.importAll = function (text) {
		const d = JSON.parse(text);
		if (!isObj(d) || d.v !== 1 || !isObj(d.combos)) { throw new Error("not a Cruor backup"); }
		store.data = sane(d);
		store.save(); CR.rebuildLookup();
	};

	// ---- rotations ---------------------------------------------------------------------------------------------------------------------
	store.names = () => store.data.order.filter((n) => store.data.combos[n]);
	store.putCombo = function (combo, note) {
		let name = (combo.set || "").trim() || "Rotation";
		combo.set = name;
		if (note != null) { combo.note = note; }
		if (!store.data.combos[name]) { store.data.order.push(name); }
		store.data.combos[name] = { set: name, note: combo.note || "", parts: combo.parts };
		store.save();
		return name;
	};
	store.freeName = function (base) {
		let name = base, k = 2;
		while (store.data.combos[name]) { name = `${base} ${k++}`; }
		return name;
	};
	store.delCombo = function (name) {
		delete store.data.combos[name];
		store.data.order = store.data.order.filter((n) => n !== name);
		if (store.data.active && store.data.active.set === name) { store.data.active = null; }
		store.save();
	};
	store.renameCombo = function (from, to) {
		to = (to || "").trim();
		if (!to || to === from || store.data.combos[to]) { return false; }
		const c = store.data.combos[from];
		c.set = to; store.data.combos[to] = c; delete store.data.combos[from];
		store.data.order = store.data.order.map((n) => (n === from ? to : n));
		if (store.data.active && store.data.active.set === from) { store.data.active.set = to; }
		store.save();
		return true;
	};

	// ---- the player's own abilities and words ------------------------------------------------------------------------------------------
	// an ability Cruor's table does not know yet (another combat style, a new ability): the player names it and sets it on a slot
	CR.customAbilities = () => store.data.custom.map((c) => ({ id: c.id, en: c.en, style: "custom", k: null, icon: null, a: [], custom: true }));
	store.addCustom = function (name) {
		const en = String(name || "").trim(), n = CR.norm(en);
		if (!n) { return null; }
		const hit = CR.findAbility(en);
		if (hit) { return hit; }
		const c = { id: "c_" + n, en };
		store.data.custom.push(c);
		delete store.data.words[n];
		store.save(); CR.rebuildLookup();
		return CR.ability(c.id);
	};
	// Undo "an ability I press": the name is forgotten, its slots are emptied, and its presses in every rotation become the typed
	// word again, listed as not understood, so nothing vanishes and the player can answer differently.
	store.delCustom = function (id) {
		const c = store.data.custom.find((x) => x.id === id);
		store.data.custom = store.data.custom.filter((x) => x.id !== id);
		for (const b of store.data.bars) { for (const s of b.slots) { if (s.ab === id) { s.ab = null; } } }
		for (const name of store.names()) {
			for (const p of store.data.combos[name].parts) {
				p.steps = p.steps.map((s) => (s.kind === "ab" && s.ab === id ? { kind: "note", name: c ? c.en : s.name, raw: c ? c.en : s.name, unknown: true } : s));
			}
		}
		store.save(); CR.rebuildLookup();
	};
	store.markNote = function (word) { store.data.words[CR.norm(word)] = "note"; store.save(); };
	// Undo "a swap or a note" for one word: steps that are exactly that word are listed as not understood again.
	store.forgetWord = function (key) {
		delete store.data.words[key];
		for (const name of store.names()) {
			for (const p of store.data.combos[name].parts) {
				p.steps = p.steps.map((s) => ((s.kind === "gear" || s.kind === "note") && !s.unknown && CR.norm(s.name) === key ? { kind: "note", name: s.name, raw: s.name, unknown: true } : s));
			}
		}
		store.save();
	};
	// After the player named a new ability or marked a word: read again ONLY the steps that were not understood, each from its own
	// text. Every other step is left exactly as it is (a whole-rotation re-read through its text form could change steps it should not).
	store.reparse = function () {
		for (const name of store.names()) {
			for (const p of store.data.combos[name].parts) {
				const out = [];
				for (const s of p.steps) {
					if (!s.unknown) { out.push(s); continue; }
					const steps = CR.parseStepText(s.raw || s.name, store.data.words);     // the step's own text, by the step rules only
					if (steps.length) { out.push(...steps); } else { out.push(s); }
				}
				p.steps = out;
			}
		}
		store.save();
	};

	// ---- bars --------------------------------------------------------------------------------------------------------------------------
	CR.slotRect = (b, c) => [Math.round(b.x + c * b.pitch), Math.round(b.y), b.size, b.size];
	// where an ability is on the player's bars; a base ability answers for its greater version and the other way round
	CR.slotOf = function (id) {
		let fam = null;
		const f = CR.family(id);
		for (const b of store.data.bars) {
			for (let c = 0; c < b.slots.length; c++) {
				const s = b.slots[c];
				if (!s.ab) { continue; }
				const hit = { rect: CR.slotRect(b, c), key: s.key || "", pic: s.pic || null };
				if (s.ab === id) { return hit; }
				if (!fam && CR.family(s.ab) === f) { fam = hit; }
			}
		}
		return fam;
	};
	// the marked bar under a point of the game window (a few pixels of slack round the icons), or null
	CR.barAt = function (x, y, list) {
		for (const b of list || store.data.bars) {
			const pad = 4, x1 = b.x + (b.slots.length - 1) * b.pitch + b.size;
			if (x >= b.x - pad && x <= x1 + pad && y >= b.y - pad && y <= b.y + b.size + pad) { return b; }
		}
		return null;
	};
	store.readerBars = () => store.data.bars.map((b) => ({ x: b.x, y: b.y, size: b.size, pitch: b.pitch, count: b.slots.length, watch: b.slots.map((s) => (!s.ab ? 0 : (s.ab === "wspec" || s.ab === "eof" ? 2 : 1))) }));   // 2 = a special: it darkens, but shows no number
	store.abilityAt = (bar, col) => { const b = store.data.bars[bar]; return b && b.slots[col] ? b.slots[col].ab || null : null; };
	store.lang = () => store.data.look.lang || (/^pt/i.test((window.navigator && navigator.language) || "") ? "pt" : "en");
})();
