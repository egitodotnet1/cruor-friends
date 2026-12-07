"use strict";
// i18n.js - the menu's own words in English and Portuguese. The English text is the key. Ability NAMES are not translated here: a
// Portuguese ability name is only ever one read on a real Portuguese client (abilities.js).
(function () {
	const CR = (window.CR = window.CR || {});
	CR.VERSION = "0.3.0";
	const PT = {
		"Predict": "Previsão", "predict: waiting for a fight": "previsão: esperando uma luta",
		"with no rotation followed, frame my best next ability": "sem rotação seguida, marcar minha melhor próxima habilidade",
		"Gold = the best ability ready now on your bar; purple = the other choice when the gold one is an ultimate. A rotation you follow always comes first.":
			"Dourado = a melhor habilidade pronta agora na sua barra; roxo = a outra escolha quando a dourada é uma suprema. Uma rotação que você segue sempre vem primeiro.",
		"adrenaline {0}%": "adrenalina {0}%", "adrenaline 100+%": "adrenalina 100+%", "adrenaline not found": "adrenalina não encontrada",
		"Predict ON": "Previsão LIGADA", "Predict OFF": "Previsão DESLIGADA",
		"Hotkey: Alt+1 with the mouse over one of your marked bars switches predict on or off.":
			"Atalho: Alt+1 com o mouse sobre uma das suas barras marcadas liga ou desliga a previsão.",
		"predict: cannot find your action bar on screen (is it hidden or covered?)": "previsão: não encontro sua barra de ação na tela (está escondida ou coberta?)",
		"predict: your marked bars are not where the action bar is; reading the one found on screen": "previsão: suas barras marcadas não estão onde está a barra de ação; lendo a que achei na tela",
		"{0} of {1} slots on your bar are not known: take its picture again out of combat (My bars)": "{0} de {1} espaços da sua barra não são conhecidos: tire a foto dela de novo fora de combate (Minhas barras)",
		"Play": "Jogar", "Rotations": "Rotações", "My bars": "Minhas barras", "Look": "Visual", "Help": "Ajuda",
		"All": "Todas", "Magic": "Magia", "Ranged": "Distância", "Melee": "Corpo a corpo", "Other": "Outras", "Mine": "Minhas",
		"standing by": "aguardando", "open this page inside Alt1": "abra esta página dentro do Alt1", "mark your action bar (My bars)": "marque sua barra de ação (Minhas barras)",
		"no rotation running": "nenhuma rotação em andamento", "first": "antes",
		"reads the screen and draws on it; presses nothing": "lê a tela e desenha sobre ela; não aperta nada",
		"Alt1 found": "Alt1 encontrado", "Not inside Alt1: open this page as an Alt1 app": "Fora do Alt1: abra esta página como um app do Alt1",
		"Game window found ({0} x {1})": "Janela do jogo encontrada ({0} x {1})", "Game window not found: is RuneScape open?": "Janela do jogo não encontrada: o RuneScape está aberto?",
		"May look at the game": "Pode olhar o jogo", "May not look at the game: allow \"pixel\" for Cruor in Alt1's settings": "Não pode olhar o jogo: permita \"pixel\" para o Cruor nas configurações do Alt1",
		"May draw on the game": "Pode desenhar sobre o jogo", "May not draw on the game: allow \"overlay\" for Cruor in Alt1's settings": "Não pode desenhar sobre o jogo: permita \"overlay\" para o Cruor nas configurações do Alt1",
		"{0} bar(s) marked, {1} abilities set": "{0} barra(s) marcada(s), {1} habilidades definidas", "No bar marked yet: go to My bars": "Nenhuma barra marcada ainda: vá em Minhas barras",
		"Seeing your bar; {0} press(es) seen": "Vendo sua barra; {0} aperto(s) visto(s)", "last {0} s ago": "último há {0} s",
		"Cannot see your bar right now (game minimised or covered?)": "Não consigo ver sua barra agora (jogo minimizado ou coberto?)",
		"Alt1's picture of your bar is black. In Alt1's settings, try another capture mode.": "A imagem que o Alt1 tem da sua barra est\u00e1 preta. Nas configura\u00e7\u00f5es do Alt1, tente outro modo de captura.",
		"Mark your action bar first (My bars): Cruor follows you by watching it.": "Marque sua barra de a\u00e7\u00e3o primeiro (Minhas barras): o Cruor segue voc\u00ea olhando para ela.",
		"Your changes could not be saved (Alt1's storage is full or switched off).": "Suas mudan\u00e7as n\u00e3o puderam ser salvas (o armazenamento do Alt1 est\u00e1 cheio ou desligado).",
		"Cruor could not read that picture. Take a new picture and try again.": "O Cruor n\u00e3o conseguiu ler essa foto. Tire outra foto e tente de novo.",
		"Your own words": "Suas pr\u00f3prias palavras",
		"What you told Cruor about words it did not know. Remove one to be asked again.": "O que voc\u00ea disse ao Cruor sobre palavras que ele n\u00e3o conhecia. Remova uma para ser perguntado de novo.",
		"abilities:": "habilidades:", "swaps and notes:": "trocas e notas:",
		"Follow a rotation": "Seguir uma rotação", "No rotation yet. Make one in the Rotations tab.": "Nenhuma rotação ainda. Crie uma na aba Rotações.",
		"from": "a partir de", "Stop": "Parar", "Follow": "Seguir", "Restart": "Reiniciar", "Back to the first step": "Voltar ao primeiro passo",
		"One step back": "Um passo atrás", "Skip one step": "Pular um passo", "It moves on as you press each step.": "Avança conforme você aperta cada passo.",
		"This part has no presses in it.": "Esta parte não tem nenhum aperto.",
		"Not on your bars (no mark on the bar for these, the strip still shows them): {0}": "Fora das suas barras (sem marca na barra para estas; a faixa ainda mostra): {0}",
		"Check": "Verificação", "When it runs": "Durante o uso", "start over when the rotation ends": "recomeçar quando a rotação terminar",
		"back to step 1 after": "voltar ao passo 1 após", "s without a press (0 = never)": "s sem apertar nada (0 = nunca)",
		"Needs the game's cooldown numbers on the action bar switched on, and the bar not covered by another window.": "Precisa dos números de recarga do jogo ligados na barra de ação, e da barra sem outra janela por cima.",
		"basic abilities": "habilidades básicas", "basic": "básica", "not understood: see below": "não entendido: veja abaixo", "swap or do this first": "troque ou faça isto antes",
		"Part": "Parte", "(no rotation yet)": "(nenhuma rotação ainda)", "New": "Nova", "My rotation": "Minha rotação", "Copy": "Copiar", "Delete": "Apagar", "Name": "Nome",
		"add at the end": "adicionar no fim", "part name": "nome da parte", "presses": "apertos", "move this part up": "subir esta parte", "move this part down": "descer esta parte",
		"delete this part": "apagar esta parte", "+ part": "+ parte", "click a tile to change it; new tiles go after it": "clique em um bloco para mudar; novos blocos entram depois dele",
		"move left": "mover para a esquerda", "move right": "mover para a direita", "Remove": "Remover", "Add a step": "Adicionar um passo", "find an ability": "procurar uma habilidade",
		"Basics": "Básicas", "a basic ability (use + to make it a few in a row)": "uma habilidade básica (use + para várias seguidas)",
		"weapon, necklace or note": "arma, colar ou nota", "Weapon special": "Especial da arma", "the weapon's special attack": "o ataque especial da arma",
		"Necklace special": "Especial do colar", "a special stored in an Essence of Finality necklace": "um especial guardado em um colar Essence of Finality",
		"Swap / note": "Troca / nota", "something to swap or do before the next press": "algo para trocar ou fazer antes do próximo aperto",
		"Share box": "Caixa de compartilhar",
		"Paste a rotation in any of three ways: plain names (Greater Sunshine, gconc, wild magic x2), Combat Recorder text (a + b -> c), or a Rotation Master line ({Set} [Part] :gconc: > :dbreath:).":
			"Cole uma rotação de três jeitos: nomes simples (Greater Sunshine, gconc, wild magic x2), texto do Combat Recorder (a + b -> c) ou uma linha do Rotation Master ({Set} [Part] :gconc: > :dbreath:).",
		"Import": "Importar", "as a new rotation": "como uma rotação nova", "Add to this rotation": "Adicionar a esta rotação", "as more parts of the rotation shown above": "como mais partes da rotação acima",
		"Export rotation": "Exportar rotação", "The whole rotation is in the box: select it and copy.": "A rotação inteira está na caixa: selecione e copie.",
		"Export part": "Exportar parte", "This part is in the box: select it and copy.": "Esta parte está na caixa: selecione e copie.", "Clear": "Limpar", "Read as: ": "Lido como: ",
		"Not understood. Each stays in the rotation as a note until you say what it is:": "Não entendido. Cada um fica na rotação como nota até você dizer o que é:",
		"an ability I press": "uma habilidade que eu aperto", "Cruor learns the name; set it on a slot in My bars to get its mark": "O Cruor aprende o nome; coloque em um espaço em Minhas barras para ter a marca",
		"a swap or a note": "uma troca ou nota", "Your own abilities appear here (My bars, or an unknown word marked as an ability).": "Suas próprias habilidades aparecem aqui (Minhas barras, ou uma palavra desconhecida marcada como habilidade).",
		"Nothing found.": "Nada encontrado.", "No steps found in that text.": "Nenhum passo encontrado nesse texto.",
		"Imported: {0} part(s), {1} presses.": "Importado: {0} parte(s), {1} apertos.", "{0} word(s) not understood, see below.": "{0} palavra(s) não entendida(s), veja abaixo.",
		"Could not take a picture: is the game open, and may Cruor look at it (pixel permission)?": "Não consegui tirar a foto: o jogo está aberto e o Cruor pode olhar (permissão pixel)?",
		"Reading your bar...": "Lendo sua barra...",
		"That looks like a vertical bar. This version reads bars that run left to right.": "Parece uma barra vertical. Esta versão lê barras da esquerda para a direita.",
		"Those two clicks do not make a bar with {0} slots. Try again: the middle of the first icon, then the middle of the last.": "Esses dois cliques não formam uma barra de {0} espaços. Tente de novo: o meio do primeiro ícone, depois o meio do último.",
		"Bar": "Barra",
		"Found {0} slots; {1} abilities recognised. Check the boxes sit on the icons, set the rest by hand, then Save.": "Achei {0} espaços; {1} habilidades reconhecidas. Confira se as caixas estão sobre os ícones, defina o resto à mão e Salve.",
		"Cruor could place only a few of these icons, so the boxes may be a pixel or two off: check them. A bar of abilities reads best in a picture taken while nothing is on cooldown.":
			"O Cruor só conseguiu posicionar alguns destes ícones, então as caixas podem estar um ou dois pixels fora: confira. Uma barra de habilidades é lida melhor em uma foto tirada sem nada em recarga.",
		"- nothing, or an item -": "- nada, ou um item -", "Boxes off the icons? Move them:": "Caixas fora dos ícones? Mova:",
		"left": "esquerda", "right": "direita", "up": "cima", "down": "baixo", "closer": "juntar", "slots closer together": "espaços mais juntos", "wider": "afastar",
		"slots further apart": "espaços mais afastados", "smaller": "menor", "bigger": "maior", "Read the slots again": "Ler os espaços de novo",
		"Take a picture of the game to see the boxes on your bar.": "Tire uma foto do jogo para ver as caixas na sua barra.", "Test on screen": "Testar na tela",
		"Cruor may not draw on the game yet (overlay permission).": "O Cruor ainda não pode desenhar sobre o jogo (permissão overlay).",
		"draws thin boxes on your real bar for 4 seconds": "desenha caixas finas na sua barra de verdade por 4 segundos", "Save this bar": "Salvar esta barra", "Cancel": "Cancelar",
		"Set what is on each slot. Orange = Cruor was not sure. The key is only shown under the strip's tiles: type what YOUR key for that slot is.":
			"Defina o que há em cada espaço. Laranja = o Cruor não teve certeza. A tecla só aparece sob os blocos da faixa: digite qual é a SUA tecla desse espaço.",
		"key": "tecla", "An ability Cruor does not know yet?": "Uma habilidade que o Cruor ainda não conhece?", "its name": "o nome dela", "Add": "Adicionar",
		"it then appears in the lists under Mine": "ela passa a aparecer nas listas em Minhas",
		"Saved. Add another bar the same way if your abilities sit on more than one.": "Salvo. Adicione outra barra do mesmo jeito se suas habilidades ficam em mais de uma.",
		"Your action bars": "Suas barras de ação", "{0} slots, {1} abilities set": "{0} espaços, {1} habilidades definidas", "Edit": "Editar",
		"None yet. Cruor needs to know where your action bar is and what is on it. It takes four clicks.": "Nenhuma ainda. O Cruor precisa saber onde está sua barra de ação e o que há nela. São quatro cliques.",
		"Edit bar": "Editar barra", "New bar": "Nova barra", "Add a bar": "Adicionar uma barra", "Take a new picture": "Tirar outra foto", "Take a picture of my game": "Tirar uma foto do meu jogo",
		"slots in the bar": "espaços na barra", "Cruor cannot look at the game here. Open it inside Alt1 and allow \"pixel\".": "O Cruor não consegue olhar o jogo aqui. Abra dentro do Alt1 e permita \"pixel\".",
		"1 of 4. In the picture, click the FIRST slot of your action bar.": "1 de 4. Na foto, clique no PRIMEIRO espaço da sua barra de ação.",
		"2 of 4. Now click the MIDDLE of that first icon.": "2 de 4. Agora clique no MEIO desse primeiro ícone.",
		"3 of 4. In the picture, click the LAST slot of the same bar.": "3 de 4. Na foto, clique no ÚLTIMO espaço da mesma barra.",
		"4 of 4. Now click the MIDDLE of that last icon.": "4 de 4. Agora clique no MEIO desse último ícone.",
		"Wrong spot: back to the picture": "Lugar errado: voltar à foto",
		"Marks on the bar": "Marcas na barra", "frame the next ability on my bar": "moldurar a próxima habilidade na minha barra", "colours": "cores", "Gold": "Dourado",
		"Crimson, gold ticks": "Carmesim, ticks dourados", "Crimson": "Carmesim", "The strip above the bar": "A faixa acima da barra", "show the strip": "mostrar a faixa", "size": "tamanho",
		"move it right": "mover para a direita", "pixels": "pixels", "Show where": "Mostrar onde", "draws the strip's outline on the game for 4 seconds": "desenha o contorno da faixa no jogo por 4 segundos",
		"The strip sits above the left end of your top bar. If it covers something, move it.": "A faixa fica acima da ponta esquerda da sua barra de cima. Se cobrir algo, mova.",
		"If the marks land in the wrong place or size": "Se as marcas caírem no lugar ou tamanho errado", "Windows display scale": "Escala de tela do Windows", "automatic": "automático",
		"Leave on automatic unless \"Test on screen\" draws the boxes away from your icons.": "Deixe em automático, a não ser que \"Testar na tela\" desenhe as caixas longe dos seus ícones.",
		"Language": "Idioma", "Your data": "Seus dados", "Copy everything to the Share box": "Copiar tudo para a Caixa de compartilhar",
		"All your rotations, bars and settings are in the Share box as one text. Keep it somewhere safe.": "Todas as suas rotações, barras e ajustes estão na Caixa de compartilhar como um texto. Guarde em lugar seguro.",
		"Restore from the Share box": "Restaurar da Caixa de compartilhar", "Restored.": "Restaurado.", "That text is not a Cruor backup.": "Esse texto não é um backup do Cruor.",
		"Bring the samples back": "Trazer os exemplos de volta",
		"Three steps": "Três passos",
		"1. My bars: take a picture, click your bar's first and last icon, check what Cruor recognised, Save.": "1. Minhas barras: tire uma foto, clique no primeiro e no último ícone da barra, confira o que o Cruor reconheceu, Salve.",
		"2. Rotations: pick a sample, build one from the pictures, or paste one into the Share box.": "2. Rotações: escolha um exemplo, monte uma com as figuras ou cole uma na Caixa de compartilhar.",
		"3. Play: choose the rotation and press Follow. The frame on your bar is the next press; its three pieces light one per game tick; the strip shows what comes after.":
			"3. Jogar: escolha a rotação e aperte Seguir. A moldura na sua barra é o próximo aperto; suas três peças acendem uma por tick do jogo; a faixa mostra o que vem depois.",
		"What you see": "O que você vê",
		"A frame with three pieces on top = your next press, counting the ticks. A closed bright frame = press now. A long tab = the press after, a short tab = the one after that. An ember ring or dot = swap that first. A red chip = you pressed something the rotation did not have next.":
			"Moldura com três peças em cima = seu próximo aperto, contando os ticks. Moldura fechada e brilhante = aperte agora. Aba longa = o aperto seguinte, aba curta = o depois dele. Anel ou ponto laranja = troque aquilo antes. Etiqueta vermelha = você apertou algo que a rotação não tinha em seguida.",
		"What it needs": "Do que precisa",
		"The cooldown numbers shown on the action bar (game settings), the bar visible, and the game not minimised. Shrink this window when you play: only the top card stays.":
			"Os números de recarga visíveis na barra de ação (configurações do jogo), a barra visível e o jogo não minimizado. Encolha esta janela ao jogar: só o cartão de cima fica.",
		"What it does not do": "O que ele não faz",
		"Cruor only looks at the game and draws on top of it. It cannot press keys or click, it does not choose abilities for you (it follows the text you gave it), and it sends nothing over the internet. Alt1 is not made or endorsed by Jagex: using it is your own choice.":
			"O Cruor só olha o jogo e desenha por cima. Não aperta teclas nem clica, não escolhe habilidades por você (segue o texto que você deu) e não envia nada pela internet. O Alt1 não é feito nem endossado pela Jagex: usar é escolha sua.",
		"Ability pictures": "Figuras das habilidades", "Something wrong?": "Algo errado?",
		"Press the button, copy the text and send it to whoever gave you Cruor.": "Aperte o botão, copie o texto e mande para quem te passou o Cruor.", "Make a report": "Gerar relatório",
		"Only {0} looks a second at your bar (the game is drawing few frames, or Alt1's capture is slow): presses can be missed.":
			"Só {0} olhadas por segundo na sua barra (o jogo está desenhando poucos quadros, ou a captura do Alt1 está lenta): apertos podem passar despercebidos.",
		"Copy it": "Copiar", "Copied: paste it in a message.": "Copiado: cole em uma mensagem.",
		"Could not copy by itself: click in the box, Ctrl+A, Ctrl+C.": "Não deu para copiar sozinho: clique na caixa, Ctrl+A, Ctrl+C.",
		"Special attacks: choose \"Weapon Special Attack\" or \"Essence of Finality\" on the slot of that ability itself. Leave weapons, necklaces and other items on \"nothing, or an item\".":
			"Ataques especiais: escolha \"Weapon Special Attack\" ou \"Essence of Finality\" no espaço da própria habilidade. Deixe armas, colares e outros itens em \"nada, ou um item\".",
		"Few abilities on this bar, so its icon size, spacing and left edge were copied from your first bar. Check the boxes with \"Test on screen\".":
			"Poucas habilidades nesta barra: o tamanho dos ícones, o espaçamento e a borda esquerda foram copiados da sua primeira barra. Confira as caixas com \"Testar na tela\".",
	};
	CR.PT = PT;
	CR.t = function (s, ...args) {
		let out = CR.store && CR.store.lang() === "pt" && PT[s] ? PT[s] : s;
		args.forEach((a, i) => { out = out.split(`{${i}}`).join(String(a)); });
		return out;
	};
})();
