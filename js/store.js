"use strict";
// store.js - everything the player set up, kept in this page's own storage on their PC (an Alt1 app cannot read or write files):
// their rotations, their bars, their own ability names, and how it should look. Nothing is sent anywhere.
(function () {
	const CR = (window.CR = window.CR || {});
	const KEY = "cruor.friends.v1";
	// railScale 110: his word after his own test (12-05), the strip "should be about 10% bigger". v = the version of these settings.
	const LOOK = { palette: "gold_his_press", rail: true, marks: true, railDx: 0, railDy: 0, railScale: 110, overlayScale: 0, lang: "", loop: true, idleRestart: 20, predict: true, magic2: true, loopBuild: true,
		keyIncite: "Shift+2", keyExsang: "Shift+'", predictRot: "auto", v: 2 };   // 0.4.0: burst-window planner, spell keys; 0.4.9: predictRot = what Predict runs ("auto", "" = the planner, or a rotation name)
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
				&& Array.isArray(b.slots) && b.slots.length >= 1 && b.slots.length <= 40).slice(0, 12).map((b) => Object.assign({
				name: str(b.name, 60) || "Bar", x: b.x, y: Math.round(b.y), size: Math.round(b.size), pitch: b.pitch,
				slots: b.slots.map((t) => ({ ab: isObj(t) && typeof t.ab === "string" ? t.ab.slice(0, 80) : null, key: isObj(t) ? str(t.key, 8) : "",
					pic: isObj(t) && typeof t.pic === "string" && t.pic.startsWith("data:image/png;base64,") && t.pic.length < 60000 ? t.pic : null })) },
				// 0.4.20: the bar SET (1-15) these tags were made on, once Glacies has learned it (barsets.js); absent = not known yet
				Number.isInteger(b.set) && b.set >= 1 && b.set <= 15 ? { set: b.set } : {}));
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
				lang: L.lang === "en" || L.lang === "pt" ? L.lang : "", loop: L.loop !== false, idleRestart: num(L.idleRestart, 0, 600, 20), predict: L.predict !== false,
				magic2: L.magic2 !== false, loopBuild: L.loopBuild !== false, keyIncite: typeof L.keyIncite === "string" ? L.keyIncite.slice(0, 16) : LOOK.keyIncite, keyExsang: typeof L.keyExsang === "string" ? L.keyExsang.slice(0, 16) : LOOK.keyExsang,
				predictRot: typeof L.predictRot === "string" ? L.predictRot.slice(0, 120) : LOOK.predictRot };
		}
		f.active = isObj(d.active) && typeof d.active.set === "string" && f.combos[d.active.set] ? { set: d.active.set, part: Math.max(0, d.active.part | 0) } : null;
		// 0.4.5: the samples marker is a version (samples.js loads new samples once when it is below CR.loadSamples' level), so keep the
		// number; squashing it to 0/1 made 0.4.5's "2" read back as 1, and a deleted sample came back on every start
		const sm = Number(d.samples);
		f.samples = Number.isFinite(sm) && sm >= 0 ? Math.min(99, Math.floor(sm)) : (d.samples ? 1 : 0);
		return f;
	}

	const store = (CR.store = { data: fresh(), ok: true });

	// ---- accounts (0.3.7, his "dont delete xuxa's configs btw as i intend to use predict on both accounts") ---------------------------
	// Every Cruor copy of one address shares this page's storage, whichever game window it reads, and Alt1 never says which account plays.
	// So the player picks "who plays here": a named profile. What belongs to an account lives under its profile: the marked bars, the
	// names Cruor learned by picture, where its game window was. Rotations, words, the look and the language stay shared.
	//   cruor.friends.profiles      { v: 1, list: [{ id, name }], last }            the profiles, and the last one picked (a fresh open's default)
	//   cruor.friends.p.<id>        { bars: [...] }                                 its marked bars
	//   cruor.friends.auto.<id>     the learned names, per bar and style            (ui.js)
	//   cruor.friends.client.<id>   its game window's place and size                (ui.js)
	//   sessionStorage cruor.friends.profile   the pick of THIS window (two Alt1 copies on two games can hold different picks)
	// Nothing deletes another profile's data. The keys of before 0.3.7 (v1's bars, cruor.friends.auto, cruor.friends.client) are never
	// changed or removed: they are read once into profiles, after a full copy is written to cruor.friends.backup.<version>.<date>.
	const PKEY = "cruor.friends.profiles";
	const ls = () => window.localStorage;
	const ss = () => { try { return window.sessionStorage; } catch (e) { return null; } };
	const readJSON = (k) => { try { const r = ls().getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } };
	const writeJSON = (k, v) => { try { ls().setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
	store.profiles = { v: 1, list: [], last: null };
	store.profileId = null;
	const cleanBars = (bars) => sane({ v: 1, combos: {}, bars }).bars;
	store.profileKey = (what, id) => `cruor.friends.${what}.${id || store.profileId}`;
	store.profileName = (id) => { const p = store.profiles.list.find((x) => x.id === (id || store.profileId)); return p ? p.name : ""; };
	function newId() { let k = store.profiles.list.length + 1; while (store.profiles.list.some((p) => p.id === "p" + k)) { k++; } return "p" + k; }
	// the old keys -> profiles, once. Pure on its inputs so the tests can run it on a copy of real storage.
	//   raw = { v1, auto, client } (the strings as stored, or null); returns { profiles, keys: { key: value } , backup: { key, value } }
	store.migrate = function (raw, version, date) {
		const out = { profiles: { v: 1, list: [{ id: "p1", name: "Account 1" }], last: "p1" }, keys: {}, backup: null };
		const any = raw.v1 || raw.auto || raw.client;
		if (any) { out.backup = { key: `cruor.friends.backup.${version}.${date}`, value: JSON.stringify({ when: date, version, v1: raw.v1, auto: raw.auto, client: raw.client }) }; }
		let v1 = null;
		try { v1 = raw.v1 ? JSON.parse(raw.v1) : null; } catch (e) { v1 = null; }
		// (0.4.20: a first start with nothing kept at all is a new player: the game's plain special-attack costs, see "gear" below)
		out.keys["cruor.friends.p.p1"] = JSON.stringify(any ? { bars: v1 && Array.isArray(v1.bars) ? v1.bars : [] } : { bars: [], gear: { wspec: 50, eof: 35 } });
		if (raw.client) { out.keys["cruor.friends.client.p1"] = raw.client; }
		let auto = null;
		try { auto = raw.auto ? JSON.parse(raw.auto) : null; } catch (e) { auto = null; }
		if (auto && typeof auto === "object") {
			// what is the first account's, and what looks like another account's: a style's list whose abilities are mostly of ANOTHER
			// combat style (a ranged bar under "melee"), and the flat entries of before 0.3.4 (one list for every style, the bug that mixed
			// accounts). Those go to a second profile, "Account 2 (found)", whole, never thrown away.
			const mine = {}, found = {};
			let foundAny = false;
			for (const [bk, m] of Object.entries(auto)) {
				if (!m || typeof m !== "object") { continue; }
				for (const [st, cols] of Object.entries(m)) {
					if (/^\d+$/.test(st)) { found[bk] = found[bk] || {}; found[bk]._flat = found[bk]._flat || {}; found[bk]._flat[st] = cols; foundAny = true; continue; }
					if (!cols || typeof cols !== "object") { continue; }
					const n = {};
					for (const id of Object.values(cols)) { const a = CR.ability && CR.ability(id); if (a && a.style) { n[a.style] = (n[a.style] || 0) + 1; } }
					const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
					const other = st !== "_" && top && top !== st && ["magic", "ranged", "melee"].includes(top) && n[top] > (n[st] || 0);
					const into = other ? found : mine;
					if (other) { foundAny = true; }
					into[bk] = into[bk] || {};
					into[bk][st] = cols;
				}
			}
			out.keys["cruor.friends.auto.p1"] = JSON.stringify(mine);
			if (foundAny) {
				out.profiles.list.push({ id: "p2", name: "Account 2 (found)" });
				out.keys["cruor.friends.auto.p2"] = JSON.stringify(found);
				out.keys["cruor.friends.p.p2"] = JSON.stringify({ bars: [] });
			}
		}
		return out;
	};
	function loadProfiles(version) {
		let p = readJSON(PKEY);
		if (!p || !Array.isArray(p.list) || !p.list.length) {
			const raw = {};
			try { raw.v1 = ls().getItem(KEY); raw.auto = ls().getItem("cruor.friends.auto"); raw.client = ls().getItem("cruor.friends.client"); } catch (e) { /* none */ }
			const d = new Date(), date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
			const m = store.migrate(raw, version, date);
			if (m.backup) { writeJSON(m.backup.key, JSON.parse(m.backup.value)); }
			for (const [k, v] of Object.entries(m.keys)) { try { if (ls().getItem(k) == null) { ls().setItem(k, v); } } catch (e) { /* not kept */ } }
			p = m.profiles;
			writeJSON(PKEY, p);
		}
		p.list = p.list.filter((x) => x && typeof x.id === "string" && typeof x.name === "string");
		store.profiles = p;
		const s = ss(), picked = s ? s.getItem("cruor.friends.profile") : null;
		store.profileId = p.list.some((x) => x.id === picked) ? picked : (p.list.some((x) => x.id === p.last) ? p.last : p.list[0].id);
		store.profilePicked = !!(picked && p.list.some((x) => x.id === picked));
	}
	// 0.4.20 (his rule 12-09: "another player in another pc running the plugin can get the same benefits as us"): what an account's
	// GEAR decides is kept with the account: the adrenaline its two special attacks cost on magic. A profile kept before 0.4.20 holds
	// none, so his own numbers stay in force there (the FSoA special 45 with a ring of vigour, the Legatus special in the necklace 35).
	// A profile made from now on starts at the game's plain costs and its player sets their own (Play > Predict).
	const GEAR_OLD = { wspec: 45, eof: 35 }, GEAR_NEW = { wspec: 50, eof: 35 };
	const cleanGear = (g, def) => { const num = (x, d) => (Number.isFinite(x) && x >= 0 && x <= 100 ? Math.round(x) : d); return { wspec: num(g && g.wspec, def.wspec), eof: num(g && g.eof, def.eof) }; };
	store.gear = Object.assign({}, GEAR_OLD);
	function loadProfileBars() {
		const pd = readJSON(store.profileKey("p"));
		store.data.bars = cleanBars(pd && Array.isArray(pd.bars) ? pd.bars : []);
		store.gear = cleanGear(pd && isObj(pd.gear) ? pd.gear : null, GEAR_OLD);
	}
	store.pickProfile = function (id) {
		if (!store.profiles.list.some((x) => x.id === id)) { return false; }
		store.profileId = id; store.profilePicked = true;
		const s = ss(); if (s) { try { s.setItem("cruor.friends.profile", id); } catch (e) { /* this window only */ } }
		store.profiles.last = id; writeJSON(PKEY, store.profiles);
		loadProfileBars();
		return true;
	};
	store.addProfile = function (name) {
		const n = String(name || "").trim().slice(0, 40);
		if (!n) { return null; }
		const id = newId();
		store.profiles.list.push({ id, name: n }); writeJSON(PKEY, store.profiles);
		writeJSON(store.profileKey("p", id), { bars: [], gear: GEAR_NEW });
		return id;
	};
	store.renameProfile = function (id, name) {
		const p = store.profiles.list.find((x) => x.id === id), n = String(name || "").trim().slice(0, 40);
		if (!p || !n) { return false; }
		p.name = n; writeJSON(PKEY, store.profiles); return true;
	};
	// a whole profile, only on its own explicit confirm in the menu; never the last one; never automatic. Its keys are removed.
	store.deleteProfile = function (id) {
		if (store.profiles.list.length < 2 || !store.profiles.list.some((x) => x.id === id)) { return false; }
		store.profiles.list = store.profiles.list.filter((x) => x.id !== id);
		for (const w of ["p", "auto", "client", "sets"]) { try { ls().removeItem(store.profileKey(w, id)); } catch (e) { /* gone */ } }
		if (store.profiles.last === id) { store.profiles.last = store.profiles.list[0].id; }
		writeJSON(PKEY, store.profiles);
		if (store.profileId === id) { store.pickProfile(store.profiles.list[0].id); }
		return true;
	};

	store.load = function () {
		let d = null;
		try { const raw = window.localStorage.getItem(KEY); d = raw ? JSON.parse(raw) : null; store.ok = true; } catch (e) { store.ok = false; d = null; }
		store.data = sane(d);
		// the shared document keeps the bars it held before 0.3.7 exactly as they were (never rewritten); the bars in use are the profile's
		store.legacyBars = d && Array.isArray(d.bars) ? d.bars : [];
		loadProfiles(CR.VERSION || "0.3.7");
		loadProfileBars();
		CR.rebuildLookup();
		return store.data;
	};
	store.save = function () {
		try {
			window.localStorage.setItem(KEY, JSON.stringify(Object.assign({}, store.data, { bars: store.legacyBars || [] })));
			window.localStorage.setItem(store.profileKey("p"), JSON.stringify({ bars: store.data.bars, gear: store.gear }));
			store.ok = true;
		} catch (e) { store.ok = false; }
		return store.ok;
	};
	store.reset = function () { store.data = fresh(); store.save(); CR.rebuildLookup(); };
	// everything as one text, to move it to another PC or keep a copy
	// (0.4.20: with the account's gear numbers, so a copy moved to another PC keeps them: the review)
	store.exportAll = () => JSON.stringify(Object.assign({}, store.data, { gear: store.gear }));
	store.importAll = function (text) {
		const d = JSON.parse(text);
		if (!isObj(d) || d.v !== 1 || !isObj(d.combos)) { throw new Error("not a Cruor backup"); }
		store.data = sane(d);
		if (isObj(d.gear)) { store.gear = cleanGear(d.gear, store.gear); }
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
	// 0.4.20: a bar that shows another SET than the one its tags were made on (store.away[bar index] = { set, abs }, kept by ui.js from
	// barsets.js): its slots hold what the icon reader named there. A slot's key stays (keys belong to the slot's place on the bar),
	// its own picture does not. marked = true asks for the marked tags whatever the screen shows.
	store.away = null;
	CR.slotOf = function (id, marked) {
		let fam = null;
		const f = CR.family(id);
		for (let bi = 0; bi < store.data.bars.length; bi++) {
			const b = store.data.bars[bi], aw = !marked && store.away ? store.away[bi] : null;
			for (let c = 0; c < b.slots.length; c++) {
				const s = b.slots[c], ab = aw ? aw.abs[c] : s.ab;
				if (!ab) { continue; }
				const hit = { rect: CR.slotRect(b, c), key: s.key || "", pic: aw ? null : s.pic || null, bar: bi, col: c };
				if (ab === id) { return hit; }
				if (!fam && CR.family(ab) === f) { fam = hit; }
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
	// (0.4.20: on a bar that shows another set, a slot with no name yet may still be the one pressed. It counts as "may show the
	// number" (1), so that press is seen as "an ability not known" and not booked to the next slot that shows a number: the review.)
	store.readerBars = () => store.data.bars.map((b, bi) => { const aw = store.away ? store.away[bi] : null; return { x: b.x, y: b.y, size: b.size, pitch: b.pitch, count: b.slots.length, watch: b.slots.map((s, c) => { const ab = aw ? aw.abs[c] : s.ab; return !ab ? (aw ? 1 : 0) : (ab === "wspec" || ab === "eof" ? 2 : 1); }) }; });   // 2 = a special: it darkens, but shows no number
	store.abilityAt = (bar, col) => { const b = store.data.bars[bar], aw = store.away ? store.away[bar] : null; return b && b.slots[col] ? (aw ? aw.abs[col] : b.slots[col].ab) || null : null; };
	store.lang = () => store.data.look.lang || (/^pt/i.test((window.navigator && navigator.language) || "") ? "pt" : "en");
})();
