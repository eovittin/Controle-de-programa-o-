// A tela Programação mensal (em Gestão): o cadastro dos bens da frota e o mês
// de cada um num quadro — um quadradinho por dia, pintado quando o bem tem
// alguma coisa (programação da Agenda, mobilização ou plano de mobilização).
// Tocar no bem abre a ficha dele: a placa, o modelo, o motorista e as
// próximas programações do mês.

import { el, hoje, nomeMes, somaMes, diaDaSemana, brCurto, porExtenso, plural } from "./util.js";
import * as B from "./bens.js";
import * as MS from "./mensal.js";
import * as M from "./mobilizacoes.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, pronto, campo, entrada, lista, mostrarErros, confirmar, abrirFicha, abrirFormulario } from "./caixas.js";
import { icone, avisar, baixar } from "./ui.js";
import { lerArquivo, lerCsv, gerarXlsx, ErroPlanilha } from "./excel.js";

const LETRA_DIA = ["S", "T", "Q", "Q", "S", "S", "D"];
const FILTROS = [["todos", "Todos os bens"], ["ocupados", "Com programação no mês"], ["livres", "Livres no mês"],
  ["semMotorista", "Sem motorista"]];
const LEGENDA = [["s-programada", "Programada"], ["s-hoje", "Para hoje"], ["s-andamento", "Em andamento"], ["s-atrasada", "Atrasada"],
  ["s-concluida", "Concluída"], ["e-mob", "Mobilização"], ["e-plano", "Plano de mobilização"]];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const temData = evs => evs.some(ev => ev.de);
/** "2026-12" → "dezembro", para o meio da frase. */
const mesNaFrase = mes => nomeMes(mes).split(" ")[0].toLowerCase();

/** Os bens do mês, cada um com os eventos e o motorista. */
function linhasDoMes(mes, ref) {
  const [de, ate] = MS.limites(mes);
  const mapa = MS.eventos(de, ate, ref);
  const linhas = B.todos().map(b => {
    const evs = MS.doBem(b, mapa);
    return { b, evs, mot: MS.motoristaDo(b, evs) };
  });
  return { mapa, linhas };
}

const passa = l => B.casaBusca({ ...l.b, motorista: l.mot.nome }, ui.buscaBens) && (
  ui.filtroBens === "ocupados" ? temData(l.evs)
    : ui.filtroBens === "livres" ? !temData(l.evs)
      : ui.filtroBens === "semMotorista" ? !l.mot.nome : true);

function mudarMes(mes) {
  ui.mesBens = mes;
  redesenhar();
}

