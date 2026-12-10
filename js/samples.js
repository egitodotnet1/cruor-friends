"use strict";
// samples.js - three rotations to start from (his own, with his OK), one in each way of typing. They are ordinary rotations: edit or
// delete them. Each says the gear it assumes; without that gear, change the steps.
window.CR = window.CR || {};
CR.SAMPLES = [
	{
		name: "Xuxa - Magic",
		how: "Rotation Master way",
		note: "Xuxa's magic rotation from CRUOR (key C, magic). Assumes Xuxa's gear, including the Fractured Staff of Armadyl special in step 3. No such gear? Edit the steps.",
		note_pt: "Rotação de magia da Xuxa no CRUOR (tecla C, magia). Pressupõe o equipamento da Xuxa, incluindo o especial do Fractured Staff of Armadyl no passo 3. Sem esse equipamento? Edite os passos.",
		text: "{Xuxa - Magic} [C Magic] :tsunami: > :gconc: > :item_51772: :spec: > :omnipowerigneous: > :wm: > :asphyx:",
	},
	{
		name: "Xuxa - all CRUOR rotations",
		how: "Rotation Master way",
		note: "Every rotation and combo Xuxa has in CRUOR (14 parts: ranged, melee, magic, specials). Pick a part. Assumes Xuxa's gear.",
		note_pt: "Todas as rotações e combos da Xuxa no CRUOR (14 partes: à distância, corpo a corpo, magia, especiais). Escolha uma parte. Pressupõe o equipamento da Xuxa.",
		text: "{Xuxa - all CRUOR rotations} [Key minus Dark bow] :item_52299: > :piercing_shot: > :grico: > :piercing_shot: > :gdeathsswift: > :item_53055: > :item_48951: > :item_49419: > :imbue_shadows: > :item_53338: :spec: > :item_47470: :eofspec: > :galeshot: > :item_49419: > :adrenrenewal: > :rapid: > :deadshot: > :item_59943: :eofspec: > :item_11235: :eofspec: > :grico: > :item_11235: :eofspec: > :snipe: > :shadowtend: > :item_49419: [Fn minus 1 Berserk] basics x8 > :item_48951: > :meteor_strike: > :item_52511: :spec: > :adaptive_strike: > basics x4 > :berserk: > :gbarge: > :overpower: > :item_52053: :item_52057: > :gflurry: > :item_52511: > :chaos_roar: > :cane: > :rend: > :overpower: > :item_59921: :eofspec: > :item_52053: :item_52057: > :gflurry: > :item_52511: > :overpower: > :assault: > :cane: > :overpower: [Fn minus 2 Cooldown] basics x16 > :item_1377: > :item_1377: :spec: > :item_52511: > basics x6 > :meteor_strike: > basics x10 [Fn minus 3 Berserk 2] basics x4 > :berserk: > :gbarge: > :overpower: > :item_52053: :item_52057: > :gflurry: > :item_52511: > :chaos_roar: > :cane: > :rend: > :overpower: > :item_52511: :spec: > :assault: > :gfury: > :overpower: > basic > :item_52053: :item_52057: > :gflurry: > :item_52511: > :rend: > :overpower: > :cane: [Fn minus 4 Berserk again] basics x8 > :item_48951: > :meteor_strike: > :adaptive_strike: > basics x4 > :berserk: > :gbarge: > :overpower: > :item_52053: :item_52057: > :gflurry: > :item_52511: > :chaos_roar: > :item_52511: :spec: > :rend: > :overpower: > :item_59921: :eofspec: > :item_52053: :item_52057: > :gflurry: > :item_52511: > :overpower: > :assault: > :cane: > :overpower: [C Magic] :tsunami: > :gconc: > :item_51772: :spec: > :omnipowerigneous: > :wm: > :asphyx: [Fn 0 Melee window] :item_52053: :item_52057: > :gbarge: > :gflurry: > :item_52053: :spec: > :item_52511: > :chaos_roar: > :item_52511: :spec: > :rend: > :assault: > :item_53338: [Fn 7 Leng camp 30s] :item_52053: :item_52057: > basics x8 > :item_48951: > :meteor_strike: > :adaptive_strike: > basics x4 > :berserk: > :gbarge: > :overpower: > :gflurry: > :item_52053: :spec: > :rend: > :overpower: > :item_59921: :eofspec: > :assault: > :chaos_roar: > :item_52511: > :item_52511: :spec: > :cane: > :item_52053: :item_52057: > :overpower: [Key 8 EZK window] :gbarge: > :item_52511: > :chaos_roar: > :item_52511: :spec: > :item_53338: [Key 5 ECB and Gloomfire] :item_47470: :eofspec: > :item_59943: :eofspec: [Key 6 Gloomfire special] :item_59943: :eofspec: [Key equals Smoke Cloud] :smokecloud: > :item_53338: > :item_48951: [Fn 8 Statius] :item_52053: :eofspec: > :item_53338: [Fn 9 Deathspore builder] :item_52299: > :grico: > basics x14",
	},
	{
		name: "Sample - Ranged: dark bow opener",
		how: "Rotation Master way",
		note: "Assumes: Bow of the Last Guardian; Eldritch crossbow, Gloomfire bow and Dark bow specials in Essence of Finality necklaces; Deathspore and Ful arrows. No such gear? Edit the steps.",
		note_pt: "Pressupõe: Bow of the Last Guardian; especiais de Eldritch crossbow, Gloomfire bow e Dark bow em colares Essence of Finality; flechas Deathspore e Ful. Sem esse equipamento? Edite os passos.",
		text: "{Sample - Ranged: dark bow opener} [Opener] :item_52299: > :piercing_shot: > :grico: > :piercing_shot: > :gdeathsswift: > :item_53055: > :item_48951: > :item_49419: > :imbue_shadows: > :item_53338: :spec: > :item_47470: :eofspec: > :galeshot: > :item_49419: > :adrenrenewal: > :rapid: > :deadshot: > :item_59943: :eofspec: > :item_11235: :eofspec: > :grico: > :item_11235: :eofspec: > :snipe: > :shadowtend: > :item_49419:",
	},
	{
		name: "Sample - Melee: Leng camp, 30 s",
		how: "plain names",
		note: "Assumes: Dark Shard and Sliver of Leng, Ek-ZekKil, and the Varanus special in an Essence of Finality necklace. No such gear? Edit the steps.",
		note_pt: "Pressupõe: Dark Shard e Sliver of Leng, Ek-ZekKil e o especial Varanus em um colar Essence of Finality. Sem esse equipamento? Edite os passos.",
		words: ["Lengs", "EZK", "Vulnerability bomb"],
		text: "Lengs > basics x8 > Vulnerability bomb > Meteor Strike > Adaptive Strike > basics x4 > Berserk > Greater Barge > Overpower > Greater Flurry > Leng special > Rend > Overpower > Varanus special (necklace) > Assault > Chaos Roar > EZK > EZK special > Hurricane > Lengs > Overpower",
	},
	{
		name: "Sample - Magic: Felca Tumeken 1-min (-)",
		how: "plain names",
		note: "Matches CRUOR bare '-' on the 'felca' profile: Tumeken's Resplendence, FSoA spec, Runic Charge, and worn Legatus EoF.",
		note_pt: "Igual ao '-' do CRUOR no perfil 'felca': Tumeken's Resplendence, especial do FSoA, Runic Charge e Legatus EoF.",
		text: "Greater Sunshine > Runic Charge > Greater Sonic Wave > Greater Concentrated Blast > Dragon Breath > Tsunami > FSoA special > Asphyxiate > Wild Magic > Greater Concentrated Blast > Omnipower > Wild Magic > Legatus EoF > Greater Concentrated Blast > Dragon Breath > Wild Magic > Greater Concentrated Blast > Asphyxiate > Runic Charge > Greater Concentrated Blast > Wild Magic > Combust > Greater Concentrated Blast > Wild Magic > Dragon Breath > Greater Concentrated Blast > Greater Sonic Wave > Wild Magic > Asphyxiate > Greater Concentrated Blast > Combust > Dragon Breath",
	},
	{
		// 0.4.9: his picture "Example (1 minute)", 12-08 = the PvME endgame rotation (FSoA, Tumeken's Resplendence), with the Roar of Awakening
		// wand special swapped for his Legatus special in the Essence of Finality (Shift+S). "RC + GSonic" and "RC + GConc" are written as two
		// steps (Runic Charge is off the global cooldown). Predict runs this in a loop on Felca (look.predictRot "auto").
		name: "Sample - Magic: Felca endgame 1-min (loop)",
		how: "plain names",
		since: 3,
		note: "PvME endgame (FSoA, Tumeken's Resplendence) with the Legatus special in the EoF in place of the Roar of Awakening special. Smoke Tendrils is a 5-tick channel. Loops back to Greater Sunshine.",
		note_pt: "Endgame do PvME (FSoA, Tumeken's Resplendence) com o especial Legatus no EoF no lugar do especial Roar of Awakening. Smoke Tendrils canaliza 5 ticks. Volta ao Greater Sunshine.",
		text: "Greater Sunshine > Runic Charge > Greater Sonic Wave > Greater Concentrated Blast > Dragon Breath > Tsunami > FSoA special > Asphyxiate > Wild Magic > Smoke Tendrils > Greater Concentrated Blast > Omnipower > Wild Magic > Legatus EoF > Greater Concentrated Blast > Wild Magic > Asphyxiate > Runic Charge > Greater Concentrated Blast > Wild Magic > Combust > Greater Concentrated Blast > Wild Magic > Dragon Breath > Greater Concentrated Blast > Greater Sonic Wave > Wild Magic > Asphyxiate > Greater Concentrated Blast > Combust > Dragon Breath",
	},
	{
		// 0.4.21: his picture of 12-10 (his ranged dark bow loop, "use that rotation i've attached"), read icon by icon against Glacies' own
		// icon pictures. The picture starts at GDS with 12 Deathspore stacks; written here from the builder (Deathspore arrows + Piercing >
		// Greater Ricochet > Piercing) so a cold start builds its stacks first, and Rapid Fire leads back into the builder. Predict runs
		// this in a loop on ranged (look.predictRot "auto"), as it runs the endgame loop on magic.
		name: "Sample - Ranged: dark bow loop",
		how: "Rotation Master way",
		since: 4,
		note: "Same gear as the dark bow opener: BoLG; Eldritch crossbow, Gloomfire bow and Dark bow specials in Essence of Finality necklaces; Deathspore and Ful arrows. Loops from Rapid Fire back to the Deathspore builder.",
		note_pt: "Mesmo equipamento do dark bow opener: BoLG; especiais de Eldritch crossbow, Gloomfire bow e Dark bow em colares Essence of Finality; flechas Deathspore e Ful. Volta do Rapid Fire ao construtor de Deathspore.",
		text: "{Sample - Ranged: dark bow loop} [Rotation] :item_52299: :piercing_shot: > :grico: > :piercing_shot: > :gdeathsswift: > :imbue_shadows: > :item_53338: :spec: > :item_47470: :eofspec: > :item_53055: :galeshot: > :rapid: > :deadshot: > :item_59943: :eofspec: > :grico: > :item_11235: :eofspec: > :snapshot: > :item_47470: :eofspec: > :snipe: > :shadowtend: > :galeshot: > :rapid: > :snapshot: > :grico: > :piercing_shot: > :item_47470: :eofspec: > :piercing_shot: > :rangedbasic: > :piercing_shot: > :grico: > :galeshot: > :rapid:",
	},
];
CR.SAMPLES_LEVEL = 4;
// Put the samples in once (a player who deleted them does not get them back on the next start). "Bring the samples back" (force) adds
// only the ones that are missing: a sample the player edited is theirs and is never overwritten.
CR.loadSamples = function (force) {
	const st = CR.store;
	const had = Number(st.data.samples) || 0;
	if (had >= CR.SAMPLES_LEVEL && !force) { return 0; }
	let n = 0;
	for (const s of CR.SAMPLES) {
		// 0.4.9: an upgrade adds only the samples newer than the level it had (one the player deleted earlier stays deleted)
		if (!force && had > 0 && (s.since || 2) <= had) { continue; }
		(s.words || []).forEach((w) => { st.data.words[CR.norm(w)] = "note"; });
		const c = CR.parseRotation(s.text, { words: st.data.words, name: s.name });
		c.set = s.name;
		if (c.parts.length === 1) { c.parts[0].name = c.parts[0].name === "Opener" ? "Opener" : "Rotation"; }
		c.note = s.note; c.note_pt = s.note_pt;
		if (!st.data.combos[s.name]) {
			st.data.order.push(s.name);
			st.data.combos[s.name] = { set: s.name, note: s.note, note_pt: s.note_pt, parts: c.parts };
			n++;
		}
	}
	st.data.samples = Math.max(had, CR.SAMPLES_LEVEL);
	st.save();
	return n;
};
