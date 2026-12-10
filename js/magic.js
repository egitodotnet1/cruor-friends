"use strict";
// magic.js - Glacies 0.4.0 30s burst-window planner (Magic, Ranged, Melee).
// Spec: CRUOR-KB\predict_magic_v2_2026-12-08.md + all-style 30s damage-booster openers.
// BEYOND CRUOR: CRUOR's base order (predict.js PRIORITY / pick, G1 parity) stays untouched when look.magic2 is off.
//   CR.magicLayer(s)          -> { pick, exclude, why, hint, rc } (pure, GM1-compatible)
//   CR.windowLayer(style, s)  -> { pick, exclude, why, hint, rc } (Magic, Ranged, Melee 30s burst windows)
// Rules (names in "why"):
//   W1  both Natural Instinct and damage-booster ult ready at full bar (>= 94%): Natural Instinct first -> ult
//   W1b damage-booster ult (Greater Sunshine / Greater Death's Swiftness / Berserk) ready at full bar: open immediately
//   W2  Natural Instinct ready but primary ult > 12 s away: hold Natural Instinct
//   W3  10 s before primary ult (or NI) is back: builders only unless adrenaline still reaches full in time
//   W4  inside 30s burst window: high-multiplier crit/multi-hit spenders first; deprioritize unboosted DoTs/bleeds
//   W5  Wild Magic / Omnipower inside Channelled Might or right after GConc
//   W6  GConc never left ready more than one GCD (unless an ult opener is due right now)
//   W7  Dragon Breath right after Combust
//   W8  overflow guard: at full bar with no ult ready/soon, dump adrenaline into a spender
//   RC  Runic Charge pairing (+ Sonic Wave before short ult/Omni; + GConc before WM/Omni; keep when Sun <= 15 s)
(function () {
	const CR = (window.CR = window.CR || {});
	const FULL = 94, GCD = 1.8, GAIN = 9, ARRIVE_S = 10, HOLD_NI_S = 12, KEEP_RC_S = 15;
	const NEED = {
		greater_sunshine: FULL, natural_instinct: FULL, tsunami: 100, wspec: 45,
		asphyxiate: 25, wild_magic: 25, omnipower: 54, eof: 35,      // eof: the Legatus special (RS Wiki 12-09; = predict.js needFor)
		greater_deaths_swiftness: FULL, deadshot: 60, snap_shot: 25, rapid_fire: 25,
		berserk: FULL, meteor_strike: 60, overpower: 60, hurricane: 25, greater_flurry: 25, assault: 25,
	};
	// 0.4.20: the two special attacks on magic cost what the account's gear makes them cost (store.js "gear"; his numbers above)
	const gearNeed = (id) => { const g = CR.store && CR.store.gear; return g && typeof g[id] === "number" ? g[id] : NEED[id]; };
	const SPENDERS = ["greater_sunshine", "tsunami", "wspec", "asphyxiate", "wild_magic", "omnipower", "eof", "natural_instinct"];
	const BUILDERS = ["greater_concentrated_blast", "dragon_breath", "combust", "greater_sonic_wave", "impact", "greater_chain", "magic_basic"];
	const MAGIC_DOTS = ["combust", "corruption_blast"];
	const MAGIC_BOOSTED = ["tsunami", "wspec", "asphyxiate", "omnipower", "wild_magic", "greater_concentrated_blast", "dragon_breath", "greater_sonic_wave", "greater_chain", "impact", "magic_basic"];
	const has = (s, id) => !!(s.ready && s.ready.has(id));
	const on = (s, b) => !!(s.buff && s.buff[b] > 0);

	CR.magicLayer = function (s) {
		const out = { pick: null, exclude: [], why: null, hint: null, rc: null };
		const adr = Number(s.adr) || 0, cd = s.cd || {}, sunCd = cd.sunshine, niCd = cd.ni;
		const tsunamiNeed = Math.max(40, 100 - 12 * (typeof s.glacial === "number" ? s.glacial : 0));
		const inSun = on(s, "sunshine");
		const inNi = on(s, "ni");

		// Helper: Runic Charge (off-GCD) pairing — always evaluated so RC shows during build & inside Sunshine too.
		const withRc = (res) => {
			if (!res.rc && has(s, "runic_charge")) {
				if (!inSun && typeof sunCd === "number" && sunCd > 0 && sunCd <= KEEP_RC_S) {
					res.rc = { keep: true, why: "RC keep for Sunshine" };
				} else if (has(s, "greater_sonic_wave") && ((has(s, "greater_sunshine") && adr < FULL) || (has(s, "tsunami") && adr < tsunamiNeed) || (has(s, "omnipower") && adr < NEED.omnipower))) {
					res.rc = { with: "greater_sonic_wave", why: "RC + Sonic Wave" };
				} else if (has(s, "greater_concentrated_blast") && (inSun || (has(s, "wild_magic") && adr >= NEED.wild_magic) || (has(s, "omnipower") && adr >= NEED.omnipower))) {
					res.rc = { with: "greater_concentrated_blast", why: "RC + GConc" };
				} else if (has(s, "dragon_breath")) {
					res.rc = { with: "dragon_breath", why: "RC + Dragon Breath" };
				}
			}
			return res;
		};

		// W1 / W1b: Always open the 30s window at full bar BEFORE W6 (GConc) or W8 (overflow) can steal it.
		if (!inSun && adr >= FULL) {
			if (!inNi && has(s, "natural_instinct") && has(s, "greater_sunshine")) {
				return withRc(Object.assign(out, { pick: "natural_instinct", why: "W1", hint: "NI → Sunshine" }));
			}
			if (has(s, "greater_sunshine")) {
				return withRc(Object.assign(out, { pick: "greater_sunshine", why: "W1b", hint: inNi ? "Sunshine (NI active)" : "Sunshine" }));
			}
		}

		// W1c: Natural Instinct is active and Sunshine is ready -> pure builders only (18% adren/GCD) to hit 100% ASAP
		if (inNi && !inSun && has(s, "greater_sunshine") && adr < FULL) {
			for (const id of SPENDERS) { out.exclude.push(id); }
			out.why = "W3";
			out.hint = "NI → build for Sunshine";
			return withRc(out);
		}

		// W2: Hold Natural Instinct when Sunshine is > 12 s away (unless holding pushes NI past the next-but-one Sunshine).
		if (has(s, "natural_instinct") && !inNi && typeof sunCd === "number" && sunCd > HOLD_NI_S) {
			if (!(typeof niCd === "number" && sunCd > 60 + HOLD_NI_S)) {
				out.exclude.push("natural_instinct");
				out.why = "W2";
			}
		}

		// W_BUILD (pre-Sunshine): Sunshine is READY off cooldown and bar < 94% -> pure builders only (no spenders draining adren).
		const buildingForSun = !inSun && has(s, "greater_sunshine") && adr < FULL;
		if (buildingForSun) {
			for (const id of SPENDERS) { if (!out.exclude.includes(id)) { out.exclude.push(id); } }
			if (!out.why) { out.why = "W_BUILD"; }
			out.hint = "Build adren → Sunshine";
		}

		// W4: Inside Sunshine (x1.5 direct & crit damage; DoTs are NOT boosted by Sunshine).
		// Tumeken's Resplendence + FSoA + Legatus EoF (wand spec replaced with Legatus EoF).
		if (inSun) {
			const hasBoosted = MAGIC_BOOSTED.some((id) => has(s, id));
			if (hasBoosted) {
				for (const d of MAGIC_DOTS) { out.exclude.push(d); }
			}
			if (has(s, "tsunami") && adr >= tsunamiNeed && !on(s, "tsunamiCrit")) {
				return withRc(Object.assign(out, { pick: "tsunami", why: "W4", hint: "Sun: Tsunami crit-adren" }));
			}
			if (has(s, "wspec") && adr >= gearNeed("wspec") && !on(s, "instability")) {
				return withRc(Object.assign(out, { pick: "wspec", why: "W4", hint: "Sun: FSoA Instability" }));
			}
			// W_BUILD (inside Sunshine): right after Sunshine cast, build cleanly to Tsunami (do not drain adren on thresholds/EoF before Tsunami).
			if (!on(s, "tsunamiCrit") && has(s, "tsunami") && adr < tsunamiNeed) {
				for (const id of ["asphyxiate", "wild_magic", "omnipower", "eof"]) {
					if (!out.exclude.includes(id)) { out.exclude.push(id); }
				}
				out.why = "W_BUILD";
				out.hint = "Sun: build → Tsunami";
				return withRc(out);
			}
			// 0.4.17 Smoke Tendrils (RS Wiki 12-09: 0 % adrenaline since 2 March 2026, four hits that always crit). With Tsunami's crit
			// adrenaline or Instability running every hit pays back, so it goes before the thresholds. It hurts the caster: never under
			// half life (life unknown = allowed).
			if (has(s, "smoke_tendrils") && (on(s, "tsunamiCrit") || on(s, "instability")) && !(typeof s.hp === "number" && s.hp < 50)) {
				return withRc(Object.assign(out, { pick: "smoke_tendrils", why: "W4", hint: "Sun: Smoke Tendrils (crits)" }));
			}
			// Consume Channelled Might (9s Tumeken crit dmg buff) or GConc (+21% crit) on Omnipower / Wild Magic / Legatus EoF
			if ((s.gconcLast || on(s, "might")) && has(s, "omnipower") && adr >= NEED.omnipower) {
				return withRc(Object.assign(out, { pick: "omnipower", why: "W5", hint: "Sun: Boosted Omnipower" }));
			}
			if ((s.gconcLast || on(s, "might")) && has(s, "wild_magic") && adr >= NEED.wild_magic) {
				return withRc(Object.assign(out, { pick: "wild_magic", why: "W5", hint: "Sun: Boosted Wild Magic" }));
			}
			if ((s.gconcLast || on(s, "might")) && has(s, "eof") && adr >= gearNeed("eof") && (on(s, "tsunamiCrit") || on(s, "instability") || adr >= 60)) {
				return withRc(Object.assign(out, { pick: "eof", why: "W5", hint: "Sun: Boosted Legatus EoF" }));
			}
			// Tumeken's Resplendence priority: push Asphyxiate early after Sun + Tsunami + FSoA spec to trigger 9s Channelled Might
			if (has(s, "asphyxiate") && adr >= NEED.asphyxiate) {
				return withRc(Object.assign(out, { pick: "asphyxiate", why: "W4", hint: "Sun: Asphyxiate (Tumeken)" }));
			}
			if (has(s, "omnipower") && adr >= NEED.omnipower) {
				return withRc(Object.assign(out, { pick: "omnipower", why: "W4", hint: "Sun: Omnipower" }));
			}
			if (has(s, "wild_magic") && adr >= NEED.wild_magic) {
				return withRc(Object.assign(out, { pick: "wild_magic", why: "W4", hint: "Sun: Wild Magic" }));
			}
			if (has(s, "eof") && adr >= gearNeed("eof")) {
				return withRc(Object.assign(out, { pick: "eof", why: "W4", hint: "Sun: Legatus EoF" }));
			}
		}

		// W6: Never leave GConc idle more than 1 GCD.
		if (has(s, "greater_concentrated_blast") && typeof s.gconcReadyFor === "number" && s.gconcReadyFor > GCD && !s.gconcLast) {
			return withRc(Object.assign(out, { pick: "greater_concentrated_blast", why: "W6" }));
		}

		// W5: Pair Wild Magic / Omnipower with GConc crit or Channelled Might (unless saving/building for Sunshine).
		if (!buildingForSun && (s.gconcLast || on(s, "might"))) {
			if (has(s, "omnipower") && adr >= NEED.omnipower && !(typeof sunCd === "number" && sunCd > 0 && sunCd <= ARRIVE_S)) {
				return withRc(Object.assign(out, { pick: "omnipower", why: "W5" }));
			}
			if (has(s, "wild_magic") && adr >= NEED.wild_magic && !(typeof sunCd === "number" && sunCd > 0 && sunCd <= ARRIVE_S && adr - NEED.wild_magic + GAIN * Math.floor(sunCd / GCD) < FULL)) {
				return withRc(Object.assign(out, { pick: "wild_magic", why: "W5" }));
			}
		}

		// W7: Dragon Breath right after Combust (outside Sunshine).
		if (!inSun && s.combustLast && has(s, "dragon_breath")) {
			out.pick = "dragon_breath";
			out.why = "W7";
		}

		// W3: Arrive full in the 10 s before Sunshine (or NI) comes off cooldown.
		const soon = [sunCd, niCd].filter((x) => typeof x === "number" && x > 0 && x <= ARRIVE_S);
		if (!inSun && soon.length) {
			const t = Math.min(...soon), gain = GAIN * (inNi ? 2 : 1) * Math.floor(t / GCD);
			for (const id of SPENDERS) {
				const need = id === "tsunami" ? tsunamiNeed : ((id === "wspec" || id === "eof" ? gearNeed(id) : NEED[id]) || 0);
				if (adr - need + gain < FULL && !out.exclude.includes(id)) { out.exclude.push(id); }
			}
			if (!out.why) { out.why = "W3"; }
			out.hint = (typeof niCd === "number" && niCd <= t + 0.5 && has(s, "natural_instinct")) || (niCd === 0)
				? `NI → Sunshine in ${Math.round(t)} s`
				: `Sunshine in ${Math.round(t)} s`;
		}

		// W8: Overflow guard at full bar when Sunshine is NOT ready and NOT coming soon.
		if (!out.pick && adr >= FULL && !soon.length && !inSun) {
			for (const id of ["greater_sunshine", "tsunami", "wspec", "asphyxiate", "omnipower", "wild_magic", "eof"]) {
				if (has(s, id) && !out.exclude.includes(id) && (id !== "tsunami" || adr >= tsunamiNeed)) {
					return withRc(Object.assign(out, { pick: id, why: out.why || "W8" }));
				}
			}
		}

		return withRc(out);
	};

	// Generalized 30s burst-window planner across Magic, Ranged, and Melee.
	CR.windowLayer = function (style, s) {
		if (style === "magic") { return CR.magicLayer(s); }
		const out = { pick: null, exclude: [], why: null, hint: null, rc: null };
		const adr = Number(s.adr) || 0, cd = s.cd || {};
		const inNi = on(s, "ni");

		if (style === "ranged") {
			const inDs = on(s, "ds");
			const dsCd = cd.ds;
			const niCd = cd.ni;
			if (!inDs && adr >= FULL) {
				if (!inNi && has(s, "natural_instinct") && has(s, "greater_deaths_swiftness")) {
					return Object.assign(out, { pick: "natural_instinct", why: "W1", hint: "NI → Death's Swiftness" });
				}
				if (has(s, "greater_deaths_swiftness")) {
					return Object.assign(out, { pick: "greater_deaths_swiftness", why: "W1b", hint: "Death's Swiftness" });
				}
			}
			if (inNi && !inDs && has(s, "greater_deaths_swiftness") && adr < FULL) {
				for (const id of ["deadshot", "snap_shot", "rapid_fire", "wspec", "eof", "imbue_shadows", "natural_instinct"]) { out.exclude.push(id); }
				out.why = "W3";
				out.hint = "NI → build for Death's Swiftness";
				return out;
			}
			// W_BUILD (pre-DS): DS ready off CD and bar < 94% -> builders only so spenders never delay DS
			if (!inDs && has(s, "greater_deaths_swiftness") && adr < FULL) {
				for (const id of ["deadshot", "snap_shot", "rapid_fire", "wspec", "eof", "imbue_shadows", "natural_instinct"]) { out.exclude.push(id); }
				out.why = "W_BUILD";
				out.hint = "Build adren → Death's Swiftness";
				return out;
			}
			if (has(s, "natural_instinct") && !inNi && typeof dsCd === "number" && dsCd > HOLD_NI_S) {
				if (!(typeof niCd === "number" && dsCd > 60 + HOLD_NI_S)) { out.exclude.push("natural_instinct"); out.why = "W2"; }
			}
			if (inDs) {
				if (has(s, "imbue_shadows") && adr >= 40) { return Object.assign(out, { pick: "imbue_shadows", why: "W4", hint: "DS: Imbue Shadows" }); }
				if (has(s, "wspec") && adr >= 30 && !on(s, "bbf")) { return Object.assign(out, { pick: "wspec", why: "W4", hint: "DS: BoLG Spec" }); }
				if (has(s, "deadshot") && adr >= 60) { return Object.assign(out, { pick: "deadshot", why: "W4", hint: "DS: Deadshot" }); }
				if (has(s, "galeshot") && has(s, "rapid_fire") && adr >= 25) { return Object.assign(out, { pick: "galeshot", why: "W4", hint: "DS: Galeshot → Rapid Fire" }); }
				for (const [id, need] of [["rapid_fire", 25], ["snap_shot", 25], ["greater_ricochet", 0], ["shadow_tendrils", 0], ["eof", 30]]) {
					if (has(s, id) && adr >= need) { return Object.assign(out, { pick: id, why: "W4", hint: "DS burst window" }); }
				}
			}
			const dsSoon = typeof dsCd === "number" && dsCd > 0 && dsCd <= ARRIVE_S;
			if (!inDs && dsSoon) {
				const gain = GAIN * (inNi ? 2 : 1) * Math.floor(dsCd / GCD);
				for (const id of ["deadshot", "snap_shot", "rapid_fire", "wspec", "eof", "imbue_shadows"]) {
					if (adr - (NEED[id] || 30) + gain < FULL) { out.exclude.push(id); }
				}
				out.why = "W3";
				out.hint = `Death's Swiftness in ${Math.round(dsCd)} s`;
			}
			if (!out.pick && adr >= FULL && !dsSoon && !inDs) {
				for (const [id, need] of [["deadshot", 60], ["rapid_fire", 25], ["snap_shot", 25], ["wspec", 30], ["eof", 30]]) {
					if (has(s, id) && !out.exclude.includes(id) && adr >= need) { return Object.assign(out, { pick: id, why: out.why || "W8" }); }
				}
			}
			return out;
		}

		if (style === "melee") {
			const inZerk = on(s, "berserk");
			const zerkCd = cd.berserk;
			const niCd = cd.ni;
			if (!inZerk && adr >= FULL) {
				if (!inNi && has(s, "natural_instinct") && has(s, "berserk")) {
					return Object.assign(out, { pick: "natural_instinct", why: "W1", hint: "NI → Berserk" });
				}
				if (has(s, "berserk")) {
					return Object.assign(out, { pick: "berserk", why: "W1b", hint: "Berserk" });
				}
			}
			if (inNi && !inZerk && has(s, "berserk") && adr < FULL) {
				for (const id of ["overpower", "meteor_strike", "hurricane", "greater_flurry", "assault", "wspec", "eof", "natural_instinct"]) { out.exclude.push(id); }
				out.why = "W3";
				out.hint = "NI → build for Berserk";
				return out;
			}
			// W_BUILD (pre-Zerk): Berserk ready off CD and bar < 94% -> builders only so spenders never delay Berserk
			if (!inZerk && has(s, "berserk") && adr < FULL) {
				for (const id of ["overpower", "meteor_strike", "hurricane", "greater_flurry", "assault", "wspec", "eof", "natural_instinct"]) { out.exclude.push(id); }
				out.why = "W_BUILD";
				out.hint = "Build adren → Berserk";
				return out;
			}
			if (has(s, "natural_instinct") && !inNi && typeof zerkCd === "number" && zerkCd > HOLD_NI_S) {
				if (!(typeof niCd === "number" && zerkCd > 60 + HOLD_NI_S)) { out.exclude.push("natural_instinct"); out.why = "W2"; }
			}
			if (inZerk) {
				// Bleeds (Dismember) are NOT boosted by Berserk in RS3
				out.exclude.push("dismember");
				if (has(s, "chaos_roar") && ((has(s, "overpower") && adr >= 60) || (has(s, "wspec") && adr >= 30) || (has(s, "eof") && adr >= 50))) {
					return Object.assign(out, { pick: "chaos_roar", why: "W4", hint: "Zerk: Chaos Roar → Big Hit" });
				}
				for (const [id, need] of [["overpower", 60], ["wspec", 30], ["hurricane", 25], ["greater_flurry", 25], ["assault", 25], ["greater_fury", 0]]) {
					if (has(s, id) && adr >= need) {
						return Object.assign(out, { pick: id, why: "W4", hint: "Zerk burst window" });
					}
				}
			}
			const zerkSoon = typeof zerkCd === "number" && zerkCd > 0 && zerkCd <= ARRIVE_S;
			if (!inZerk && zerkSoon) {
				const gain = GAIN * (inNi ? 2 : 1) * Math.floor(zerkCd / GCD);
				for (const id of ["overpower", "meteor_strike", "hurricane", "greater_flurry", "assault", "wspec", "eof"]) {
					if (adr - (NEED[id] || 30) + gain < FULL) { out.exclude.push(id); }
				}
				out.why = "W3";
				out.hint = `Berserk in ${Math.round(zerkCd)} s`;
			}
			// Outside Berserk with Zerk on CD (> 10 s): Greater Flurry shaves 1.2 s/hit off Berserk CD
			if (!inZerk && !zerkSoon && typeof zerkCd === "number" && zerkCd > ARRIVE_S && has(s, "greater_flurry") && adr >= 25) {
				return Object.assign(out, { pick: "greater_flurry", why: "W4", hint: "Greater Flurry (Zerk CD)" });
			}
			if (!out.pick && adr >= FULL && !zerkSoon && !inZerk) {
				for (const [id, need] of [["meteor_strike", 60], ["overpower", 60], ["wspec", 30], ["eof", 50], ["hurricane", 25]]) {
					if (has(s, id) && !out.exclude.includes(id) && adr >= need) { return Object.assign(out, { pick: id, why: out.why || "W8" }); }
				}
			}
			return out;
		}
		return out;
	};

	CR.magicLayer.BUILDERS = BUILDERS;
	CR.magicLayer.SPENDERS = SPENDERS;
})();