export const mensal = {
  titulo: "Programação mensal",
  nova: { rotulo: "Novo bem", acao: () => abrirBem() },
  barra() {
    if (!B.todos().length) return null;
    const mes = ui.mesBens;
    const atual = hoje().slice(0, 7);
    return el("div", { class: "barra" },
      el("div", { class: "nav" },
        el("button", { type: "button", class: "seta", "aria-label": "Mês anterior", onclick: () => mudarMes(somaMes(mes, -1)) }, "‹"),
        el("b", { class: "nav-rot" }, nomeMes(mes)),
        el("button", { type: "button", class: "seta", "aria-label": "Próximo mês", onclick: () => mudarMes(somaMes(mes, 1)) }, "›")),
      mes !== atual ? el("button", { type: "button", class: "pilula", onclick: () => mudarMes(atual) }, "Este mês") : null,
      el("input", {
        type: "search", class: "busca", value: ui.buscaBens, "aria-label": "Buscar bem",
        placeholder: "Buscar bem, placa, modelo, motorista…",
        oninput: e => { ui.buscaBens = e.target.value; redesenharCorpo(); },
      }),
      el("select", { "aria-label": "Mostrar", onchange: e => { ui.filtroBens = e.target.value; redesenharCorpo(); } },
        FILTROS.map(([v, n]) => el("option", { value: v, selected: v === ui.filtroBens }, n))),
      el("button", { type: "button", onclick: exportar }, icone("baixar"), "Excel"));
  },
  corpo() {
    if (!B.todos().length) return boasVindas();
    const ref = hoje();
    const mes = ui.mesBens;
    const { mapa, linhas } = linhasDoMes(mes, ref);
    const visiveis = linhas.filter(passa);
    const ocupados = linhas.filter(l => temData(l.evs)).length;
    const fora = MS.foraDoCadastro(mapa);
    return el("div", { class: "mensal" },
      el("div", { class: "nums nums-mensal" },
        numero(linhas.length, linhas.length === 1 ? "Bem cadastrado" : "Bens cadastrados"),
        numero(ocupados, `Com programação em ${mesNaFrase(mes)}`),
        numero(linhas.length - ocupados, "Livres no mês"),
        numero(linhas.filter(l => !l.mot.nome).length, "Sem motorista")),
      el("section", { class: "cartao mensal-cartao" },
        visiveis.length ? rolarParaHoje(el("div", { class: "rolagem" }, tabela(visiveis, mes, ref)))
          : el("p", { class: "vazio mensal-vazio" }, "Nenhum bem com esses filtros."),
        el("div", { class: "legenda" }, LEGENDA.map(([c, n]) => el("span", { class: c }, el("i"), n))),
        el("div", { class: "mensal-pe" },
          el("span", { class: "dica" }, visiveis.length < linhas.length ? `Mostrando ${visiveis.length} de ${linhas.length} bens. ` : "",
            "Toque no bem para ver o modelo, o motorista e as próximas programações."),
          el("span", { class: "vao" }),
          el("button", { type: "button", class: "mini", onclick: () => abrirBem() }, "+ Novo bem"),
          el("button", { type: "button", class: "mini", onclick: abrirColar }, "Colar do Excel"),
          el("button", { type: "button", class: "mini", onclick: escolherPlanilha }, "Abrir planilha"))),
      fora.length ? el("section", { class: "cartao fora-cadastro" },
        el("p", {}, `Também têm programação em ${mesNaFrase(mes)}, mas não estão no cadastro: `,
          fora.map((f, i) => [i ? ", " : "", el("button", { type: "button", class: "link-acao", title: "Cadastrar este bem",
            onclick: () => abrirBem(null, { bem: f.replace(/^F-/, "") }) }, f)]),
          ". Toque para cadastrar.")) : null);
  },
};

/** Quando o quadro não cabe (no celular), ele já abre rolado até perto de
 *  hoje, com dois dias antes à vista. */
function rolarParaHoje(rolagem) {
  requestAnimationFrame(() => {
    const dia = rolagem.querySelector("thead .d.hoje");
    const fixa = rolagem.querySelector("thead .fixa");
    if (dia && fixa && rolagem.scrollWidth > rolagem.clientWidth) {
      rolagem.scrollLeft = Math.max(0, dia.offsetLeft - fixa.offsetWidth - 2 * dia.offsetWidth);
    }
  });
  return rolagem;
}

const numero = (valor, rotulo) => el("div", { class: "num" }, el("b", {}, String(valor)), el("span", {}, rotulo));

function tabela(linhas, mes, ref) {
  const dias = MS.diasDoMes(mes);
  const classeDia = d => "d" + (diaDaSemana(d) > 4 ? " fds" : "") + (d === ref ? " hoje" : "");
  return el("table", { class: "mensal-tabela" },
    el("thead", {}, el("tr", {},
      el("th", { class: "fixa", scope: "col" }, "Bem"),
      el("th", { class: "info", scope: "col" }, "Modelo · motorista"),
      dias.map(d => el("th", { class: classeDia(d), scope: "col", title: porExtenso(d) },
        el("span", {}, String(Number(d.slice(8)))), el("small", {}, LETRA_DIA[diaDaSemana(d)]))),
      el("th", { class: "qtd", scope: "col", title: "Quantas programações, mobilizações e planos no mês" }, "No mês"))),
    el("tbody", {}, linhas.map(({ b, evs, mot }) => {
      const abre = () => abrirFichaBem(b.id);
      const noMes = evs.filter(ev => ev.de).length;
      return el("tr", { tabindex: "0", "aria-label": `Bem ${b.bem}: abrir a ficha`, onclick: abre,
        onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abre(); } } },
        el("th", { class: "fixa", scope: "row" }, el("b", {}, b.bem), b.placa ? el("small", {}, b.placa) : null),
        el("td", { class: "info" },
          el("span", { class: "modelo", title: [b.modelo, b.nome].filter(Boolean).join(" · ") }, b.modelo || b.nome || "—"),
          el("small", { class: mot.nome ? "" : "falta" }, mot.nome || "sem motorista")),
        MS.dias(evs, mes).map(x => el("td", { class: classeDia(x.dia),
          title: x.eventos.length ? `${brCurto(x.dia)}: ${x.eventos.map(ev => ev.titulo).join(" · ")}` : null },
          x.classe ? el("i", { class: "marca " + x.classe }, x.eventos.length > 1 ? String(x.eventos.length) : "") : null)),
        el("td", { class: "qtd" }, noMes ? String(noMes) : "—"));
    })));
}

