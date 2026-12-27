// A tela Controle de KM vazio (em Gestão), em três abas:
// - Controle: a planilha carregada (ou feita aqui) para preencher, com o KM
//   pela estrada (só por rodovia federal, para o conjunto com AET, ou o
//   caminho mais curto) e o valor do KM vazio em R$ pelo tipo do conjunto;
// - Calculadora de KM: origem e destino → o KM e o valor de cada tipo;
// - Tabela de preços: o valor do KM, a porcentagem do KM vazio, a diária e a
//   locação de cada tipo, para editar quando mudar.

import { el, hoje, plural, semAcento, nomeMes } from "./util.js";
import * as K from "./kmvazio.js";
import * as P from "./precos.js";
import { lerArquivo, gerarXlsx, ErroPlanilha } from "./excel.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, confirmar, pronto, campo, entrada, lista, mostrarErros } from "./caixas.js";
import { icone, avisar, baixar, segmentos } from "./ui.js";
import { calcularKm, linkMapa, ErroRota, soBR, mudarSoBR, resumoBR, resumoMaisCurta, foraDaBR, jaCalculado } from "./rota.js";

const ABAS = [["controle", "Controle"], ["calculadora", "Calculadora de KM"], ["precos", "Tabela de preços"]];
const SEM_INTERNET = "Não deu para calcular o KM agora (sem internet?). Digite o KM ou tente de novo.";

// ── o caminho do KM: só por BR (o conjunto com AET só anda em rodovia
//    federal) ou o mais curto ─────────────────────────────────────────────────

const CAMINHOS = [["br", "Só por BR (AET)"], ["curta", "O mais curto"]];
const escolhaDoCaminho = aoMudar => segmentos(CAMINHOS, soBR() ? "br" : "curta", v => { mudarSoBR(v === "br"); aoMudar(); },
  { rotulo: "Caminho do KM", classe: "caminho-km" });
const comoCalcula = () => soBR() ? "só por rodovia federal (BR), por causa da AET" : "pelo caminho mais curto";

/** "Mossoró, RN → Natal, RN: 280 km só por BR. Por BR-110 → BR-304 → BR-101." */
const textoDaRota = r => [`${r.origem} → ${r.destino}: ${r.km.toLocaleString("pt-BR")} km ${r.soBR ? "só por BR" : "pela estrada"}.`,
  resumoBR(r), resumoMaisCurta(r)].filter(Boolean).join(" ");
/** "93 km fora da BR (RN-404, RN-118)" */
const oQueSai = r => r.semBR ? "não passa por rodovia federal" : `${Math.round(r.naoBR)} km fora da BR (${r.foraVias.slice(0, 2).map(f => f.via).join(", ")})`;

/** O campo do KM diz como foi calculado; em laranja, se sai da BR. */
function marcarKm(campoKm, r) {
  campoKm.title = textoDaRota(r);
  campoKm.classList.toggle("fora-br", foraDaBR(r));
}

// ── carregar e baixar a planilha ─────────────────────────────────────────────

// o campo de arquivo, um só para a tela inteira
const arquivo = el("input", { type: "file", accept: ".xlsx,.xlsm,.csv,.txt,.xls", hidden: true, "aria-hidden": "true" });
document.body.append(arquivo);
arquivo.addEventListener("change", async () => {
  const f = arquivo.files[0];
  arquivo.value = "";
  if (!f) return;
  try {
    const abas = (await lerArquivo(new Uint8Array(await f.arrayBuffer()), f.name))
      .map(a => ({ nome: a.nome, tabela: K.daAba(a.linhas) })).filter(a => a.tabela);
    if (!abas.length) return avisar("A planilha está vazia.", { tempo: 8000 });
    if (abas.length === 1) return importar(f.name, abas[0]);
    abrir("Qual aba?", el("div", { class: "form" },
      el("p", {}, `A planilha "${f.name}" tem ${abas.length} abas com dados. Qual delas é o controle de KM vazio?`),
      el("div", { class: "botoes" }, abas.map(a => el("button", { type: "button", onclick: () => { fechar(); importar(f.name, a); } },
        `${a.nome} (${plural(a.tabela.linhas.length, "linha", "linhas")})`)))),
      [el("button", { type: "button", onclick: fechar }, "Cancelar")]);
  } catch (e) {
    avisar(e instanceof ErroPlanilha ? e.message : "Não deu para ler esse arquivo. É uma planilha .xlsx ou .csv?", { tempo: 10000 });
  }
});

/** A busca e os filtros do Controle, limpos (a linha nova fica à vista). */
function limparFiltrosKm() {
  ui.buscaKm = "";
  ui.kmFrota = "";
  ui.kmMes = "";
  ui.kmTipo = "";
}

/** Os filtros da tabela e o que está escolhido neles (o que não aparece
 *  mais na tabela não conta). */
function filtrosKm(t) {
  const f = K.filtrosDaTabela(t);
  const vale = (filtro, v) => filtro.opcoes.includes(v) ? v : "";
  const escolha = { frota: vale(f.frota, ui.kmFrota), mes: vale(f.mes, ui.kmMes), tipo: vale(f.tipo, ui.kmTipo) };
  return { f, escolha, ativo: !!(ui.buscaKm.trim() || escolha.frota || escolha.mes || escolha.tipo) };
}

