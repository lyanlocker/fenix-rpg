type RitualTableRule = {
  guide: string;
  surface?: boolean;
  maxTargets?: number;
  trap?: boolean;
  save?: "Reflexos" | "Fortitude" | "Vontade";
  success?: "anula" | "metade" | "parcial";
  damage?: [string, string][];
  onFail?: string[];
  onPass?: string[];
};
const rules: Record<string, RitualTableRule> = {
  "rajada caótica": {guide:"O alvo testa Reflexos contra a DT do ritual.", save:"Reflexos", success:"metade", damage:[["Energia","8d6"]], maxTargets:1},
  "rajada caótica · discente": {guide:"O alvo testa Reflexos contra a DT do ritual.", save:"Reflexos", success:"metade", damage:[["Energia","8d8"]], maxTargets:1},
  "rajada caótica · verdadeiro": {guide:"Resolva o primeiro raio. Cada raio seguinte exige outra ação padrão até o fim da cena.", save:"Reflexos", success:"metade", damage:[["Energia","8d10"]], maxTargets:1},
  "labirinto mental": {guide:"O alvo testa Vontade. Durante o efeito, repete o teste no início dos seus turnos.", save:"Vontade", success:"anula", maxTargets:1},
  "mapa sanguíneo": {guide:"Cada ser na área pode testar Vontade para escapar da detecção.", save:"Vontade", success:"anula"},
  "passagem de conhecimento": {guide:"Aplique a transferência de acordo com os envolvidos e a forma escolhida. Resolva a resistência com Vontade quando ela se aplicar.", save:"Vontade", success:"anula"},
  "amaldiçoar tecnologia": {
    guide:
      "Indique um acessório ou uma arma de fogo e aplique a modificação escolhida até o fim da cena.",
    surface: true,
  },
  "arma atroz": {
    guide:
      "Escolha uma arma corpo a corpo. Enquanto o ritual for sustentado, ela concede +2 nos ataques e +1 na margem de ameaça.",
    surface: true,
  },
  "armadura de sangue": {
    guide:
      "Registre +5 de Defesa até o fim da cena. Esse bônus não acumula com a Defesa de equipamento.",
  },
  "aprimorar físico": {
    guide:
      "O alvo escolhe entre +1 de Agilidade e +1 de Força até o fim da cena.",
  },
  "ódio incontrolável": {
    guide:
      "Conceda +2 em ataques e dano corpo a corpo e RD 5 contra dano balístico, corte, impacto e perfuração. O alvo precisa atacar todo turno e perde ações que exigem concentração.",
  },
  perturbação: {
    guide:
      "Declare a ordem que o alvo pode ouvir. Na falha, resolva o comportamento indicado no próximo turno dele.",
    save: "Vontade",
    success: "anula",
  },
  "tela de ruído": {
    guide:
      "Execução padrão concede 30 PV temporários exclusivos contra dano balístico, corte, impacto e perfuração. Em reação a um golpe, a alternativa concede RD 15 apenas nesse dano.",
  },
  "corpo adaptado": {
    guide:
      "O alvo fica imune a calor e frio extremos, respira no ar ou na água e suporta fumaça densa até o fim da cena.",
  },
  embaralhar: {
    guide:
      "Comece com três cópias e +6 de Defesa contra quem as vê. A cada ataque que erra, remova uma cópia e reduza o bônus em 2.",
  },
  "sistemas de eletrocussão": {
    guide:
      "Escolha até cinco alvos. Quem não tem sentido sísmico fica desprevenido contra este ritual.",
    save: "Reflexos",
    success: "metade",
    damage: [["Eletricidade", "3d10"]],
    maxTargets: 5,
  },
  "eco espiral": {
    guide:
      "No início do próximo turno, gaste uma padrão para concentrar e acompanhe o dano sofrido pelo alvo durante a rodada. No segundo turno, gaste outra padrão para descarregar. Fortitude reduz o dano de Morte à metade.",
  },
  "chamas do caos": {
    guide:
      "Escolha o modo. Chamejar acrescenta 1d6 de fogo à arma. Esquentar causa 1d6 por rodada ao objeto e a quem o usa. Extinguir cria fumaça, e Modelar pode causar 3d6 de fogo uma vez por ser por rodada.",
    surface: true,
  },
  "aprimorar mente": {
    guide:
      "O alvo escolhe entre +1 de Intelecto e +1 de Presença até o fim da cena.",
  },
  cicatrização: {
    guide:
      "O alvo recupera 3d8+3 PV. Registre também um ano de envelhecimento.",
  },
  "espirais da perdição": {
    guide: "O alvo perde um dado nos testes de ataque até o fim da cena.",
  },
  definhar: {
    guide:
      "Na falha em Fortitude, o alvo fica fatigado. No sucesso, fica vulnerável. As condições duram até o fim da cena.",
    save: "Fortitude",
    success: "parcial",
    onFail: ["Fatigado"],
    onPass: ["Vulnerável"],
  },
  "velocidade mortal": {
    guide:
      "O alvo recebe um movimento extra por turno enquanto o ritual for sustentado. Esse movimento não permite conjurar rituais.",
  },
  "expor o oculto": {
    guide:
      "Na falha, o mestre revela ao conjurador o NEX, itens e poderes paranormais do alvo e os elementos correspondentes.",
    save: "Vontade",
    success: "anula",
  },
  "extração existencial": {
    guide:
      "A cada 5 de dano efetivamente sofrido, reduza a expectativa de vida do alvo em um ano e recupere 1 PV do conjurador.",
    save: "Fortitude",
    success: "metade",
    damage: [["Morte", "4d12"]],
  },
  "aspecto das estrelas": {
    guide:
      "Só pode ser conjurado à noite. Consulte a constelação da data da cena para definir os efeitos sustentados. Áries, Leão, Virgem ou Libra mudam o elemento para Conhecimento.",
  },
  "cúpula de lodo": {
    guide:
      "Indique o símbolo e quem ele protege. A cúpula dá RD 10 exceto Mental e Energia. Ela quebra se absorver 50 ou mais na mesma rodada ou se sofrer dano em área superior a 50.",
    surface: true,
  },
  "dama de ossos": {
    guide:
      "Desenhe o símbolo em superfície fixa. Um ser ou objeto desencadeia a armadilha ao tocá-la. O símbolo limita o tamanho máximo do alvo. Quem fica preso não vê o exterior e pode escapar com Atletismo contra a DT. A estátua tem 50 PV, RD 25 e Defesa 5.",
    surface: true,
    trap: true,
    save: "Reflexos",
    success: "anula",
    damage: [
      ["Perfuração", "4d12"],
      ["Morte", "2d12"],
    ],
    onFail: ["Agarrado", "Sangrando"],
  },
  "consumir manancial": {
    guide:
      "Role 3d6 para a reserva de PV temporários do conjurador. O que sobrar desaparece ao fim da cena.",
  },
  paradoxo: {
    guide:
      "Selecione todos os seres dentro da esfera de 6 m de raio. Resolva a Fortitude de cada um.",
    save: "Fortitude",
    success: "metade",
    damage: [["Morte", "6d6"]],
    maxTargets: 100,
  },
  "tentáculos de lodo": {
    guide:
      "Marque a área de terreno difícil. Na conjuração e no início dos seus turnos, faça a manobra de agarrar com Ocultismo contra cada alvo. Vencer contra quem já estava agarrado causa 4d6, metade impacto e metade Morte.",
    surface: true,
  },
  "convocação instantânea": {
    guide:
      "Escolha um objeto preparado de até 2 espaços. Quem o empunha pode impedir a convocação com Vontade. Por uma hora, pode devolvê-lo com uma ação de movimento.",
    surface: true,
  },
  luz: {
    guide:
      "Indique o objeto. Ele ilumina 9 m de raio. Vontade só é testada quando alguém em posse do objeto quer impedir o efeito.",
    surface: true,
  },
  cinerária: {
    guide:
      "Marque a névoa de 6 m de raio até o fim da cena. Acrescente +5 à DT dos rituais conjurados dentro dela.",
    surface: true,
  },
  "dissipar ritual": {
    guide:
      "Indique um alvo ou área de 3 m. Compare Ocultismo à DT de cada ritual ativo. Um item amaldiçoado pode perder seus poderes por um dia. Se alguém o porta, Vontade pode evitar esse efeito.",
    surface: true,
  },
  "amaldiçoar arma": {
    guide:
      "Escolha uma arma corpo a corpo ou munição. Aplique +1d6 do elemento aprendido ao dano até o fim da cena.",
    surface: true,
  },
};
export function ritualTableRule(name: string): RitualTableRule | undefined {
  return rules[name.trim().toLocaleLowerCase("pt-BR")];
}

export function resistanceRule(request: {
  name: string;
  save?: "Fortitude" | "Reflexos" | "Vontade";
}): RitualTableRule | undefined {
  return request.save
    ? { guide: "", save: request.save }
    : ritualTableRule(request.name);
}