function boasVindas() {
  return el("div", { class: "cartao boas-vindas" },
    el("h2", {}, "Nenhum bem cadastrado ainda"),
    el("p", {}, "Cadastre os bens da frota: o número do bem, a placa, o nome do bem, o modelo e o motorista. " +
      "O número do bem é o da frota no resto do site: o bem 936 é a F-936."),
    el("p", {}, "Depois, cada bem mostra o mês num quadro, com os dias que têm programação (da Agenda), mobilização ou plano " +
      "de mobilização. Toque no bem para ver o modelo, o motorista e as próximas programações do mês."),
    el("p", { class: "dica" }, "Tem a lista no Excel? Selecione as linhas (com o cabeçalho Bem, Placa, Nome do Bem, Modelo), " +
      "copie e cole aqui — ou abra o arquivo."),
    el("div", { class: "botoes" },
      el("button", { type: "button", class: "primario", onclick: abrirColar }, "Colar a lista do Excel"),
      el("button", { type: "button", onclick: escolherPlanilha }, "Abrir planilha (.xlsx)"),
      el("button", { type: "button", onclick: () => abrirBem() }, "+ Novo bem")));
}

async function exportar() {
  const ref = hoje();
  const { linhas } = linhasDoMes(ui.mesBens, ref);
  const visiveis = linhas.filter(passa);
  if (!visiveis.length) return avisar("Nada na lista para exportar.");
  const { colunas, linhas: celulas } = MS.planilha(visiveis.map(l => l.b), ui.mesBens, ref);
  baixar(`programacao-mensal-${ui.mesBens}.xlsx`, await gerarXlsx({ aba: nomeMes(ui.mesBens), colunas, linhas: celulas }), XLSX);
}

// ── a ficha do bem ───────────────────────────────────────────────────────────

/** A ficha: os dados do bem e o que ele tem no mês (com setas para ver os
 *  outros meses). */