function importar(nomeArquivo, aba) {
  K.criar({ arquivo: nomeArquivo, aba: aba.nome, colunas: aba.tabela.colunas, linhas: aba.tabela.linhas });
  limparFiltrosKm();
  ui.kmLimite = 300;
  ui.kmAba = "controle";
  redesenhar();
  avisar(`Planilha carregada: ${plural(aba.tabela.linhas.length, "linha", "linhas")}` +
    (aba.tabela.totais ? ` (a linha de total da planilha ficou de fora: o site soma sozinho)` : "") +
    (aba.tabela.cortadas ? ` (as ${aba.tabela.cortadas} depois da linha 20.000 ficaram de fora)` : "") + ".", { tempo: 8000 });
}

/** Escolher o arquivo; se já tem tabela, pergunta antes de trocar. */
function carregar() {
  const t = K.tabela();
  if (!t) return arquivo.click();
  confirmar("Trocar a planilha?", `As ${plural(t.linhas.length, "linha", "linhas")} de agora serão trocadas pelas da planilha nova. ` +
    "Se quiser guardar as de agora, baixe o Excel antes.", "Escolher a planilha", () => arquivo.click());
}

function comecarEmBranco() {
  K.criar({ arquivo: "", aba: "KM vazio", colunas: K.COLUNAS_PADRAO, linhas: [] });
  redesenhar();
  adicionarLinha();
}

