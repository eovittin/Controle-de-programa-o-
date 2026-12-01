// A tela Controle de KM vazio (em Gestão): carregar a planilha, preencher na
// tabela, ver os totais e baixar de volta em Excel.

import { el, hoje, plural } from "./util.js";
import * as K from "./kmvazio.js";
import { lerArquivo, gerarXlsx, ErroPlanilha } from "./excel.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, confirmar, pronto, campo, entrada, lista, mostrarErros } from "./caixas.js";
import { icone, avisar, baixar } from "./ui.js";
import { calcularKm, ErroRota } from "./rota.js";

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

function importar(nomeArquivo, aba) {
  K.criar({ arquivo: nomeArquivo, aba: aba.nome, colunas: aba.tabela.colunas, linhas: aba.tabela.linhas });
  ui.buscaKm = "";
  ui.kmLimite = 300;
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
  ui.buscaKm = "";
  ui.kmLimite = Math.max(ui.kmLimite, t.linhas.length);
  redesenhar();
  const tr = document.querySelector(`.km-tabela tr[data-id="${l.id}"]`);
  if (!tr) return;
  tr.scrollIntoView({ block: "center" });
  const vazia = [...tr.querySelectorAll("input")].find(i => !i.value) || tr.querySelector("input");
  vazia?.focus();
}

