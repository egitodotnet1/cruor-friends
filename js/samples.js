"use strict";
// samples.js - three rotations to start from (his own, with his OK), one in each way of typing. They are ordinary rotations: edit or
// delete them. Each says the gear it assumes; without that gear, change the steps.
window.CR = window.CR || {};
CR.SAMPLES = [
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
		name: "Sample - Magic: core",
		how: "Combat Recorder way",
		note: "Abilities only: no special gear.",
		note_pt: "Só habilidades: nenhum equipamento especial.",
		text: "gsunshine -> gconc -> dbreath -> gchain -> omnipower -> gconc -> wildmagic -> gsonic -> gconc -> asphyx -> combust -> gconc",
	},
];
// Put the samples in once (a player who deleted them does not get them back on the next start). "Bring the samples back" (force) adds
// only the ones that are missing: a sample the player edited is theirs and is never overwritten.
CR.loadSamples = function (force) {
	const st = CR.store;
	if (st.data.samples && !force) { return 0; }
	let n = 0;
	for (const s of CR.SAMPLES) {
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
	st.data.samples = 1;
	st.save();
	return n;
};