export function abrirFichaBem(id, mes = ui.mesBens) {
  const b = B.porId(id);
  if (!b) return;
  const ref = hoje();
  const [de, ate] = MS.limites(mes);
  const evs = MS.doBem(b, MS.eventos(de, ate, ref, { semData: true }));
  const mot = MS.motoristaDo(b, evs);
  const { proximas, passadas, semData } = MS.separar(evs, ref);
  const esteMes = mes === ref.slice(0, 7);
  const nomeDoMes = mesNaFrase(mes);

  const motorista = mot.nome
    ? [mot.nome, mot.de ? el("small", { class: "dica" }, ` — está na ${mot.de.replace(/^Mobilização: /, "mobilização ")}`) : null]
    : el("button", { type: "button", class: "link-acao", onclick: () => abrirBem(b, {}, "motorista") }, "Dizer quem é o motorista");

  const secao = (titulo, evsDaSecao, seVazio) => el("section", { class: "ficha-secao" },
    el("h3", {}, titulo, evsDaSecao.length ? el("span", { class: "tag" }, String(evsDaSecao.length)) : null),
    evsDaSecao.length ? el("div", { class: "lista-itens" }, evsDaSecao.map(linhaEvento)) : el("p", { class: "vazio" }, seVazio));

  const corpo = el("div", { class: "ficha-bem" },
    el("dl", { class: "ficha-dados" },
      el("dt", {}, "Placa"), el("dd", {}, b.placa || "—"),
      el("dt", {}, "Modelo"), el("dd", {}, b.modelo || "—"),
      el("dt", {}, "Nome do bem"), el("dd", {}, b.nome || "—"),
      el("dt", {}, "Motorista"), el("dd", {}, motorista),
      el("dt", {}, "Frota"), el("dd", {}, B.frotaDoBem(b)),
      b.obs ? [el("dt", {}, "Observações"), el("dd", { class: "quebra" }, b.obs)] : null),
    el("div", { class: "ficha-mes" },
      el("button", { type: "button", class: "seta", "aria-label": "Mês anterior", onclick: () => abrirFichaBem(id, somaMes(mes, -1)) }, "‹"),
      el("b", {}, nomeMes(mes)),
      el("button", { type: "button", class: "seta", "aria-label": "Próximo mês", onclick: () => abrirFichaBem(id, somaMes(mes, 1)) }, "›")),
    esteMes
      ? [secao("Próximas programações", proximas, `Nada mais programado para o bem ${b.bem} em ${nomeDoMes}.`),
        passadas.length ? secao("Já passaram neste mês", passadas, "") : null]
      : secao(`Em ${nomeDoMes}`, [...passadas, ...proximas].sort(MS.ordemEventos), `Nada programado para o bem ${b.bem} em ${nomeDoMes}.`),
    semData.length ? secao("Plano de mobilização sem data", semData, "") : null);

  abrir(`Bem ${b.bem}`, corpo, [
    el("button", { type: "button", onclick: () => abrirBem(b) }, "Editar bem"),
    el("span", { class: "vao" }),
    // programou: a ficha volta, no mês da programação nova, com ela na lista
    el("button", { type: "button", class: "primario", onclick: () => abrirFormulario(null, {
      frota: B.frotaDoBem(b), responsavel: mot.nome, data: mes > ref.slice(0, 7) ? mes + "-01" : ref,
    }, { depois: limpo => abrirFichaBem(id, limpo.data.slice(0, 7)), voltar: () => abrirFichaBem(id, mes), bem: b.bem }) }, "+ Programar"),
  ]);
}

function linhaEvento(ev) {
  return el("div", { class: "item " + ev.classe, onclick: () => abrirEvento(ev) },
    el("i", { class: "ponto", "aria-hidden": "true" }),
    el("div", { class: "item-meio" },
      el("button", { type: "button", class: "item-tit" }, el("b", {}, MS.quando(ev) + " · "), ev.titulo),
      ev.detalhe ? el("div", { class: "item-sub" }, ev.detalhe) : null,
      el("div", { class: "item-pe" }, el("span", { class: "selo " + ev.classe }, ev.rotulo))));
}

/** A programação abre a ficha dela; a mobilização e o plano, a tela deles. */
function abrirEvento(ev) {
  if (ev.tipo === "prog") return abrirFicha(ev.itemId);
  fechar();
  if (ev.tipo === "mob") {
    ui.busca = ev.frota;
    ui.mesMob = "";
    ui.filtroMob = "todas";
    location.hash = "#/mobilizacoes";
  } else {
    ui.plano = ev.planoId;
    location.hash = "#/planos";
  }
}

// ── novo bem e editar ────────────────────────────────────────────────────────

const motoristasSugeridos = () => [...new Set([...B.motoristas(), ...M.sugestoes("motorista")])].slice(0, 80);

/** `b` para editar; sem ele é novo, com `padrao` preenchendo. `foco` é o
 *  campo que já abre com o cursor. */