async function baixarExcel() {
  const t = K.tabela();
  const nome = (t.arquivo.replace(/\.[^.]+$/, "") || "controle-km-vazio") + `-${hoje()}.xlsx`;
  baixar(nome, await gerarXlsx({ aba: t.aba || "KM vazio", colunas: t.colunas, linhas: t.linhas.map(l => l.c) }),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

/** Uma linha no fim, à vista, com o cursor na primeira célula vazia. */
function adicionarLinha() {
  const t = K.tabela();
  if (!t) return;
  const l = K.novaLinha();
  limparFiltrosKm();
  ui.kmLimite = Math.max(ui.kmLimite, t.linhas.length);
  ui.kmAba = "controle";
  redesenhar();
  const tr = mostrarLinha(l.id);
  ([...(tr?.querySelectorAll("input") || [])].find(i => !i.value) || tr?.querySelector("input"))?.focus();
}

function mostrarLinha(id) {
  const tr = document.querySelector(`.km-tabela tr[data-id="${id}"]`);
  tr?.scrollIntoView({ block: "center" });
  return tr;
}

// ── a tela ───────────────────────────────────────────────────────────────────

export const kmvazio = {
  titulo: "Controle de KM vazio",
  get nova() {
    if (ui.kmAba === "calculadora") return { rotulo: "Nova conta", acao: () => { ui.calc = {}; redesenharCorpo(); } };
    if (ui.kmAba === "precos") return { rotulo: "Novo tipo", acao: () => { P.novoTipo(); redesenharCorpo(); } };
    return K.tabela() ? { rotulo: "Nova linha", acao: adicionarLinha } : { rotulo: "Carregar planilha", acao: carregar };
  },
  barra() {
    const t = K.tabela();
    const abas = segmentos(ABAS, ui.kmAba, v => { ui.kmAba = v; redesenhar(); }, { rotulo: "Aba", classe: "abas-km" });
    if (ui.kmAba !== "controle" || !t) return el("div", { class: "barra" }, abas);
    return el("div", { class: "barra" },
      abas,
      el("input", {
        type: "search", class: "busca", value: ui.buscaKm, "aria-label": "Buscar nas linhas",
        placeholder: "Buscar frota, motorista, data…",
        oninput: e => { ui.buscaKm = e.target.value; redesenharCorpo(); },
      }),
      seletoresKm(t),
      el("span", { class: "km-origem" }, t.arquivo ? `${t.arquivo}${t.aba ? " · " + t.aba : ""}` : "Tabela feita aqui"),
      el("button", { type: "button", onclick: baixarExcel }, icone("baixar"), "Baixar Excel"),
      el("button", { type: "button", onclick: carregar }, "Trocar planilha"));
  },
  corpo() {
    if (ui.kmAba === "calculadora") return calculadora();
    if (ui.kmAba === "precos") return tabelaDePrecos();
    const t = K.tabela();
    if (!t) {
      return el("div", { class: "cartao boas-vindas" },
        el("h2", {}, "Controle de KM vazio"),
        el("p", {}, "Carregue a sua planilha do Excel (.xlsx) ou CSV: ela vira uma tabela aqui, com as mesmas colunas, " +
          "e você continua preenchendo — linhas novas, valores, os totais na hora. Quando quiser, baixe de volta em Excel."),
        el("div", { class: "botoes" },
          el("button", { type: "button", class: "primario", onclick: carregar }, "Carregar planilha"),
          el("button", { type: "button", onclick: comecarEmBranco }, "Começar uma tabela em branco")),
        el("p", { class: "dica" }, "Tabela em branco: " + K.COLUNAS_PADRAO.join(", ") + "."));
    }
    return tabelaDaTela(t);
  },
};

/** R$ para as colunas de valor; o número simples para as outras. */
const formatarColuna = (nome, n) => /r\$|valor/.test(semAcento(nome)) ? P.reais(n) : K.formatar(n);

// ── a aba Controle ───────────────────────────────────────────────────────────

/** Os filtros da barra: frota, mês e tipo do conjunto (o que a tabela tem). */
function seletoresKm(t) {
  const { f, escolha } = filtrosKm(t);
  const seletor = (filtro, valor, rotulo, todos, nome, mudar) => filtro.col >= 0 && filtro.opcoes.length
    ? el("select", { "aria-label": rotulo, onchange: e => { mudar(e.target.value); redesenharCorpo(); } },
      el("option", { value: "" }, todos),
      filtro.opcoes.map(v => el("option", { value: v, selected: v === valor }, nome(v))))
    : null;
  return [
    seletor(f.frota, escolha.frota, "Frota", "Todas as frotas", v => v, v => { ui.kmFrota = v; }),
    seletor(f.mes, escolha.mes, "Mês", "Todos os meses", nomeMes, v => { ui.kmMes = v; }),
    seletor(f.tipo, escolha.tipo, "Tipo do conjunto", "Todos os tipos", v => {
      const tipo = P.acharTipo(v);
      return tipo && tipo.descricao ? `${v} — ${tipo.descricao}` : v;
    }, v => { ui.kmTipo = v; }),
  ];
}

function tabelaDaTela(t) {
  const deNumero = K.colunasDeNumero(t);
  const iKm = K.colunaKm(t, deNumero);
  // com Origem, Destino e a coluna de KM, o KM se calcula pela estrada (o
  // mesmo cálculo das mobilizações); com o tipo do conjunto, o valor em R$
  const { origem: iOrigem, destino: iDestino } = K.colunasDaRota(t);
  const pelaEstrada = iOrigem >= 0 && iDestino >= 0 && iKm >= 0;
  const valorCol = K.colunasDoValor(t);
  const emReais = iKm >= 0 && valorCol.tipo >= 0 && valorCol.porKm >= 0 && valorCol.valor >= 0;
  const temRota = l => (l.c[iOrigem] || "").trim() && (l.c[iDestino] || "").trim();
  const temTipo = l => (l.c[valorCol.tipo] || "").trim();
  const semKm = l => !(l.c[iKm] || "").trim();
  const faltando = t.linhas.filter(l => (pelaEstrada && temRota(l) && semKm(l)) ||
    (emReais && temTipo(l) && !(l.c[valorCol.valor] || "").trim() && (!semKm(l) || (pelaEstrada && temRota(l)))));

  const filtro = filtrosKm(t);
  const visiveis = t.linhas.filter(l => K.casaBusca(l, ui.buscaKm) && K.passaFiltros(l, filtro.f, filtro.escolha));
  const mostrar = visiveis.slice(0, ui.kmLimite);
  const posicao = new Map(t.linhas.map((l, i) => [l.id, i + 1]));
  const iFrota = t.colunas.findIndex(c => /^frota/i.test(c.trim()));

  // os números do alto e o rodapé se refazem a cada célula mudada, sem
  // redesenhar a tabela (o cursor não sai do lugar)
  const kmNum = el("b", {});
  const valorNum = el("b", {});
  const somas = t.colunas.map((_, i) => deNumero[i] ? el("td", { class: "soma" }) : el("td"));
  function atualizar() {
    const tot = K.totais(t, visiveis, deNumero);
    if (iKm >= 0) kmNum.textContent = K.formatar(tot[iKm]);
    if (emReais) valorNum.textContent = P.reais(tot[valorCol.valor]);
    somas.forEach((td, i) => { if (deNumero[i]) td.textContent = formatarColuna(t.colunas[i], tot[i]); });
  }

  // largura de cada coluna pelo que cabe nela
  const largura = t.colunas.map((c, i) => Math.min(36, Math.max(6, c.length + 2,
    ...t.linhas.slice(0, 300).map(l => (l.c[i] || "").length + 1))));

  // sugestões ao preencher: no tipo, os tipos da tabela de preços; nas outras
  // de texto (não de número nem de data), o que já foi escrito nelas
  const comSugestao = t.colunas.map((c, i) => !deNumero[i] && !/^(data|dia)\b/.test(c.trim().toLowerCase()));
  const listas = t.colunas.map((_, i) => !comSugestao[i] ? null
    : lista(`km-sug-${i}`, i === valorCol.tipo ? P.tabela().tipos.map(x => x.codigo) : K.sugestoesDaColuna(t, i)));

  /** O valor em R$ da linha, pelo tipo e pelo KM. */
  function preencherValor(l, tr, avisarTipo = true) {
    if (!emReais || !temTipo(l)) return false;
    const r = P.valorKmVazio(l.c[valorCol.tipo], K.numeroDaCelula(l.c[iKm]));
    if (!r) {
      if (avisarTipo && !P.acharTipo(l.c[valorCol.tipo])) {
        avisar(`O tipo "${l.c[valorCol.tipo].trim()}" não está na tabela de preços. Use ${P.tabela().tipos.map(x => x.codigo).join(", ")} ` +
          "— ou acrescente na aba Tabela de preços.", { tempo: 12000 });
      }
      return false;
    }
    const porKm = P.comoCelula(r.porKm), valor = P.comoCelula(r.valor);
    K.editar(l.id, valorCol.porKm, porKm);
    K.editar(l.id, valorCol.valor, valor);
    if (tr) {
      const campo = col => tr.querySelector(`input[data-col="${col}"]`);
      campo(valorCol.porKm).value = porKm;
      campo(valorCol.valor).value = valor;
      campo(valorCol.valor).title = `${r.tipo.codigo}: ${K.formatar(K.numeroDaCelula(l.c[iKm]))} km × ${P.reais(r.porKm)} ` +
        `(${P.tabela().percentualVazio}% de ${P.reais(r.tipo.valorKm)})`;
    }
    return true;
  }

  /** O KM da linha pela estrada (e o valor em seguida); o campo mostra que
   *  está calculando. */
  async function calcularLinha(l, tr) {
    if (!temRota(l)) return;
    const campoKm = tr.querySelector(`input[data-col="${iKm}"]`);
    campoKm.classList.add("calculando");
    campoKm.placeholder = "calculando…";
    try {
      const r = await calcularKm(l.c[iOrigem], l.c[iDestino], { soBR: soBR() });
      K.editar(l.id, iKm, String(r.km));
      campoKm.value = String(r.km);
      marcarKm(campoKm, r);
      preencherValor(l, tr, false);
      atualizar();
      if (foraDaBR(r)) {
        avisar(`${r.origem} → ${r.destino}: ${r.km} km, mas ${oQueSai(r)}. Confira a rota.`, { tempo: 12000 });
        campoKm.dataset.avisou = String(Date.now());
      }
    } catch (e) {
      avisar(e instanceof ErroRota ? e.message : SEM_INTERNET, { tempo: 9000 });
    } finally {
      campoKm.classList.remove("calculando");
      campoKm.placeholder = "";
    }
  }

  const corpo = el("tbody", {}, mostrar.map(l => linha(l)));
  function linha(l) {
    const tr = el("tr", { dataset: { id: l.id } },
      el("td", { class: "n" }, String(posicao.get(l.id))),
      t.colunas.map((c, i) => el("td", {}, el("input", {
        value: l.c[i] || "", class: deNumero[i] ? "numero" : "", "aria-label": c, dataset: { col: i },
        list: comSugestao[i] ? `km-sug-${i}` : null,
        // o KM que sai da BR: tocar nele mostra por onde
        onfocus: i === iKm ? e => {
          const f = e.target;
          if (f.classList.contains("fora-br") && Date.now() - (Number(f.dataset.avisou) || 0) > 3000) avisar(f.title, { tempo: 12000 });
        } : null,
        onchange: e => {
          K.editar(l.id, i, e.target.value);
          if (i === iKm) e.target.classList.remove("fora-br");
          if (i === valorCol.tipo || i === iKm) preencherValor(l, tr);
          atualizar();
          if (pelaEstrada && (i === iOrigem || i === iDestino)) calcularLinha(l, tr);
        },
        onkeydown: e => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.target.dispatchEvent(new Event("change"));
          // Enter: a mesma coluna na linha de baixo; na última, uma linha nova
          const prox = tr.nextElementSibling?.querySelector(`input[data-col="${i}"]`);
          if (prox) prox.focus();
          else if (!filtro.ativo) adicionarLinha();
        },
      }))),
      el("td", {}, el("button", { type: "button", class: "del", tabindex: "-1", title: "Excluir a linha", "aria-label": "Excluir a linha",
        onclick: () => {
          const guardada = K.excluirLinha(l.id);
          if (!guardada) return;
          tr.remove();
          visiveis.splice(visiveis.indexOf(l), 1);
          atualizar();
          avisar("Linha excluída.", { acao: () => { K.devolverLinha(guardada); redesenharCorpo(); }, tempo: 8000 });
        } }, icone("fechar"))));
    // o KM já calculado nesta visita (e não mudado à mão): como foi calculado
    if (pelaEstrada && temRota(l)) {
      const r = jaCalculado(l.c[iOrigem], l.c[iDestino], { soBR: soBR() });
      if (r && String(r.km) === (l.c[iKm] || "").trim()) marcarKm(tr.querySelector(`input[data-col="${iKm}"]`), r);
    }
    return tr;
  }

  /** O que falta, de uma vez (ou, refazendo, o KM de todas as linhas com
   *  origem e destino): o KM pela estrada e o valor em R$. */
  async function calcularVarias(linhas, botao, refazer = false) {
    botao.disabled = true;
    let feitas = 0, saem = 0;
    const problemas = [];
    const comBR = soBR();
    for (const [n, l] of linhas.entries()) {
      botao.textContent = `Calculando ${n + 1} de ${linhas.length}…`;
      try {
        if (pelaEstrada && temRota(l) && (refazer || semKm(l))) {
          const r = await calcularKm(l.c[iOrigem], l.c[iDestino], { soBR: comBR });
          K.editar(l.id, iKm, String(r.km));
          if (foraDaBR(r)) saem++;
        }
        if (emReais && temTipo(l) && !semKm(l) && !preencherValor(l, null, false)) {
          problemas.push(`o tipo "${l.c[valorCol.tipo].trim()}" não está na tabela de preços`);
          continue;
        }
        feitas++;
      } catch (e) {
        if (!(e instanceof ErroRota)) { avisar(SEM_INTERNET, { tempo: 9000 }); break; }
        problemas.push(e.message);
      }
    }
    redesenharCorpo();
    if (feitas || problemas.length) {
      avisar(`Calculado em ${plural(feitas, "linha", "linhas")}` +
        (saem ? `; ${plural(saem, "linha sai", "linhas saem")} da BR (o KM fica em laranja — toque nele para ver por onde)` : "") +
        (problemas.length ? `; em ${plural(problemas.length, "linha", "linhas")} não deu — ${problemas[0]}` : "") + ".", { tempo: 14000 });
    }
  }
  const comRota = () => pelaEstrada ? t.linhas.filter(temRota) : [];
  function refazerKm(botao) {
    const linhas = comRota();
    confirmar("Refazer o KM?", `O KM de ${plural(linhas.length, "linha", "linhas")} com origem e destino será calculado de novo, ` +
      `${comoCalcula()}. O KM digitado à mão também muda, e o valor em R$ acompanha.`, "Refazer o KM", () => calcularVarias(linhas, botao, true));
  }

  /** Depois de mudar a tabela de preços: o valor de todas as linhas de novo. */
  function recalcularTudo() {
    const comValor = t.linhas.filter(l => temTipo(l) && !semKm(l));
    confirmar("Recalcular os valores em R$?", `O valor do KM vazio de ${plural(comValor.length, "linha", "linhas")} será refeito ` +
      "com a tabela de preços de agora. O que foi calculado com preço antigo muda.", "Recalcular", () => {
      const feitas = comValor.filter(l => preencherValor(l, null, false)).length;
      redesenharCorpo();
      avisar(`Valores refeitos em ${plural(feitas, "linha", "linhas")}.`);
    });
  }

  const frotas = iFrota >= 0 ? new Set(visiveis.map(l => (l.c[iFrota] || "").trim().toUpperCase()).filter(Boolean)).size : 0;
  const nums = el("div", { class: "nums nums-km" },
    el("div", { class: "num" }, el("b", {}, String(visiveis.length)),
      el("span", {}, filtro.ativo ? `${visiveis.length === 1 ? "linha" : "linhas"} no filtro (de ${t.linhas.length})`
        : visiveis.length === 1 ? "linha" : "linhas")),
    iKm >= 0 ? el("div", { class: "num" }, kmNum, el("span", {}, `${t.colunas[iKm]} (total)`)) : null,
    emReais ? el("div", { class: "num destaque-num" }, valorNum, el("span", {}, `${t.colunas[valorCol.valor]} (total)`)) : null,
    iFrota >= 0 ? el("div", { class: "num" }, el("b", {}, String(frotas)), el("span", {}, frotas === 1 ? "frota" : "frotas")) : null);
  atualizar();

  const dicas = [
    pelaEstrada ? `${t.colunas[iKm]} se calcula sozinho com Origem e Destino, ${comoCalcula()}.` : "",
    emReais ? `${t.colunas[valorCol.valor]} = KM × R$/km vazio do ${t.colunas[valorCol.tipo].toLowerCase()} (${P.tabela().percentualVazio}% do valor do KM).` : "",
  ].filter(Boolean).join(" ");

  return el("div", { class: "km" },
    nums,
    el("section", { class: "cartao tabela-km" },
      listas,
      el("div", { class: "km-ferramentas" },
        pelaEstrada ? escolhaDoCaminho(redesenharCorpo) : null,
        dicas ? el("span", { class: "dica" }, dicas) : null,
        el("span", { class: "vao" }),
        faltando.length ? el("button", { type: "button", class: "mini forte", onclick: e => calcularVarias(faltando, e.currentTarget) },
          `Calcular o que falta (${faltando.length})`) : null,
        comRota().some(l => !semKm(l)) ? el("button", { type: "button", class: "mini", onclick: e => refazerKm(e.currentTarget) },
          soBR() ? "Refazer KM só por BR" : "Refazer KM") : null,
        emReais && t.linhas.some(l => temTipo(l) && !semKm(l)) ? el("button", { type: "button", class: "mini", onclick: recalcularTudo }, "Recalcular R$") : null,
        iKm >= 0 && !emReais ? el("button", { type: "button", class: "mini forte", onclick: () => {
          K.acrescentarColunasDeValor();
          redesenhar();
          avisar(`Colunas acrescentadas: ${Object.values(K.COLUNAS_VALOR).join(", ")}. Escreva o tipo do conjunto (P4, P6, CS…) em cada linha.`, { tempo: 10000 });
        } }, "Calcular em R$") : null,
        el("button", { type: "button", class: "mini", onclick: novaColuna }, "+ Coluna")),
      el("div", { class: "rolagem" },
        el("table", { class: "km-tabela" },
          el("colgroup", {}, el("col", { style: "width:3.5em" }), largura.map(w => el("col", { style: `width:${w}ch` })), el("col", { style: "width:36px" })),
          el("thead", {}, el("tr", {}, el("th", { class: "n" }, "#"),
            t.colunas.map((c, i) => el("th", { class: deNumero[i] ? "numero" : "" },
              el("button", { type: "button", class: "col-nome", title: "Renomear ou excluir a coluna", onclick: () => abrirColuna(i) }, c))),
            el("th"))),
          corpo,
          deNumero.some(Boolean) ? el("tfoot", {}, el("tr", {}, el("td", { class: "n" }, "Total"), somas, el("td"))) : null)),
      visiveis.length > mostrar.length
        ? el("button", { type: "button", class: "largo", onclick: () => { ui.kmLimite += 500; redesenharCorpo(); } },
          `Mostrar mais (${visiveis.length - mostrar.length} de ${visiveis.length} ainda não aparecem)`)
        : null,
      !visiveis.length ? el("p", { class: "vazio" }, filtro.ativo ? ["Nenhuma linha com esses filtros. ",
        el("button", { type: "button", class: "link-acao", onclick: () => { limparFiltrosKm(); redesenhar(); } }, "Limpar filtros")]
        : "Nenhuma linha ainda.") : null,
      el("button", { type: "button", class: "largo", onclick: adicionarLinha }, "+ Nova linha"),
      el("p", { class: "dica" }, "Toque numa célula para escrever. Enter desce para a linha de baixo (na última, cria uma nova). " +
        "Toque no nome de uma coluna para renomear ou excluir. Tudo fica guardado sozinho neste navegador.")));
}

// ── colunas ──────────────────────────────────────────────────────────────────

function novaColuna() {
  const t = K.tabela();
  const nome = entrada("coluna", "", { autofocus: true, placeholder: "Ex.: Placa, Cliente, Diesel (L)…" });
  const onde = el("select", { id: "f-onde-coluna" },
    el("option", { value: "fim" }, "No fim"),
    el("option", { value: "-1" }, "No começo"),
    t.colunas.map((c, i) => el("option", { value: String(i) }, `Depois de "${c}"`)));
  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    campo("Nome da coluna", nome, { nome: "coluna" }),
    campo("Onde", onde, { nome: "onde" }),
    el("button", { type: "submit", hidden: true }));
  function salvar() {
    const pos = K.adicionarColuna(nome.value, onde.value === "fim" ? null : Number(onde.value));
    if (pos < 0) return mostrarErros(form, { coluna: nome.value.trim() ? "Já existe uma coluna com esse nome." : "Escreva o nome." });
    pronto(`Coluna "${nome.value.trim()}" acrescentada.`);
  }
  abrir("Nova coluna", form, [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, "Acrescentar"),
  ]);
}