export const kmvazio = {
  titulo: "Controle de KM vazio",
  get nova() {
    return K.tabela() ? { rotulo: "Nova linha", acao: adicionarLinha } : { rotulo: "Carregar planilha", acao: carregar };
  },
  barra() {
    const t = K.tabela();
    if (!t) return null;
    return el("div", { class: "barra" },
      el("input", {
        type: "search", class: "busca", value: ui.buscaKm, "aria-label": "Buscar nas linhas",
        placeholder: "Buscar frota, motorista, data…",
        oninput: e => { ui.buscaKm = e.target.value; redesenharCorpo(); },
      }),
      el("span", { class: "km-origem" }, t.arquivo ? `${t.arquivo}${t.aba ? " · " + t.aba : ""}` : "Tabela feita aqui"),
      el("button", { type: "button", onclick: baixarExcel }, icone("baixar"), "Baixar Excel"),
      el("button", { type: "button", onclick: carregar }, "Trocar planilha"));
  },
  corpo() {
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

function tabelaDaTela(t) {
  const deNumero = K.colunasDeNumero(t);
  const iKm = K.colunaKm(t, deNumero);
  // com Origem, Destino e a coluna de KM, o KM se calcula pela estrada (o
  // mesmo cálculo das mobilizações)
  const { origem: iOrigem, destino: iDestino } = K.colunasDaRota(t);
  const pelaEstrada = iOrigem >= 0 && iDestino >= 0 && iKm >= 0;
  const temRota = l => (l.c[iOrigem] || "").trim() && (l.c[iDestino] || "").trim();
  const faltando = pelaEstrada ? t.linhas.filter(l => temRota(l) && !(l.c[iKm] || "").trim()) : [];
  const visiveis = t.linhas.filter(l => K.casaBusca(l, ui.buscaKm));
  const mostrar = visiveis.slice(0, ui.kmLimite);
  const posicao = new Map(t.linhas.map((l, i) => [l.id, i + 1]));
  const iFrota = t.colunas.findIndex(c => /^frota/i.test(c.trim()));

  // os números do alto e o rodapé se refazem a cada célula mudada, sem
  // redesenhar a tabela (o cursor não sai do lugar)
  const kmNum = el("b", {});
  const somas = t.colunas.map((_, i) => deNumero[i] ? el("td", { class: "soma" }) : el("td"));
  function atualizar() {
    const tot = K.totais(t, visiveis, deNumero);
    if (iKm >= 0) kmNum.textContent = K.formatar(tot[iKm]);
    somas.forEach((td, i) => { if (deNumero[i]) td.textContent = K.formatar(tot[i]); });
  }

  // largura de cada coluna pelo que cabe nela
  const largura = t.colunas.map((c, i) => Math.min(36, Math.max(6, c.length + 2,
    ...t.linhas.slice(0, 300).map(l => (l.c[i] || "").length + 1))));

  // sugestões ao preencher: o que já foi escrito na coluna (não nas de
  // número nem na de data)
  const comSugestao = t.colunas.map((c, i) => !deNumero[i] && !/^(data|dia)\b/.test(c.trim().toLowerCase()));
  const listas = t.colunas.map((_, i) => comSugestao[i] ? lista(`km-sug-${i}`, K.sugestoesDaColuna(t, i)) : null);

  /** O KM da linha pela estrada; o campo mostra que está calculando. */
  async function calcularLinha(l, tr) {
    if (!temRota(l)) return;
    const campoKm = tr.querySelector(`input[data-col="${iKm}"]`);
    campoKm.classList.add("calculando");
    campoKm.placeholder = "calculando…";
    try {
      const r = await calcularKm(l.c[iOrigem], l.c[iDestino]);
      K.editar(l.id, iKm, String(r.km));
      campoKm.value = String(r.km);
      campoKm.title = `${r.origem} → ${r.destino}: ${r.km} km pela estrada`;
      atualizar();
    } catch (e) {
      avisar(e instanceof ErroRota ? e.message : "Não deu para calcular o KM agora (sem internet?). Digite o KM ou tente de novo.", { tempo: 9000 });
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
        onchange: e => {
          K.editar(l.id, i, e.target.value);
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
          else if (!ui.buscaKm) adicionarLinha();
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
    return tr;
  }

  const frotas = iFrota >= 0 ? new Set(visiveis.map(l => (l.c[iFrota] || "").trim().toUpperCase()).filter(Boolean)).size : 0;
  const nums = el("div", { class: "nums nums-km" },
    el("div", { class: "num" }, el("b", {}, String(visiveis.length)),
      el("span", {}, ui.buscaKm ? `linhas na busca (de ${t.linhas.length})` : visiveis.length === 1 ? "linha" : "linhas")),
    iKm >= 0 ? el("div", { class: "num" }, kmNum, el("span", {}, `${t.colunas[iKm]} (total)`)) : null,
    iFrota >= 0 ? el("div", { class: "num" }, el("b", {}, String(frotas)), el("span", {}, frotas === 1 ? "frota" : "frotas")) : null);
  atualizar();

  const botaoFaltando = faltando.length ? el("button", { type: "button", class: "mini forte",
    onclick: e => calcularFaltando(faltando, e.currentTarget) }, `Calcular o KM que falta (${faltando.length})`) : null;

  async function calcularFaltando(lista, botao) {
    botao.disabled = true;
    let feitas = 0;
    const naoAchou = [];
    for (const [n, l] of lista.entries()) {
      botao.textContent = `Calculando ${n + 1} de ${lista.length}…`;
      try {
        K.editar(l.id, iKm, String((await calcularKm(l.c[iOrigem], l.c[iDestino])).km));
        feitas++;
      } catch (e) {
        if (!(e instanceof ErroRota)) {
          avisar("Não deu para calcular agora (sem internet?). Tente de novo depois.", { tempo: 9000 });
          break;
        }
        naoAchou.push(e.message);
      }
    }
    redesenharCorpo();
    if (feitas || naoAchou.length) {
      avisar(`KM calculado em ${plural(feitas, "linha", "linhas")}` +
        (naoAchou.length ? `; em ${plural(naoAchou.length, "linha", "linhas")} não deu — ${naoAchou[0]}` : "") + ".", { tempo: 12000 });
    }
  }

  return el("div", { class: "km" },
    nums,
    el("section", { class: "cartao tabela-km" },
      listas,
      el("div", { class: "km-ferramentas" },
        pelaEstrada ? el("span", { class: "dica" }, `${t.colunas[iKm]} se calcula sozinho pela estrada, com Origem e Destino preenchidos.`) : null,
        el("span", { class: "vao" }),
        botaoFaltando,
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
      !visiveis.length ? el("p", { class: "vazio" }, ui.buscaKm ? "Nenhuma linha com essa busca." : "Nenhuma linha ainda.") : null,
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