export function abrirBem(b = null, padrao = {}, foco = b ? "" : "bem") {
  const base = b || { nome: "CAVALO TRATOR", ...padrao };
  const bem = entrada("bem", base.bem, { placeholder: "Ex.: 936", maxlength: 20, autofocus: foco === "bem" });
  const placa = entrada("placa", base.placa, { placeholder: "Ex.: ABC1D23", maxlength: 12, class: "maiusculas" });
  const nome = entrada("nome", base.nome, { list: "sug-nome-bem", maxlength: 60, class: "maiusculas" });
  const modelo = entrada("modelo", base.modelo, { list: "sug-modelo-bem", placeholder: "Ex.: DAF XF FTT 530", maxlength: 60, class: "maiusculas" });
  const motorista = entrada("motorista", base.motorista, { list: "sug-motorista-bem", placeholder: "Nome do motorista",
    maxlength: 80, autofocus: foco === "motorista" });
  const obs = el("textarea", { id: "f-obs", name: "obs", rows: 2, maxlength: 500, value: base.obs || "" });

  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    lista("sug-nome-bem", B.nomes()),
    lista("sug-modelo-bem", B.modelos()),
    lista("sug-motorista-bem", motoristasSugeridos()),
    el("div", { class: "linha-2" },
      campo("Bem *", bem, { nome: "bem", dica: "O número da frota: 936 é a F-936." }),
      campo("Placa", placa, { nome: "placa" })),
    el("div", { class: "linha-2" },
      campo("Nome do bem", nome, { nome: "nome" }),
      campo("Modelo", modelo, { nome: "modelo" })),
    campo("Motorista", motorista, { nome: "motorista" }),
    campo("Observações", obs, { nome: "obs" }),
    el("button", { type: "submit", hidden: true }));

  function salvar() {
    const { limpo, erros } = B.conferirBem({ bem: bem.value, placa: placa.value, nome: nome.value, modelo: modelo.value,
      motorista: motorista.value, obs: obs.value }, b?.id);
    if (!mostrarErros(form, erros)) return;
    if (b) {
      B.editarBem(b.id, limpo);
      redesenhar();
      abrirFichaBem(b.id);
      avisar("Bem salvo.");
    } else {
      const novo = B.criarBem(limpo);
      pronto(`Bem ${novo.bem} cadastrado.`);
    }
  }

  abrir(b ? `Editar o bem ${b.bem}` : "Novo bem", form, [
    b ? el("button", { type: "button", class: "perigo-link", onclick: () => excluir(b) }, "Excluir") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: b ? () => abrirFichaBem(b.id) : fechar }, b ? "Voltar" : "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, "Salvar"),
  ]);
}

function excluir(b) {
  confirmar(`Excluir o bem ${b.bem}?`, "Ele sai do cadastro. As programações, as mobilizações e os planos da frota continuam como estão.",
    "Excluir", () => {
      const guardado = B.excluirBem(b.id);
      redesenhar();
      avisar(`Bem ${b.bem} excluído.`, { acao: () => { B.devolverBem(guardado); redesenhar(); } });
    }, { perigo: true });
}

// ── a lista que vem do Excel ─────────────────────────────────────────────────

/** O resumo do que vai entrar: quantos novos, quantos já cadastrados, e os
 *  primeiros da lista para conferir. */
function resumoDaLista(r) {
  if (!r.bens.length) return [];
  const { novos, atualizar } = B.previa(r.bens);
  const partes = [novos ? plural(novos, "bem novo", "bens novos") : "",
    atualizar ? `${plural(atualizar, "já cadastrado", "já cadastrados")} (a placa, o nome e o modelo são atualizados; o motorista fica)` : ""];
  return [
    el("p", {}, el("b", {}, plural(r.bens.length, "bem", "bens")), ": ", partes.filter(Boolean).join(", "), ".",
      r.ignoradas ? ` ${plural(r.ignoradas, "linha ficou", "linhas ficaram")} de fora, sem o número do bem.` : ""),
    el("ul", { class: "previa-bens" }, r.bens.slice(0, 5).map(x => el("li", {},
      el("b", {}, x.bem), [x.placa, x.modelo || x.nome, x.motorista].filter(Boolean).map(t => " · " + t))),
      r.bens.length > 5 ? el("li", { class: "dica" }, `e mais ${r.bens.length - 5}…`) : null),
  ];
}