function abrirColuna(i) {
  const t = K.tabela();
  const atual = t.colunas[i];
  const preenchidas = t.linhas.filter(l => (l.c[i] || "").trim()).length;
  const nome = entrada("coluna", atual, { autofocus: true });
  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    campo("Nome da coluna", nome, { nome: "coluna" }),
    el("button", { type: "submit", hidden: true }));
  function salvar() {
    if (!nome.value.trim()) return mostrarErros(form, { coluna: "Escreva o nome." });
    if (nome.value.trim() === atual) return fechar();
    if (!K.renomearColuna(i, nome.value)) return mostrarErros(form, { coluna: "Já existe uma coluna com esse nome." });
    pronto("Coluna renomeada.");
  }
  abrir(`Coluna "${atual}"`, form, [
    t.colunas.length > 1 ? el("button", { type: "button", class: "perigo-link", onclick: () => confirmar("Excluir a coluna?",
      `A coluna "${atual}" sai da tabela` + (preenchidas ? `, com o que está escrito nela em ${plural(preenchidas, "linha", "linhas")}` : "") +
      ". Não tem como desfazer.", "Excluir a coluna", () => { K.excluirColuna(i); redesenhar(); avisar("Coluna excluída."); }, { perigo: true }) },
      "Excluir a coluna") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, "Salvar"),
  ]);
}

