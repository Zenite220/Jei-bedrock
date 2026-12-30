"""Texts of the manual and of the "?" help beside the screens, written for this port, in English and Brazilian Portuguese.

build_ui.py draws them and convert_assets.py writes them to the language files. Languages without a text of their own get English.
MANUAL: {category: (English name, Portuguese name, [(id, icon item, [recipes], names, English paragraphs, Portuguese paragraphs)])}
HELP: {screen: (English lines, Portuguese lines)}
"""
R = "modular_router"

MANUAL = {
    "start": ("Start here", "Comece aqui", [
        ("what", R, [], ("What is this?", "O que é isto?"), [
            "This add-on has one machine: the §1Modular Router§r. It moves items by itself: it takes them from chests, sends them to other chests, breaks and places blocks, collects drops, sorts, and more.",
            "Alone it does nothing. What it does depends on the §1modules§r you put inside.",
            "§1Module§r: a job, such as \"pull from this chest\".\n§1Augment§r: goes inside a module and improves only that module.\n§1Upgrade§r: goes in the router and improves everything in it.\n§1Filter§r: tells a module which items to work with."], [
            "Este add-on tem uma máquina: o §1Roteador Modular§r. Ele move itens sozinho: tira de baús, manda para outros baús, quebra e coloca blocos, recolhe itens do chão, separa itens e muito mais.",
            "Sozinho ele não faz nada. O que ele faz depende dos §1módulos§r que você põe dentro.",
            "§1Módulo§r: uma tarefa, como \"puxar deste baú\".\n§1Aprimoramento§r: vai dentro de um módulo e melhora só aquele módulo.\n§1Melhoria§r: vai no roteador e melhora tudo nele.\n§1Filtro§r: diz ao módulo com quais itens trabalhar."]),
        ("first", "sender_module_2", [], ("Your first router", "Seu primeiro roteador"), [
            "Goal: move everything from chest A to chest B.",
            "1. Craft a Modular Router, a Puller Module Mk1 and a Sender Module Mk2.\n2. Place the router right beside chest A.\n3. Hold the Puller and use it in the air. Click the direction of chest A, seen from the router's front. Close the screen.\n4. Hold the Sender, sneak and use it on chest B. A message confirms the target.\n5. Open the router. Put the Puller in the first module slot and the Sender in the second.",
            "Done. Once per second, one item goes from A to B. Speed and Stack Upgrades make it faster."], [
            "Objetivo: levar tudo do baú A para o baú B.",
            "1. Fabrique um Roteador Modular, um Módulo Puxador Mk1 e um Módulo Emissor Mk2.\n2. Coloque o roteador encostado no baú A.\n3. Segure o Puxador e use no ar. Clique na direção do baú A, vista da frente do roteador. Feche a tela.\n4. Segure o Emissor, agache e use no baú B. Uma mensagem confirma o alvo.\n5. Abra o roteador. Ponha o Puxador no primeiro espaço de módulo e o Emissor no segundo.",
            "Pronto. A cada segundo, um item vai de A para B. Melhorias de Velocidade e de Pilha deixam mais rápido."]),
        ("problems", "detector_module", [], ("It does not work?", "Não funciona?"), [
            "§1No direction.§r Most modules do nothing until you choose a direction in their screen.",
            "§1Empty whitelist.§r A whitelist with nothing in it lets nothing through. Switch to blacklist or add items.",
            "§1Buffer blocked.§r The router holds one stack at a time. If an item cannot leave, everything waits.",
            "§1Order.§r Modules run from left to right. Pull first, send after.",
            "§1Redstone.§r Look at the button at the top right of the router.",
            "§1Too far, or not loaded.§r Hold the module: its target is outlined. Far chunks without players do not run.",
            "§1Energy.§r Only energy modules and the Activator's attack mode need it."], [
            "§1Sem direção.§r A maioria dos módulos não faz nada até você escolher uma direção na tela dele.",
            "§1Lista branca vazia.§r Uma lista branca sem nada não deixa passar nada. Mude para lista negra ou ponha itens.",
            "§1Espaço central preso.§r O roteador guarda uma pilha por vez. Se um item não consegue sair, tudo espera.",
            "§1Ordem.§r Os módulos rodam da esquerda para a direita. Primeiro puxar, depois enviar.",
            "§1Redstone.§r Confira o botão no canto de cima, à direita, do roteador.",
            "§1Longe demais, ou não carregado.§r Segure o módulo: o alvo aparece contornado. Áreas distantes, sem jogadores, não funcionam.",
            "§1Energia.§r Só os módulos de energia e o modo de ataque do Ativador precisam dela."])]),
    "router": ("The router", "O roteador", [
        (R, R, [R], ("Modular Router", "Roteador Modular"), [
            "§1Buffer§r: one slot. Every item passes through it. Hoppers, droppers and crafters can fill it and hoppers can empty it. A comparator measures how full it is.",
            "§1Modules§r: nine slots. On each run the router executes them from left to right.",
            "§1Upgrades§r: five slots, for the whole router.",
            "Without Speed Upgrades it runs once per second. When you break it, modules, upgrades and settings stay in the dropped router."], [
            "§1Armazenamento§r: um espaço. Todo item passa por ele. Funis, liberadores e fabricadores podem encher, e funis podem esvaziar. Um comparador mede o quanto está cheio.",
            "§1Módulos§r: nove espaços. A cada ciclo, o roteador executa todos, da esquerda para a direita.",
            "§1Melhorias§r: cinco espaços, valem para o roteador inteiro.",
            "Sem Melhorias de Velocidade, ele roda uma vez por segundo. Ao quebrar, os módulos, as melhorias e os ajustes ficam guardados no roteador que cai."]),
        ("buttons", "speed_upgrade", [], ("Router buttons", "Botões do roteador"), [
            "§1Redstone§r: always run, only without signal, only with signal, never, or once per pulse.",
            "§1Eco Mode§r: if the router has nothing to do for 5 seconds, it runs only every 5 seconds. It goes back to normal with the first item. Good against lag.",
            "§1Configure§r: click it and close the router's screen. A list of the installed modules opens, and you can change one without taking it out.",
            "§1Energy§r: the bar appears with an Energy Upgrade. The arrow beside the buffer chooses whether the item there is charged or drained."], [
            "§1Redstone§r: sempre rodar, só sem sinal, só com sinal, nunca, ou uma vez por pulso.",
            "§1Modo Eco§r: se o roteador ficar 5 segundos sem nada para fazer, passa a rodar só a cada 5 segundos. Volta ao normal com o primeiro item. Bom contra lag.",
            "§1Configurar§r: clique nele e feche a tela do roteador. Abre uma lista com os módulos instalados, e você muda qualquer um sem tirar do lugar.",
            "§1Energia§r: a barra aparece com uma Melhoria de Energia. A seta ao lado do espaço central escolhe se o item ali é carregado ou descarregado."]),
        ("screen", "blank_module", ["blank_module", "blank_upgrade", "augment_core"], ("The module screen", "A tela do módulo"), [
            "Hold a module and use it in the air to open it.",
            "§1Filter§r: nine slots. Click an item of yours, then a slot. It is only a copy: you keep the item.",
            "§1Direction§r: seen from the router's front.",
            "§1Whitelist or blacklist§r: work only with the items in the filter, or with everything except them.",
            "§1Damage, components, tags§r: how exactly an item has to match.",
            "§1T, termination§r: stop the run after this module when it did something, or when it did not.",
            "§1Augments§r: four slots. §1?§r shows help for each part.",
            "The three items below are used to craft modules, upgrades and augments."], [
            "Segure um módulo e use no ar para abrir.",
            "§1Filtro§r: nove espaços. Clique em um item seu e depois em um espaço. É só uma cópia: você não perde o item.",
            "§1Direção§r: vista da frente do roteador.",
            "§1Lista branca ou negra§r: trabalhar só com os itens do filtro, ou com tudo menos eles.",
            "§1Dano, componentes, etiquetas§r: o quanto o item precisa ser igual.",
            "§1T, terminação§r: parar o ciclo depois deste módulo quando ele fez algo, ou quando não fez.",
            "§1Aprimoramentos§r: quatro espaços. O §1?§r mostra ajuda sobre cada parte.",
            "Os três itens abaixo servem para fabricar módulos, melhorias e aprimoramentos."])]),
    "modules": ("Modules", "Módulos", [
        ("sender_1", "sender_module_1", ["sender_module_1"], ("Sender Mk1", "Emissor Mk1"), [
            "Sends items to a container in a straight line, in the direction you choose. Up to 8 blocks, or 16 with Range Up.",
            "Solid blocks in between stop it. Glass, fences and bars do not."], [
            "Envia itens para um recipiente em linha reta, na direção escolhida. Alcança 8 blocos, ou 16 com Mais Alcance.",
            "Blocos sólidos no caminho impedem. Vidro, cercas e grades não."]),
        ("sender_2", "sender_module_2", ["sender_module_2"], ("Sender Mk2", "Emissor Mk2"), [
            "Sends items to one container you pick, even behind walls. Up to 24 blocks, or 48 with Range Up.",
            "Sneak and use it on the container to pick it. Use it on another block to forget it."], [
            "Envia itens para um recipiente que você escolhe, mesmo atrás de paredes. Alcança 24 blocos, ou 48 com Mais Alcance.",
            "Agache e use no recipiente para escolher. Use em outro bloco para esquecer."]),
        ("sender_3", "sender_module_3", ["sender_module_3"], ("Sender Mk3", "Emissor Mk3"), [
            "Like the Mk2, without a distance limit, and also to other dimensions.",
            "The target has to be in a loaded area."], [
            "Como o Mk2, sem limite de distância, e também para outras dimensões.",
            "O alvo precisa estar em uma área carregada."]),
        ("puller_1", "puller_module_1", ["puller_module_1"], ("Puller Mk1", "Puxador Mk1"), [
            "Takes items out of the container next to the router, on the side you choose, into the buffer."], [
            "Tira itens do recipiente encostado no roteador, no lado escolhido, e traz para o espaço central."]),
        ("puller_2", "puller_module_2", ["puller_module_2"], ("Puller Mk2", "Puxador Mk2"), [
            "Takes items from a container up to 12 blocks away, or 24 with Range Up, even behind walls.",
            "Sneak and use it on the container to pick it."], [
            "Tira itens de um recipiente a até 12 blocos, ou 24 com Mais Alcance, mesmo atrás de paredes.",
            "Agache e use no recipiente para escolher."]),
        ("distributor", "distributor_module", ["distributor_module"], ("Distributor", "Distribuidor"), [
            "Works with up to 8 containers at once. Sneak and use it on each one to add it, and again to remove it.",
            "Choose the order: in turns, random, nearest first or furthest first. It can also pull instead of send."], [
            "Trabalha com até 8 recipientes ao mesmo tempo. Agache e use em cada um para adicionar, e de novo para remover.",
            "Escolha a ordem: um de cada vez, ao acaso, o mais perto primeiro ou o mais longe primeiro. Também pode puxar em vez de enviar."]),
        ("dropper", "dropper_module", ["dropper_module"], ("Dropper", "Soltador"), [
            "Drops items on the chosen side, without throwing them. The Pickup Delay Augment makes them wait before anyone can take them."], [
            "Solta itens no lado escolhido, sem arremessar. O Aprimoramento de Atraso de Coleta faz o item esperar antes de poder ser pego."]),
        ("flinger", "flinger_module", ["flinger_module"], ("Flinger", "Arremessador"), [
            "Throws items far away. Set the speed, the height angle and the side angle.",
            "Example: speed 1 and height angle 30 throws about 20 blocks."], [
            "Arremessa itens para longe. Ajuste a velocidade, o ângulo de altura e o ângulo para os lados.",
            "Exemplo: velocidade 1 e ângulo de altura 30 joga a uns 20 blocos."]),
        ("vacuum", "vacuum_module", ["vacuum_module"], ("Vacuum", "Aspirador"), [
            "Collects items lying around the router, up to 6 blocks to each side, or 12 with Range Up.",
            "With a direction chosen, it looks only on that side. With the XP Vacuum Augment it collects experience."], [
            "Recolhe itens do chão em volta do roteador, até 6 blocos para cada lado, ou 12 com Mais Alcance.",
            "Com uma direção escolhida, procura só naquele lado. Com o Aprimoramento Aspirador de XP, recolhe experiência."]),
        ("breaker", "breaker_module", ["breaker_module"], ("Breaker", "Quebrador"), [
            "Breaks the block on the chosen side and keeps what it drops.",
            "The pickaxe used to craft it decides which blocks it can break. Its Silk Touch and Fortune count too.",
            "The filter looks at the dropped item. You can change that to look at the block."], [
            "Quebra o bloco no lado escolhido e guarda o que cair.",
            "A picareta usada na receita decide quais blocos ele consegue quebrar. Toque Suave e Fortuna dela também valem.",
            "O filtro olha para o item que cai. Você pode mudar para olhar o bloco."]),
        ("placer", "placer_module", ["placer_module"], ("Placer", "Colocador"), [
            "Places the block from the buffer on the chosen side. Also plants seeds on farmland and cocoa on jungle logs.",
            "With a Breaker you get a cobblestone or crop machine."], [
            "Coloca o bloco do espaço central no lado escolhido. Também planta sementes em terra arada e cacau em troncos da selva.",
            "Junto com um Quebrador, vira uma máquina de pedregulho ou de plantação."]),
        ("extruder_1", "extruder_module_1", ["extruder_module_1"], ("Extruder Mk1", "Extrusor Mk1"), [
            "Builds a row of blocks from the buffer while there is a redstone signal, and takes it back without one. For bridges and doors.",
            "Up to 16 blocks, or 32 with Range Up. The Redstone Augment changes when it builds.",
            "Before you break the router or change the direction, let it take the blocks back."], [
            "Constrói uma fileira com os blocos do espaço central enquanto há sinal de redstone, e recolhe quando o sinal acaba. Serve para pontes e portas.",
            "Até 16 blocos, ou 32 com Mais Alcance. O Aprimoramento de Redstone muda quando ele constrói.",
            "Antes de quebrar o roteador ou mudar a direção, deixe ele recolher os blocos."]),
        ("extruder_2", "extruder_module_2", ["extruder_module_2"], ("Extruder Mk2", "Extrusor Mk2"), [
            "Like the Mk1, but uses no blocks of yours. You draw a pattern of up to nine kinds of blocks and it makes copies that drop nothing.",
            "A thing that is not a block, such as a stick, leaves a gap. Up to 32 blocks, or 64 with Range Up."], [
            "Como o Mk1, mas não gasta blocos seus. Você monta um modelo com até nove tipos de bloco e ele faz cópias, que não soltam nada.",
            "Algo que não é bloco, como um graveto, deixa um vão. Até 32 blocos, ou 64 com Mais Alcance."]),
        ("activator", "activator_module", ["activator_module"], ("Activator", "Ativador"), [
            "Uses the item in the buffer as a player would.",
            "§1Block§r: doors, levers, hoes, bone meal, buckets and more.\n§1Creature§r: shear, milk, feed.\n§1Attack§r: hits a creature nearby and costs energy.",
            "It can look level, above or below, and sneak."], [
            "Usa o item do espaço central como um jogador faria.",
            "§1Bloco§r: portas, alavancas, enxadas, farinha de osso, baldes e mais.\n§1Criatura§r: tosquiar, ordenhar, alimentar.\n§1Atacar§r: bate em uma criatura por perto e gasta energia.",
            "Pode olhar reto, para cima ou para baixo, e agachar."]),
        ("detector", "detector_module", ["detector_module"], ("Detector", "Detector"), [
            "Gives a redstone signal on the chosen side while the item in the buffer matches the filter.",
            "You choose the level, from 0 to 15, and whether it is weak or strong."], [
            "Dá sinal de redstone no lado escolhido enquanto o item do espaço central combina com o filtro.",
            "Você escolhe o nível, de 0 a 15, e se o sinal é fraco ou forte."]),
        ("player", "player_module", ["player_module"], ("Player", "Jogador"), [
            "Moves items between the router and your own inventory, wherever you are while you are online.",
            "Choose the part: main inventory, armor, off hand or ender chest. Sneak and use it on a block to become its owner."], [
            "Move itens entre o roteador e o seu inventário, onde quer que você esteja, enquanto estiver no jogo.",
            "Escolha a parte: inventário, armadura, mão secundária ou baú de ender. Agache e use em um bloco para virar o dono."]),
        ("fluid_1", "fluid_module", ["fluid_module"], ("Fluid Mk1", "Fluido Mk1"), [
            "Moves water, lava and other fluids between a bucket in the buffer and the world, a cauldron or another router beside it.",
            "Put a bucket in the buffer first. Careful with lava."], [
            "Move água, lava e outros fluidos entre um balde no espaço central e o mundo, um caldeirão ou outro roteador ao lado.",
            "Primeiro ponha um balde no espaço central. Cuidado com a lava."]),
        ("fluid_2", "fluid_module_2", ["fluid_module_2"], ("Fluid Mk2", "Fluido Mk2"), [
            "The same up to 12 blocks away, or 24 with Range Up. Sneak and use it on a block to pick the place."], [
            "O mesmo a até 12 blocos, ou 24 com Mais Alcance. Agache e use em um bloco para escolher o lugar."]),
        ("energy_output", "energy_output_module", ["energy_output_module"], ("Energy Output", "Saída de Energia"), [
            "Pushes energy into the router beside it, on the chosen side. It needs an Energy Upgrade or a charged item in the buffer."], [
            "Manda energia para o roteador ao lado, na direção escolhida. Precisa de uma Melhoria de Energia ou de um item carregado no espaço central."]),
        ("energy_distributor", "energy_distributor_module", ["energy_distributor_module"], ("Energy Distributor", "Distribuidor de Energia"), [
            "Sends energy without wires to up to 8 routers nearby. Sneak and use it on each one to add or remove it."], [
            "Manda energia sem fios para até 8 roteadores por perto. Agache e use em cada um para adicionar ou remover."]),
        ("void", "void_module", ["void_module"], ("Void", "Vazio"), [
            "§4Destroys items for good.§r Use a whitelist with only what you want gone, such as cobblestone.",
            "Tip: turn on termination (T) so that nothing after it sends the rest of the stack away."], [
            "§4Destrói itens para sempre.§r Use uma lista branca só com o que quer jogar fora, como pedregulho.",
            "Dica: ligue a terminação (T), para que nenhum módulo depois dele mande embora o resto da pilha."]),
        ("creative", "creative_module", [], ("Creative", "Criativo"), [
            "Makes the items in its filter out of nothing, one after the other. It has no recipe and exists only in creative mode."], [
            "Cria do nada os itens que estão no filtro, um depois do outro. Não tem receita e só existe no modo criativo."])]),
    "upgrades": ("Upgrades", "Melhorias", [
        ("speed", "speed_upgrade", ["speed_upgrade"], ("Speed", "Velocidade"), [
            "The router runs more often: from once per second up to 10 times per second with 9 upgrades. For less lag, prefer Stack Upgrades."], [
            "O roteador roda mais vezes: de uma por segundo até 10 por segundo, com 9 melhorias. Para menos lag, prefira Melhorias de Pilha."]),
        ("stack", "stack_upgrade", ["stack_upgrade"], ("Stack", "Pilha"), [
            "More items per run. Each one doubles: 2, 4, 8, 16, 32 and, with 6 upgrades, 64."], [
            "Mais itens por ciclo. Cada uma dobra: 2, 4, 8, 16, 32 e, com 6 melhorias, 64."]),
        ("security", "security_upgrade", ["security_upgrade"], ("Security", "Segurança"), [
            "Only you and the players you add can open the router. Up to 6 players: use the upgrade on a player to add, sneak and use to remove.",
            "It does not stop others from breaking the router. The Activator does not attack listed players."], [
            "Só você e os jogadores adicionados abrem o roteador. Até 6 jogadores: use a melhoria no jogador para adicionar, agache e use para remover.",
            "Não impede que quebrem o roteador. O Ativador não ataca os jogadores da lista."]),
        ("camouflage", "camouflage_upgrade", ["camouflage_upgrade"], ("Camouflage", "Camuflagem"), [
            "Makes the router look like another block. Sneak and use it on the block to copy, then put it in the router.",
            "Holding a router shows hidden routers nearby."], [
            "Faz o roteador parecer outro bloco. Agache e use no bloco que quer copiar, depois ponha no roteador.",
            "Segurar um roteador na mão mostra os roteadores escondidos por perto."]),
        ("energy", "energy_upgrade", ["energy_upgrade"], ("Energy", "Energia"), [
            "Lets the router store energy: each one adds 50,000 FE of space and 1,000 FE per run.",
            "This add-on has no generator. Energy has to come from another add-on that works with this one."], [
            "Faz o roteador guardar energia: cada uma soma 50.000 FE de espaço e 1.000 FE por ciclo.",
            "Este add-on não tem gerador. A energia precisa vir de outro add-on que funcione com ele."]),
        ("fluid", "fluid_upgrade", ["fluid_upgrade"], ("Fluid Transfer", "Transferência de Fluidos"), [
            "Fluid Modules move more: from 50 mB per tick, 10 more for each one, up to 400. A bucket is 1,000 mB."], [
            "Os Módulos de Fluido movem mais: começa em 50 mB por tick, mais 10 para cada uma, até 400. Um balde tem 1.000 mB."]),
        ("muffler", "muffler_upgrade", ["muffler_upgrade"], ("Muffler", "Silenciador"), [
            "1: no sounds. 2: no particles or flying items either. 3: the front does not blink either.",
            "Two of them also help against lag on weak devices."], [
            "1: sem sons. 2: também sem partículas nem itens voando. 3: a frente também não pisca.",
            "Duas delas também ajudam contra o lag em aparelhos fracos."]),
        ("blast", "blast_upgrade", ["blast_upgrade"], ("Blast", "Antiexplosão"), [
            "Explosions, the Wither and the Ender Dragon cannot destroy the router."], [
            "Explosões, o Wither e o Dragão Ender não conseguem destruir o roteador."]),
        ("sync", "sync_upgrade", ["sync_upgrade"], ("Sync", "Sincronia"), [
            "Routers with the same number, from 0 to 19, and as many Speed Upgrades run at the same moment. Good for wide doors made with Extruders.",
            "Use it to choose the number, or sneak and use it for a random one."], [
            "Roteadores com o mesmo número, de 0 a 19, e a mesma quantidade de Melhorias de Velocidade rodam no mesmo instante. Bom para portas largas feitas com Extrusores.",
            "Use para escolher o número, ou agache e use para um número ao acaso."])]),
    "augments": ("Augments", "Aprimoramentos", [
        ("a_stack", "stack_augment", ["stack_augment"], ("Stack", "Pilha"), [
            "Only this module moves more items: each one doubles. It replaces the router's Stack Upgrades for this module."], [
            "Só este módulo move mais itens: cada um dobra. Vale no lugar das Melhorias de Pilha do roteador para este módulo."]),
        ("range_up", "range_up_augment", ["range_up_augment"], ("Range Up", "Mais Alcance"), [
            "One block more range for each, up to the module's limit."], [
            "Um bloco a mais de alcance para cada um, até o limite do módulo."]),
        ("range_down", "range_down_augment", ["range_down_augment"], ("Range Down", "Menos Alcance"), [
            "One block less range for each. Useful in the Vacuum, so that it does not collect too much."], [
            "Um bloco a menos de alcance para cada um. Útil no Aspirador, para não recolher demais."]),
        ("regulator", "regulator_augment", ["regulator_augment"], ("Regulator", "Regulador"), [
            "Keeps an amount. A Sender fills the chest only up to the number, and a Puller leaves that many inside.",
            "Dropper, Flinger, Placer and Void leave that many in the buffer. Breaker and Vacuum stop when the buffer has that many."], [
            "Mantém uma quantidade. Um Emissor enche o baú só até o número, e um Puxador deixa essa quantidade lá dentro.",
            "Soltador, Arremessador, Colocador e Vazio deixam essa quantidade no espaço central. Quebrador e Aspirador param quando ele tem essa quantidade."]),
        ("a_redstone", "redstone_augment", ["redstone_augment"], ("Redstone", "Redstone"), [
            "Gives this module its own redstone button, instead of the router's."], [
            "Dá a este módulo um botão de redstone próprio, em vez do botão do roteador."]),
        ("round_robin", "filter_round_robin_augment", ["filter_round_robin_augment"], ("Filter Round Robin", "Filtro em Rodízio"), [
            "The module works with one item of its filter per run, in order. Good when items have to come in a fixed sequence."], [
            "O módulo trabalha com um item do filtro por ciclo, na ordem. Bom quando os itens precisam vir em sequência."]),
        ("fast_pickup", "fast_pickup_augment", ["fast_pickup_augment"], ("Fast Pickup", "Coleta Rápida"), [
            "For the Vacuum: collects items at once, without the usual wait after they drop."], [
            "Para o Aspirador: recolhe os itens na hora, sem a espera normal depois que caem."]),
        ("xp_vacuum", "xp_vacuum_augment", ["xp_vacuum_augment"], ("XP Vacuum", "Aspirador de XP"), [
            "For the Vacuum: collects experience orbs instead of items and turns them into Bottles o' Enchanting."], [
            "Para o Aspirador: recolhe esferas de experiência em vez de itens e transforma em Frascos de Experiência."]),
        ("pickup_delay", "pickup_delay_augment", ["pickup_delay_augment"], ("Pickup Delay", "Atraso de Coleta"), [
            "For Dropper and Flinger: the item cannot be picked up for half a second more for each."], [
            "Para o Soltador e o Arremessador: o item demora meio segundo a mais para poder ser pego, para cada um."]),
        ("pushing", "pushing_augment", ["pushing_augment"], ("Pushing", "Empurrão"), [
            "For Extruders: pushes players and creatures away harder."], [
            "Para os Extrusores: empurra jogadores e criaturas com mais força."]),
        ("mimic", "mimic_augment", ["mimic_augment"], ("Mimic", "Imitação"), [
            "For the Extruder Mk2: the copies also act like the block. Glowstone gives light, obsidian is hard, a redstone block gives power."], [
            "Para o Extrusor Mk2: as cópias também agem como o bloco. Pedra luminosa ilumina, obsidiana é dura, bloco de redstone dá sinal."])]),
    "filters": ("Filters", "Filtros", [
        ("smart", "bulk_item_filter", [], ("How to use filters", "Como usar os filtros"), [
            "These items go into one of the nine filter slots of a module and are worth more than a single item.",
            "Hold a filter and use it in the air to set it up. Inside a module: click it, then click it again."], [
            "Estes itens vão em um dos nove espaços de filtro de um módulo e valem mais que um item só.",
            "Segure o filtro e use no ar para configurar. Dentro de um módulo: clique nele e clique de novo."]),
        ("bulk", "bulk_item_filter", ["bulk_item_filter"], ("Bulk Item Filter", "Filtro em Massa"), [
            "Holds up to 54 kinds of items. Sneak and use it on a chest to copy everything in it.",
            "Good for sorting: each chest gets a Sender with its own list."], [
            "Guarda até 54 tipos de item. Agache e use em um baú para copiar tudo que tem nele.",
            "Ótimo para organizar: cada baú ganha um Emissor com a sua própria lista."]),
        ("mod", "mod_filter", ["mod_filter"], ("Mod Filter", "Filtro de Mod"), [
            "Matches every item of an add-on, or of Minecraft. Put an item in the slot and press +. Up to 6."], [
            "Aceita todos os itens de um add-on, ou do Minecraft. Ponha um item no espaço e aperte +. Até 6."]),
        ("tag", "tag_filter", ["tag_filter"], ("Tag Filter", "Filtro de Etiqueta"), [
            "Matches a group of items, such as all planks or all logs. Put an item in the slot and choose one of its tags."], [
            "Aceita um grupo de itens, como todas as tábuas ou todos os troncos. Ponha um item no espaço e escolha uma das etiquetas dele."]),
        ("regex", "regex_filter", ["regex_filter"], ("Regex Filter", "Filtro Regex"), [
            "Matches the item's internal English name. Example: §1_ore§r matches iron_ore and gold_ore, and §1^oak§r everything that begins with oak. Up to 6."], [
            "Compara com o nome interno do item, em inglês. Exemplo: §1_ore§r aceita iron_ore e gold_ore, e §1^oak§r tudo que começa com oak. Até 6."]),
        ("inspection", "inspection_filter", ["inspection_filter"], ("Inspection Filter", "Filtro de Inspeção"), [
            "Compares a number of the item: durability, enchantment level, food, energy or fluid.",
            "Example: durability < 20 picks out tools that are almost broken."], [
            "Compara um número do item: durabilidade, nível de encantamento, comida, energia ou fluido.",
            "Exemplo: durabilidade < 20 separa as ferramentas quase quebradas."])]),
    "more": ("Ideas and settings", "Ideias e ajustes", [
        ("ideas", "vacuum_module", [], ("Ideas", "Ideias"), [
            "§1Sorting§r: a Puller Mk2 on the chest where you drop everything, then one Sender Mk2 per chest, each with its filter. Last, a Sender without a filter for the rest.",
            "§1Stone§r: a Breaker facing a cobblestone generator, then a Sender.",
            "§1Farm§r: a Vacuum above the hoppers of a mob farm, then a Sender.",
            "§1Bridge§r: an Extruder Mk1 with blocks in the buffer and a lever."], [
            "§1Organizar§r: um Puxador Mk2 no baú onde você joga tudo, depois um Emissor Mk2 para cada baú, cada um com o seu filtro. Por último, um Emissor sem filtro para o resto.",
            "§1Pedra§r: um Quebrador virado para um gerador de pedregulho, depois um Emissor.",
            "§1Fazenda§r: um Aspirador perto de onde as criaturas morrem, depois um Emissor.",
            "§1Ponte§r: um Extrusor Mk1 com blocos no espaço central e uma alavanca."]),
        ("lag", "muffler_upgrade", [], ("Less lag", "Menos lag"), [
            "1. Turn on Eco Mode in routers that are often idle.\n2. Use Stack Upgrades before Speed Upgrades.\n3. Put two Muffler Upgrades where many items fly.\n4. Use one Distributor instead of many Senders."], [
            "1. Ligue o Modo Eco nos roteadores que ficam muito parados.\n2. Use Melhorias de Pilha antes das de Velocidade.\n3. Ponha duas Melhorias Silenciador onde voam muitos itens.\n4. Use um Distribuidor em vez de muitos Emissores."]),
        ("settings", "override_card", [], ("Commands and card", "Comandos e cartão"), [
            "§1/modularrouters:options§r: your own display options, such as hiding flying items.",
            "§1/modularrouters:config§r: numbers for the whole world, such as ranges and energy costs. Operators only.",
            "§1/modularrouters:config_text§r: settings that are on or off. Operators only.",
            "§1Security Override Card§r: whoever holds it opens any protected router. Only in creative mode."], [
            "§1/modularrouters:options§r: suas opções de visual, como esconder os itens voando.",
            "§1/modularrouters:config§r: números do mundo inteiro, como alcances e gasto de energia. Só para operadores.",
            "§1/modularrouters:config_text§r: ajustes de ligar e desligar. Só para operadores.",
            "§1Cartão de Acesso§r: quem segura abre qualquer roteador protegido. Só no modo criativo."])]),
}