function adicionar(r) {
  const { novos, atualizados } = B.juntar(r.bens);
  pronto(novos || atualizados
    ? `Cadastro: ${plural(novos, "bem novo", "bens novos")}, ${plural(atualizados, "atualizado", "atualizados")}.`
    : "Nada mudou: esses bens já estavam cadastrados assim.");
}

function abrirColar() {
  const area = el("textarea", { id: "f-colar", rows: 8, class: "colar", spellcheck: "false", autofocus: true,
    placeholder: "Bem\tPlaca\tNome do Bem\tModelo\n936\tABC1D23\tCAVALO TRATOR\tDAF XF FTT 530" });
  const resumo = el("div", { class: "resumo-colar", role: "status" });
  const botao = el("button", { type: "button", class: "primario", disabled: true, onclick: () => adicionar(lido) }, "Adicionar");
  let lido = { bens: [], ignoradas: 0 };
  area.addEventListener("input", () => {
    lido = area.value.trim() ? B.daTabela(lerCsv(area.value)) : { bens: [], ignoradas: 0 };
    resumo.replaceChildren(...(area.value.trim() && !lido.bens.length
      ? [el("p", { class: "aviso-atraso" }, "Não achei bens no que foi colado. Copie as linhas da planilha com a coluna do número do bem.")]
      : resumoDaLista(lido)));
    botao.disabled = !lido.bens.length;
    botao.textContent = lido.bens.length ? `Adicionar ${plural(lido.bens.length, "bem", "bens")}` : "Adicionar";
  });
  abrir("Colar a lista do Excel", el("div", { class: "form" },
    el("ol", { class: "passos" },
      el("li", {}, "No Excel, selecione as linhas da lista de bens, com o cabeçalho (Bem, Placa, Nome do Bem, Modelo — e Motorista, se tiver)."),
      el("li", {}, "Copie (Ctrl+C) e cole aqui embaixo (Ctrl+V).")),
    area, resumo), [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    botao,
  ]);
}

// o campo de arquivo, um só para a tela
const arquivo = el("input", { type: "file", accept: ".xlsx,.csv", hidden: true, "aria-hidden": "true" });
document.body.append(arquivo);
arquivo.addEventListener("change", async () => {
  const f = arquivo.files[0];
  arquivo.value = "";
  if (!f) return;
  try {
    const abas = (await lerArquivo(new Uint8Array(await f.arrayBuffer()), f.name))
      .map(a => ({ nome: a.nome, r: B.daTabela(a.linhas) })).filter(a => a.r.bens.length && a.r.cabecalho);
    if (!abas.length) {
      return avisar("Não achei a lista de bens nessa planilha. Ela precisa do cabeçalho com a coluna Bem (o número) e a Placa ou o Modelo.", { tempo: 10000 });
    }
    if (abas.length === 1) return conferirPlanilha(f.name, abas[0]);
    abrir("Qual aba?", el("div", { class: "form" },
      el("p", {}, `A planilha "${f.name}" tem ${abas.length} abas com bens. Qual delas é a lista da frota?`),
      el("div", { class: "botoes" }, abas.map(a => el("button", { type: "button", onclick: () => conferirPlanilha(f.name, a) },
        `${a.nome} (${plural(a.r.bens.length, "bem", "bens")})`)))),
      [el("button", { type: "button", onclick: fechar }, "Cancelar")]);
  } catch (e) {
    avisar(e instanceof ErroPlanilha ? e.message : "Não deu para ler esse arquivo. É uma planilha .xlsx ou .csv?", { tempo: 10000 });
  }
});
const escolherPlanilha = () => arquivo.click();

function conferirPlanilha(nomeArquivo, aba) {
  abrir("Lista de bens da planilha", el("div", { class: "form" },
    el("p", { class: "dica quebra" }, `${nomeArquivo} · aba ${aba.nome}`),
    resumoDaLista(aba.r)), [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: () => adicionar(aba.r) }, `Adicionar ${plural(aba.r.bens.length, "bem", "bens")}`),
  ]);
}