// ── a aba Calculadora de KM ──────────────────────────────────────────────────

function calculadora() {
  const c = ui.calc;
  const t = K.tabela();
  // os lugares já escritos na tabela, como sugestão
  const rota = t ? K.colunasDaRota(t) : { origem: -1, destino: -1 };
  const lugares = t ? [...new Set([...(rota.origem >= 0 ? K.sugestoesDaColuna(t, rota.origem) : []),
    ...(rota.destino >= 0 ? K.sugestoesDaColuna(t, rota.destino) : [])])] : [];

  const origem = entrada("calc-origem", c.origem, { list: "calc-lugares", placeholder: "Ex.: Fortaleza, CE", autofocus: !c.origem });
  const destino = entrada("calc-destino", c.destino, { list: "calc-lugares", placeholder: "Ex.: João Câmara, RN" });
  const km = entrada("calc-km", c.km ?? "", { inputmode: "decimal", placeholder: "—", "aria-label": "KM" });
  const dias = entrada("calc-dias", c.dias || "", { inputmode: "numeric", placeholder: "0" });
  const estado = el("small", { class: "dica rota-estado" });
  const mapa = el("a", { class: "rota-mapa", target: "_blank", rel: "noopener", hidden: true }, "Ver a rota no mapa");
  const resultado = el("div", {});
  // os pontos de passagem do caminho só por BR vão no link do mapa (o mapa,
  // sozinho, pegaria o mais curto)
  const verMapa = () => {
    const ok = origem.value.trim() && destino.value.trim();
    mapa.hidden = !ok;
    const mesmo = c.rotaDe === `${origem.value.trim()}|${destino.value.trim()}`;
    if (ok) mapa.href = linkMapa(origem.value.trim(), destino.value.trim(), mesmo ? c.pontos || [] : []);
  };
  /** O que se sabe da rota: a frase, e o aviso quando sai da BR. */
  function mostrarEstado(erro = false) {
    estado.classList.toggle("erro-rota", erro);
    estado.classList.toggle("fora-br", !erro && !!c.fora);
    estado.replaceChildren(c.fora && !erro ? el("b", {}, `Atenção: ${c.fora}. `) : "", c.texto || "");
  }
  mostrarEstado();

  let pedido = 0;
  async function calcular() {
    c.origem = origem.value.trim();
    c.destino = destino.value.trim();
    verMapa();
    if (!c.origem || !c.destino) return;
    const meu = ++pedido;
    c.fora = "";
    c.texto = soBR() ? "Calculando a distância só por BR…" : "Calculando a distância pela estrada…";
    mostrarEstado();
    try {
      const r = await calcularKm(c.origem, c.destino, { soBR: soBR() });
      if (meu !== pedido) return;
      c.km = r.km;
      km.value = String(r.km);
      c.texto = textoDaRota(r);
      c.fora = foraDaBR(r) ? oQueSai(r) : "";
      c.pontos = r.pontos || [];
      c.rotaDe = `${c.origem}|${c.destino}`;
      verMapa();
      mostrarEstado();
      mostrarResultado();
    } catch (e) {
      if (meu !== pedido) return;
      c.texto = e instanceof ErroRota ? e.message : SEM_INTERNET;
      mostrarEstado(true);
      c.texto = "";
    }
  }
  origem.addEventListener("change", calcular);
  destino.addEventListener("change", calcular);
  km.addEventListener("input", () => {
    c.km = K.numeroDaCelula(km.value);
    c.texto = km.value.trim() ? "KM digitado à mão." : "";
    c.fora = "";
    c.pontos = [];
    mostrarEstado();
    mostrarResultado();
  });
  dias.addEventListener("input", () => { c.dias = Math.max(0, Number(dias.value.replace(",", ".")) || 0); mostrarResultado(); });

  function mostrarResultado() {
    const distancia = typeof c.km === "number" ? c.km : null;
    if (!distancia) {
      resultado.replaceChildren(el("p", { class: "vazio" }, "Escreva a origem e o destino (ou o KM) para ver os valores."));
      return;
    }
    const linhas = P.calcular(distancia, c.dias || 0);
    const escolhido = linhas.find(r => r.tipo.codigo === c.tipo);
    const rotulos = ["Tipo", "Descrição", "R$/km", "Frete carregado", `R$/km vazio (${P.tabela().percentualVazio}%)`,
      "KM vazio", "Diárias", "Ida carregada + volta vazia"];
    resultado.replaceChildren(
      el("p", { class: "calc-titulo" }, `Para ${K.formatar(distancia)} km` + (c.dias ? ` e ${plural(c.dias, "diária", "diárias")}` : "") +
        " — toque no tipo do conjunto para escolher:"),
      el("div", { class: "rolagem" }, el("table", { class: "calc-tabela" },
        el("thead", {}, el("tr", {}, rotulos.map((h, i) => el("th", { class: i >= 2 ? "numero" : "" }, h)))),
        el("tbody", {}, linhas.map(r => el("tr", {
          class: r.tipo.codigo === c.tipo ? "escolhido" : "", tabindex: "0", role: "button", "aria-pressed": String(r.tipo.codigo === c.tipo),
          onclick: () => { c.tipo = r.tipo.codigo; mostrarResultado(); },
          onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); c.tipo = r.tipo.codigo; mostrarResultado(); } } },
          el("td", {}, el("b", {}, r.tipo.codigo)), el("td", { class: "calc-desc" }, r.tipo.descricao),
          // o rótulo de cada número vai junto: no celular a linha vira um bloco
          [[P.reais(r.tipo.valorKm), "calc-porkm"], [P.reais(r.carregado)], [P.reais(r.porKmVazio)], [P.reais(r.kmVazio), "forte"],
            [r.tipo.diaria == null ? "—" : P.reais(r.diarias), c.dias ? "" : "calc-sem-diaria"], [P.reais(r.total)]]
            .map(([v, classe = ""], i) => el("td", { class: `numero ${classe}`, dataset: { rotulo: rotulos[i + 2] } }, v))))))),
      escolhido ? el("div", { class: "calc-escolhido" },
        el("p", {}, el("b", {}, `${escolhido.tipo.codigo} — ${escolhido.tipo.descricao}: `),
          `KM vazio ${K.formatar(distancia)} km × ${P.reais(escolhido.porKmVazio)} = `, el("b", {}, P.reais(escolhido.kmVazio)),
          ` · carregado ${P.reais(escolhido.carregado)}`),
        el("button", { type: "button", class: "primario", onclick: () => lancar(escolhido, distancia) }, "Lançar como KM vazio no Controle"))
        : null);
  }
  mostrarResultado();
  verMapa();

  return el("div", { class: "km" },
    el("section", { class: "cartao" },
      lista("calc-lugares", lugares),
      el("div", { class: "form" },
        el("div", { class: "linha-2" },
          campo("Origem", origem, { nome: "calc-origem" }),
          campo("Destino", destino, { nome: "calc-destino" })),
        campo("Caminho", escolhaDoCaminho(() => calcular()), { nome: "calc-caminho",
          dica: "Só por BR: o conjunto com AET só anda em rodovia federal — o KM sai pelo caminho que fica na BR, mesmo mais longo." }),
        el("div", { class: "linha-2" },
          campo("KM (da origem ao destino)", el("div", {}, el("div", { class: "km-linha" }, km, el("span", { class: "km-un" }, "km"), mapa), estado),
            { nome: "calc-km" }),
          campo("Diárias (dias parados depois das 24h de free time)", dias, { nome: "calc-dias" })))),
    el("section", { class: "cartao" }, resultado),
    el("p", { class: "dica" }, `Os valores vêm da aba Tabela de preços. KM vazio = ${P.tabela().percentualVazio}% do valor do KM.`));
}