# Lines that start with "-" are hints; everything has to fit the size of the screen it covers.
HELP = {
    "router": ([
        "1. Put modules in the 9 slots. Each module is a job. They run from left to right.",
        "2. Most modules need a direction or a target. Set them first: hold the module and use it in the air.",
        "3. Items pass through the single slot at the left (buffer).",
        "- Pull with a Puller, send with a Sender.",
        "- Upgrades (5 slots) improve the whole router: Speed, Stack, Energy...",
        "- Buttons at the top: change installed modules, Eco Mode and redstone.",
        "- Change a module here: click the first button, then close this screen.",
        "- The manual explains every item."], [
        "1. Ponha módulos nos 9 espaços. Cada módulo é uma tarefa. Eles rodam da esquerda para a direita.",
        "2. A maioria precisa de uma direção ou de um alvo. Ajuste antes: segure o módulo e use no ar.",
        "3. Os itens passam pelo espaço único da esquerda (armazenamento).",
        "- Puxe com um Puxador, envie com um Emissor.",
        "- Melhorias (5 espaços) valem para o roteador todo.",
        "- Botões de cima: mudar módulos instalados, Modo Eco e redstone.",
        "- Mudar um módulo aqui: clique no primeiro botão e feche a tela.",
        "- O manual explica cada item."]),
    "module": ([
        "1. Choose the direction on the right, seen from the router's front. Modules with a target do not have one: sneak and use them on the block.",
        "2. Click an item of yours, then one of the 9 filter slots. It is only a copy.",
        "3. Choose whitelist (only these items) or blacklist (all except these).",
        "- The other small buttons say how exact the match has to be.",
        "- T decides whether the modules after this one still run.",
        "- Augments go in the 4 slots and improve only this module.",
        "- Then put the module in a router."], [
        "1. Escolha a direção à direita, vista da frente do roteador. Módulos com alvo não têm direção: agache e use no bloco.",
        "2. Clique em um item seu e depois em um dos 9 espaços do filtro. É só uma cópia.",
        "3. Escolha lista branca (só estes itens) ou negra (tudo menos estes).",
        "- Os outros botões pequenos dizem o quanto o item precisa ser igual.",
        "- O T decide se os módulos depois deste ainda rodam.",
        "- Os aprimoramentos vão nos 4 espaços e melhoram só este módulo.",
        "- Depois ponha o módulo em um roteador."]),
    "bulk_item_filter": ([
        "1. Click items of yours to add copies of them. Up to 54.", "2. Click an item in the filter to remove it. The X removes all.",
        "- In a module with a target, + adds what the chest has and = replaces the list with it.",
        "- Quick way: sneak and use the filter on a chest.", "- Then put the filter in a filter slot of a module."], [
        "1. Clique nos seus itens para adicionar cópias. Até 54.", "2. Clique em um item do filtro para remover. O X remove todos.",
        "- Em um módulo com alvo, o + adiciona o que há no baú e o = troca a lista por ele.",
        "- Jeito rápido: agache e use o filtro em um baú.", "- Depois ponha o filtro em um espaço de filtro de um módulo."]),
    "inspection_filter": ([
        "1. Choose what to look at: durability, enchantment, food, energy or fluid.", "2. Choose the comparison and the number, then press +.",
        "- Items without that value count as -1.", "- Match Any: one line is enough. Match All: every line has to be true."], [
        "1. Escolha o que olhar: durabilidade, encantamento, comida, energia ou fluido.", "2. Escolha a comparação e o número, e aperte +.",
        "- Itens sem esse valor contam como -1.", "- Qualquer um: basta uma linha. Todos: todas as linhas precisam valer."]),
    "mod_filter": ([
        "1. Click an item of yours.", "2. Press + to add its add-on. Minecraft counts as one too.", "- X removes a line. Up to 6 lines."], [
        "1. Clique em um item seu.", "2. Aperte + para adicionar o add-on dele. O Minecraft também conta como um.", "- O X remove uma linha. Até 6 linhas."]),
    "tag_filter": ([
        "1. Click an item of yours.", "2. Choose one of its tags and press +.", "- A tag is a group, such as all planks.", "- X removes a line."], [
        "1. Clique em um item seu.", "2. Escolha uma das etiquetas dele e aperte +.", "- Uma etiqueta é um grupo, como todas as tábuas.", "- O X remove uma linha."]),
    "regex_filter": ([
        "1. Type a part of the item's internal English name.", "2. Press + to add it. Up to 6.", "- _ore matches iron_ore. ^oak matches what begins with oak.",
        "- X removes a line."], [
        "1. Digite uma parte do nome interno do item, em inglês.", "2. Aperte + para adicionar. Até 6.", "- _ore aceita iron_ore. ^oak aceita o que começa com oak.",
        "- O X remove uma linha."]),
    "sync_upgrade": ([
        "Routers with the same number run together.", "- They also need as many Speed Upgrades as each other."], [
        "Roteadores com o mesmo número rodam juntos.", "- Também precisam ter a mesma quantidade de Melhorias de Velocidade."]),
}
TITLE = ("How to use", "Como usar")

