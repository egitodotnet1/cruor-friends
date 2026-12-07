"use strict";
// parse.js - one reader for the three ways of typing a rotation, and the writer for sharing one.
//   plain names        Greater Sunshine, gconc, wild magic, dragon breath x2, ECB special (necklace), (swap to staff)
//   Combat Recorder    grico + fularrow -> piercingshot -> [Bow] spec -> eofspec [necklace]
//   Rotation Master    {Set} [Part] :gconc: > :dbreath: > basics x8 > :item_53338: :spec:
// All three become the same list of steps:
//   { kind: "ab" | "wspec" | "eof" | "basic" | "gear" | "note", name, raw, ab (ability id), count, unknown }
// Rules: every ability typed is a press, in the order typed. Anything else in a step (an item, a note in brackets, a word marked as
// a note) is "do this first" and rides on the next press. A word that is not understood is NEVER dropped: it stays in the rotation
// as a note, with its full text, and is listed under `unknown`. `raw` is the text that reads back as exactly that step.
(function () {
	const CR = (window.CR = window.CR || {});

	CR.own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);   // "constructor" and friends are not entries
	CR.norm = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

	let LOOK = null, BYID = null;
	CR.customAbilities = CR.customAbilities || (() => []);       // store.js supplies the player's own abilities
	CR.rebuildLookup = function () {
		LOOK = new Map(); BYID = new Map();
		for (const a of CR.ABILITIES.concat(CR.customAbilities())) {
			BYID.set(a.id, a);
			for (const k of [a.en, a.id, a.pt].concat(a.a || [])) {
				const n = CR.norm(k || "");
				if (n && !LOOK.has(n)) { LOOK.set(n, a); }
			}
		}
	};
	CR.ability = (id) => { if (!BYID) { CR.rebuildLookup(); } return BYID.get(id) || null; };
	CR.findAbility = (text) => { if (!LOOK) { CR.rebuildLookup(); } return LOOK.get(CR.norm(text)) || null; };
	CR.family = (id) => { const a = CR.ability(id); return (a && a.fam) || id; };
	CR.abilityName = (a, lang) => (lang === "pt" && a.pt ? a.pt : a.en);

	function lev(a, b, cap) {                               // edit distance, stopping once it passes `cap`
		const n = a.length, m = b.length;
		if (Math.abs(n - m) > cap) { return cap + 1; }
		let prev = new Array(m + 1), cur = new Array(m + 1);
		for (let j = 0; j <= m; j++) { prev[j] = j; }
		for (let i = 1; i <= n; i++) {
			cur[0] = i;
			let low = cur[0];
			for (let j = 1; j <= m; j++) {
				cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1));
				if (cur[j] < low) { low = cur[j]; }
			}
			if (low > cap) { return cap + 1; }
			const t = prev; prev = cur; cur = t;
		}
		return prev[m];
	}
	// a near miss ("pircing shot") is read as the ability; a long word may be 2 letters off, a short one 1
	CR.suggest = function (text) {
		if (!LOOK) { CR.rebuildLookup(); }
		const n = CR.norm(text);
		if (n.length < 5 || n.length > 60) { return null; }
		const cap = n.length >= 9 ? 2 : 1;
		let best = null, bd = cap + 1;
		for (const [k, a] of LOOK) {
			const d = lev(n, k, cap);
			if (d < bd) { bd = d; best = a; }
		}
		return best ? { ab: best, d: bd } : null;
	};

	const SPEC_WORDS = ["spec", "special", "weaponspecial", "specialattack", "weaponspec", "weaponspecialattack"];
	const EOF_WORDS = ["eofspec", "eof", "essenceoffinality", "eofspecial"];
	const RE_BASIC = /^(?:(\d{1,3})\s*x?\s*)?basics?(?:\s*x\s*(\d{1,3}))?$/i;
	// what stands on its own inside a step: a :token:, a protected special, or a note in brackets "(...)" (but not "(necklace)" / "(eof)",
	// which belong to a typed special)
	const RE_PIECE = /:[\w'-]+:|\u0002[^\u0003]*\u0003|\((?!\s*(?:necklace|eof)\s*\))[^()\n]*\)/gi;
	const MAX_REP = 30, MAX_TEXT = 60000;
	const clampRep = (n) => Math.max(1, Math.min(MAX_REP, parseInt(n, 10) || 1));
	const cleanLabel = (s) => String(s || "").replace(/[\[\]{}()\u0002\u0003\n]/g, " ").replace(/\s+/g, " ").trim();
	const abRaw = (a) => `:${(a.a && a.a[0]) || CR.norm(a.en) || a.id}:`;
	const noteRaw = (name) => `(${cleanLabel(name)})`;
	const specRaw = (kind, label) => { const l = cleanLabel(label); return kind === "eof" ? (l ? `eofspec [${l}]` : ":eofspec:") : (l ? `[${l}] spec` : ":spec:"); };
	function specName(kind, label) {
		const l = String(label || "").trim();
		if (kind === "eof") { return l ? `${l} EoF` : "EoF special"; }
		return l ? `${l} special` : "Weapon special";
	}

	// a word or phrase with no markers round it
	function classifyCore(s, ctx) {
		const n = CR.norm(s);
		let m;
		if (SPEC_WORDS.includes(n)) { return { type: "specflag" }; }
		if (EOF_WORDS.includes(n)) { return { type: "eofflag" }; }
		// typed specials: "BoLG special", "ECB special (necklace)", "ECB eof", "eof ECB"
		if ((m = s.match(/^(.+?)\s+spec(?:ial)?(?:\s+attack)?\s*(\(\s*(?:necklace|eof)\s*\))?$/i))) {
			const eofWord = /\beof\b/i.test(m[1]);
			const label = m[1].replace(/\beof\b/i, "").trim();
			return { type: m[2] || eofWord ? "eof" : "wspec", label };
		}
		if ((m = s.match(/^eof\s+(.+)$/i)) || (m = s.match(/^(.+?)\s+eof$/i))) { return { type: "eof", label: m[1].trim() }; }
		const ab = CR.findAbility(s);
		if (ab) { return { type: "ab", ab }; }
		if (CR.own(CR.NAMED, n)) { return { type: "note", name: CR.NAMED[n], raw: noteRaw(CR.NAMED[n]) }; }
		const marked = CR.own(ctx.words, n) && ctx.words[n] === "note";
		if (!marked) {
			const sg = CR.suggest(s);
			if (sg) { return { type: "ab", ab: sg.ab, readAs: s }; }
		}
		return marked ? { type: "note", name: s, raw: noteRaw(s) } : { type: "note", name: s, raw: s, unknown: true };
	}
	// plain text: "basics x8", "dragon breath x2", "ECB special x2"; a count on something that is not a press stays part of its words
	function classifyPlain(s, ctx) {
		let m;
		if ((m = s.match(RE_BASIC))) { return { type: "basic", count: Math.max(1, Math.min(99, parseInt(m[1] || m[2] || "1", 10))) }; }
		if ((m = s.match(/^(.*\S)\s+[x×]\s*(\d{1,3})$/i))) {
			const c = classifyCore(m[1], ctx);
			if (c.type !== "note") {
				c.rep = clampRep(m[2]);
				if (c.rep !== parseInt(m[2], 10)) { ctx.readAs.push({ text: s, as: `x${c.rep}` }); }
				return c;
			}
		}
		return classifyCore(s, ctx);
	}
	function classifyToken(t, ctx) {
		let m;
		if ((m = t.match(/^\u0002(wspec|eof):([^\u0003]*)\u0003$/))) { return { type: m[1], label: cleanLabel(m[2]) }; }
		if (t[0] === "(") { const name = cleanLabel(t.slice(1, -1)); return name ? { type: "note", name, raw: noteRaw(name) } : null; }
		const tok = t.slice(1, -1), n = CR.norm(tok);
		if ((m = tok.match(/^item_(\d+)$/))) {
			if (CR.own(CR.ITEMS, m[1])) { const d = CR.ITEMS[m[1]]; return { type: "item", kind: d.kind, name: d.name, short: d.short, raw: t }; }
			const name = "item " + m[1], own = CR.findAbility(name);              // an item Cruor has no name for: the player may have named it
			if (own) { return { type: "ab", ab: own, raw: t }; }
			return { type: "note", name, raw: t, unknown: !(CR.own(ctx.words, CR.norm(name)) && ctx.words[CR.norm(name)] === "note") };
		}
		if (SPEC_WORDS.includes(n)) { return { type: "specflag", raw: t }; }
		if (EOF_WORDS.includes(n)) { return { type: "eofflag", raw: t }; }
		const ab = CR.findAbility(tok);
		if (ab) { return { type: "ab", ab, raw: t }; }
		if (CR.own(CR.NAMED, n)) { return { type: "note", name: CR.NAMED[n], raw: t }; }
		return { type: "note", name: tok, raw: t, unknown: !(CR.own(ctx.words, n) && ctx.words[n] === "note") };
	}

	// one typed step (what stands between two separators) -> its steps: what to do first, then every press in the order typed
	function buildSteps(rawStep, ctx) {
		const cls = [];
		const plain = (txt) => {
			for (const part of txt.split("+")) {
				const s = part.replace(/^[\s,;.]+|[\s,;.]+$/g, "");
				if (!s || !/[\p{L}\p{N}]/u.test(s)) { continue; }                 // punctuation only: not a word
				const prev = cls[cls.length - 1], rm = s.match(/^[x×]\s*(\d{1,3})$/i);
				if (rm && prev && prev.type !== "note" && prev.type !== "item" && prev.type !== "basic") { prev.rep = clampRep(rm[1]); continue; }   // ":dbreath: x2"
				cls.push(classifyPlain(s, ctx));
			}
		};
		let last = 0, m;
		RE_PIECE.lastIndex = 0;
		while ((m = RE_PIECE.exec(rawStep))) {
			plain(rawStep.slice(last, m.index));
			const c = classifyToken(m[0], ctx);
			if (c) { cls.push(c); }
			last = m.index + m[0].length;
		}
		plain(rawStep.slice(last));
		// :spec: / :eofspec: take their weapon from an item token in the step, else from the words written just before them
		cls.forEach((c, k) => {
			if (c.type !== "specflag" && c.type !== "eofflag") { return; }
			const kind = c.type === "eofflag" ? "eof" : "wspec", want = kind === "eof" ? "eofweapon" : "weapon";
			const free = cls.filter((x) => x.type === "item" && !x.used);
			const item = free.find((x) => x.kind === want) || free[0];
			const before = cls[k - 1];
			const words = !item && before && before.type === "note" && !before.used ? before : null;
			if (item) { item.used = true; }
			if (words) { words.used = true; }
			const label = item ? (kind === "eof" ? (item.short && item.short.length <= 4 ? item.short.toUpperCase() : item.name) : item.short || item.name) : (words ? words.name : "");
			cls[k] = { type: kind, label, rep: c.rep, raw: item ? `${item.raw} ${c.raw || (kind === "eof" ? ":eofspec:" : ":spec:")}` : null };
		});
		const gear = [], gearRaw = [], notes = [], presses = [];
		for (const c of cls) {
			if (c.used) { continue; }
			if (c.type === "ab") {
				if (c.readAs) { ctx.readAs.push({ text: c.readAs, as: c.ab.en }); }
				for (let i = 0; i < (c.rep || 1); i++) { presses.push({ kind: "ab", ab: c.ab.id, name: c.ab.en, raw: c.raw || abRaw(c.ab) }); }
			} else if (c.type === "wspec" || c.type === "eof") {
				for (let i = 0; i < (c.rep || 1); i++) { presses.push({ kind: c.type, name: specName(c.type, c.label), raw: c.raw || specRaw(c.type, c.label) }); }
			} else if (c.type === "basic") {
				presses.push({ kind: "basic", name: "basic", count: c.count, raw: `basics x${c.count}` });
			} else if (c.type === "item") { gear.push(c.name); gearRaw.push(c.raw); }
			else if (c.unknown) { ctx.unknown.push({ text: c.name, key: CR.norm(c.name) }); notes.push({ kind: "note", name: c.name, raw: c.raw, unknown: true }); }
			else { gear.push(c.name); gearRaw.push(c.raw); }
		}
		const out = [];
		if (gear.length) { out.push({ kind: "gear", name: Array.from(new Set(gear)).join(" + "), raw: gearRaw.join(" + ") }); }
		return out.concat(notes, presses);
	}
	// one step's own text, read by the same rules (for re-reading a step after the player named a word)
	CR.parseStepText = function (text, words) {
		const ctx = { words: words || {}, unknown: [], readAs: [] };
		return buildSteps(String(text || "").replace(/[\r\n]+/g, " "), ctx);
	};

	CR.parseRotation = function (text, opts) {
		opts = opts || {};
		const ctx = { words: opts.words || {}, unknown: [], readAs: [] };
		let t = String(text || "").replace(/\r/g, "").replace(/[\u0002\u0003]/g, " ").replace(/[ \t\f\v ]+/g, " ");
		let cut = 0;
		if (t.length > MAX_TEXT) { cut = t.length - MAX_TEXT; t = t.slice(0, MAX_TEXT); }
		const isRM = /:[\w'-]+:/.test(t) || /^\s*\{[^}\n]*\}/.test(t);
		let setName = "";
		const m = t.match(/^\s*\{([^}\n]*)\}\s*/);
		if (m) { setName = m[1].trim(); t = t.slice(m[0].length); }
		// the Combat Recorder writes specials as "[weapon] spec" and "eofspec [necklace note]" (on ONE line): keep them from the part markers
		t = t.replace(/\[([^\]\n]*)\][ \t]*spec\b/gi, (_a, w) => `\u0002wspec:${w}\u0003`)
			.replace(/\beofspec[ \t]*\[([^\]\n]*)\]/gi, (_a, w) => `\u0002eof:${/not configured/i.test(w) ? "" : w}\u0003`);
		// [Part] markers: anywhere in Rotation Master text, only at the start of a line otherwise
		const markers = [];
		t.replace(/\[([^\]\n]+)\]/g, (all, name, off) => {
			if (isRM || /(^|\n)[ \t]*$/.test(t.slice(0, off))) { markers.push({ off, len: all.length, name: name.trim() }); }
			return all;
		});
		const segs = [];
		if (!markers.length) { segs.push({ name: "", body: t }); }
		else {
			if (/[\p{L}\p{N}]/u.test(t.slice(0, markers[0].off))) { segs.push({ name: "", body: t.slice(0, markers[0].off) }); }
			markers.forEach((mk, i) => segs.push({ name: mk.name, body: t.slice(mk.off + mk.len, i + 1 < markers.length ? markers[i + 1].off : t.length) }));
		}
		// Rotation Master text is one line with " > " between steps; without any ">" in it, lines and commas separate steps as in plain text
		const arrows = /->|→|>/;
		const parts = [];
		for (const sg of segs) {
			const oneLine = isRM && arrows.test(sg.body);
			const body = oneLine ? sg.body.replace(/\n/g, " ") : sg.body;
			const steps = [];
			for (const rs of body.split(oneLine ? /->|→|>/ : /->|→|>|\n|,|;/)) {
				if (rs.trim()) { steps.push(...buildSteps(rs.trim(), ctx)); }
			}
			if (steps.length || sg.name) { parts.push({ name: sg.name || "", steps }); }
		}
		parts.forEach((p, i) => { if (!p.name) { p.name = parts.length > 1 ? `Part ${i + 1}` : (setName || "Rotation"); } });
		if (cut) { ctx.unknown.push({ text: `(the text was too long: its last ${cut} characters were not read)`, key: "\u0000cut" }); }
		const seen = new Set();
		const unknown = ctx.unknown.filter((u) => (seen.has(u.key) ? false : (seen.add(u.key), true)));
		return { set: setName || opts.name || "", parts, unknown, readAs: ctx.readAs, dialect: isRM ? "rm" : (/->/.test(text) ? "cr" : "plain") };
	};

	CR.isPress = (st) => st.kind === "ab" || st.kind === "wspec" || st.kind === "eof";
	// which special a step is ("ECB", "Dark bow", "BoLG"), or "" when the text did not say. The strip writes it on the step's tile.
	CR.specLabel = function (st) {
		if (!st || (st.kind !== "eof" && st.kind !== "wspec")) { return ""; }
		const n = String(st.name || "");
		if (st.kind === "eof") { return n === "EoF special" ? "" : n.replace(/ EoF$/, ""); }
		return n === "Weapon special" ? "" : n.replace(/ special$/, "");
	};
	CR.countPresses = (steps) => steps.reduce((n, s) => n + (CR.isPress(s) ? 1 : (s.kind === "basic" ? 1 : 0)), 0);

	// The same shape Rotation Master shares: {Set} [Part] step > step ...  Every step is written as its `raw`, which parseRotation reads
	// back as that same step (dev/test_parse.js checks it). Names lose the brackets that would be read as markers.
	CR.toShareText = function (combo, partIdx) {
		const parts = partIdx == null ? combo.parts : [combo.parts[partIdx]];
		const nm = (s, d) => cleanLabel(s).replace(/>/g, " ") || d;
		return `{${nm(combo.set, "Rotation")}} ` + parts.map((p, i) => `[${nm(p.name, "Part " + (i + 1))}] ` + p.steps.map((s) => s.raw || noteRaw(s.name)).join(" > ")).join(" ");
	};
	// a step made in the editor (not typed): give it the text it would be typed as
	CR.makeStep = function (kind, arg) {
		if (kind === "ab") { const a = CR.ability(arg); return { kind: "ab", ab: a.id, name: a.en, raw: abRaw(a) }; }
		if (kind === "basic") { const n = Math.max(1, Math.min(99, arg | 0 || 1)); return { kind: "basic", name: "basic", count: n, raw: `basics x${n}` }; }
		if (kind === "wspec" || kind === "eof") { const l = cleanLabel(arg); return { kind, name: specName(kind, l), raw: specRaw(kind, l) }; }
		const name = cleanLabel(arg);
		return { kind: "gear", name, raw: noteRaw(name) };
	};
})();