/** A conta escolhida vira uma linha do Controle (a tabela é criada, se não
 *  tem; as colunas que faltam, acrescentadas). */
function lancar(r, distancia) {
  const c = ui.calc;
  if (!K.tabela()) K.criar({ arquivo: "", aba: "KM vazio", colunas: K.COLUNAS_PADRAO, linhas: [] });
  K.acrescentarColunasDeValor();
  const t = K.tabela();
  const l = K.novaLinha();
  const rota = K.colunasDaRota(t), valor = K.colunasDoValor(t), iKm = K.colunaKm(t);
  const por = (i, v) => { if (i >= 0) K.editar(l.id, i, v); };
  por(rota.origem, c.origem || "");
  por(rota.destino, c.destino || "");
  por(iKm, String(distancia));
  por(valor.tipo, r.tipo.codigo);
  por(valor.porKm, P.comoCelula(r.porKmVazio));
  por(valor.valor, P.comoCelula(r.kmVazio));
  ui.kmAba = "controle";
  limparFiltrosKm();
  ui.kmLimite = Math.max(ui.kmLimite, t.linhas.length);
  redesenhar();
  mostrarLinha(l.id)?.classList.add("acabou-de-entrar");
  avisar(`Linha lançada no Controle: ${r.tipo.codigo}, ${K.formatar(distancia)} km, ${P.reais(r.kmVazio)}. Complete a frota e o motorista.`, { tempo: 9000 });
}