# Japanese is the only language with a translated book in the jar. Entry -> its page group there.
BOOK_PATH = {"what": "intro.overview", R: "router.modular_router", "screen": "intro.modules", "smart": "intro.filters", "a_stack": "augments.stack",
             "a_redstone": "augments.redstone", "fluid_1": "modules.fluid", "bulk": "filters.bulk_item"}


def entries():
    for category, (_, _, items) in MANUAL.items():
        for e in items:
            yield category, e


def book_path(category, name):
    return BOOK_PATH.get(name, f"{category}.{name}")


def texts(portuguese, book=None):
    """Language keys below modularrouters. ; book: texts by the jar's page keys, for a language that has its own."""
    lang, out = int(portuguese), {}
    for c, names in MANUAL.items():
        out[f"guide.{c}"] = names[lang]
    for c, (name, _, _, names, *paragraphs) in entries():
        out[f"guide.{name}.name"] = names[lang]
        path = book_path(c, name)
        own = [v for k, v in (book or {}).items() if k.startswith(f"modularrouters.book.{path}.") and k.endswith((".text", ".title"))]
        n = len(paragraphs[0])
        if own:
            own = own[:n - 1] + ["\n\n".join(own[n - 1:])] if len(own) >= n else own + [" "] * (n - len(own))
        for i, p in enumerate(own or paragraphs[lang]):
            out[f"guide.{name}.{i}"] = p
    for screen, lines in HELP.items():
        for i, p in enumerate(lines[lang]):
            out[f"help.{screen}.{i}"] = p
    out["help"] = TITLE[lang]
    return out


for _, (_name, _, _, _, _en, _pt) in entries():
    assert len(_en) == len(_pt), _name
for _name, (_en, _pt) in HELP.items():
    assert len(_en) == len(_pt), _name