// ── a aba Tabela de preços ───────────────────────────────────────────────────

function tabelaDePrecos() {
  const p = P.tabela();
  const dinheiro = n => n == null ? "" : P.comoCelula(n);
  const pct = entrada("pct-vazio", String(p.percentualVazio).replace(".", ","), { inputmode: "decimal", "aria-label": "Porcentagem do KM vazio" });
  pct.addEventListener("change", () => {
    if (!P.editarPercentual(pct.value)) { avisar("Use um número de 0 a 100."); pct.value = String(P.tabela().percentualVazio); return; }
    redesenharCorpo();
    avisar(`KM vazio agora é ${P.tabela().percentualVazio}% do valor do KM.`);
  });

  const linhas = p.tipos.map((tipo, i) => {
    const vazio = el("td", { class: "numero calculado" }, P.reais(P.porKmVazio(tipo)));
    const celula = (campo, valor, numero = false) => el("td", {}, el("input", {
      value: valor, class: numero ? "numero" : "", inputmode: numero ? "decimal" : null, "aria-label": campo,
      onchange: e => {
        if (!P.editarTipo(i, campo, e.target.value)) {
          avisar(campo === "codigo" ? "O código não pode ficar vazio nem repetir outro." : "Use só o número, ex.: 24,00.");
          const atual = P.tabela().tipos[i][campo];
          e.target.value = numero ? dinheiro(atual) : atual;
          return;
        }
        const atual = P.tabela().tipos[i];
        if (numero) e.target.value = dinheiro(atual[campo]);
        if (campo === "codigo") e.target.value = atual.codigo;
        vazio.textContent = P.reais(P.porKmVazio(atual));
      },
    }));
    return el("tr", {},
      celula("codigo", tipo.codigo), celula("descricao", tipo.descricao),
      celula("valorKm", dinheiro(tipo.valorKm), true), vazio,
      celula("diaria", dinheiro(tipo.diaria), true), celula("locacao", dinheiro(tipo.locacao), true),
      el("td", {}, el("button", { type: "button", class: "del", title: "Excluir o tipo", "aria-label": "Excluir o tipo", onclick: () => {
        const guardado = P.excluirTipo(i);
        redesenharCorpo();
        avisar(`Tipo ${guardado.tipo.codigo} excluído.`, { acao: () => { P.devolverTipo(guardado); redesenharCorpo(); }, tempo: 8000 });
      } }, icone("fechar"))));
  });

  return el("div", { class: "km" },
    el("section", { class: "cartao" },
      el("div", { class: "km-ferramentas" },
        el("label", { class: "pct-linha", for: "f-pct-vazio" }, "KM vazio = ", pct, " % do valor do KM"),
        el("span", { class: "vao" }),
        P.editada() ? el("button", { type: "button", class: "mini", onclick: () => confirmar("Voltar à tabela original?",
          "Os preços voltam aos da tabela de 01/12/2026 (a da imagem), e o que foi mudado aqui se perde.", "Voltar à original",
          () => { P.voltarAoOriginal(); redesenharCorpo(); avisar("Tabela de preços de volta à original."); }) }, "Voltar à tabela original") : null,
        el("button", { type: "button", class: "mini", onclick: () => { P.novoTipo(); redesenharCorpo(); } }, "+ Tipo")),
      el("div", { class: "rolagem" }, el("table", { class: "km-tabela precos-tabela" },
        el("colgroup", {}, ["13ch", "28ch", "13ch", "13ch", "13ch", "14ch", "36px"].map(w => el("col", { style: `width:${w}` }))),
        el("thead", {}, el("tr", {}, ["Tipo", "Descrição", "Valor KM máximo", `KM vazio (${p.percentualVazio}%)`, "Valor diária", "Locação"]
          .map((h, i) => el("th", { class: i >= 2 ? "numero" : "" }, h)), el("th"))),
        el("tbody", {}, linhas))),
      el("p", { class: "dica" }, "Premissa de cobrança: free time de 24h após a chegada no cliente; KM vazio cobrado " +
        `${p.percentualVazio}% do valor do KM. Mudar um preço aqui não muda as linhas já calculadas no Controle — ` +
        "lá, o Recalcular R$ refaz com a tabela de agora.")));
}
