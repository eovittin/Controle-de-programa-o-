// A tela Relação de frotas (em Gestão): a planilha "Relação de Frotas" do
// Excel aberta aqui — os números do alto (aluguel, particular, contrato não
// cadastrado, em posse de outra unidade, disponíveis), uma tabela por aba
// (relação geral, cavalos, implementos, homem × frota) com busca e filtro, e
// a ficha de cada bem com o conjunto: o motorista e as carretas.
//
// Dá para editar aqui: o bem pela ficha (Editar), a tabela inteira (Editar
// tabela: cada célula vira campo), e acrescentar ou tirar linhas e colunas.
// No homem × frota, o cartão Disponíveis diz quem está livre.

import { el, hoje, plural, brData, normalizaFrota } from "./util.js";
import * as F from "./frotas.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, confirmar, abrirFormulario, campo, entrada } from "./caixas.js";
import { icone, avisar, baixar, segmentos } from "./ui.js";
import { lerArquivo, gerarXlsx, ErroPlanilha } from "./excel.js";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PRIVADO = "A planilha é lida aqui, no navegador, e fica guardada só neste aparelho: não vai para o GitHub. " +
  "Vai junto no backup e no link para outro aparelho.";

/** O nome da aba no seletor: o do tipo ("Cavalos"); duas do mesmo tipo, ou
 *  uma que o site não conhece, ficam com o nome da planilha. */
function nomesDasAbas(rel) {
  return rel.abas.map(a => {
    const t = F.TIPOS[a.tipo];
    return t.rotulo && rel.abas.filter(b => b.tipo === a.tipo).length === 1 ? t.rotulo : a.nome;
  });
}

const abaNaTela = rel => rel.abas[Math.min(ui.abaFrotas, rel.abas.length - 1)] || rel.abas[0];

function filtroDa(aba) {
  const lista = F.filtros(aba);
  return lista.find(f => f.id === ui.filtroFrotas) || lista[0];
}

/** As linhas da aba que aparecem: com a busca e o filtro, do menor bem ao maior. */
function visiveis(aba) {
  const f = filtroDa(aba), jb = F.colunaDoBem(aba);
  return F.ordenar(aba, aba.linhas.filter(l => f.passa(l) && F.casaBusca(l, ui.buscaFrotas, jb >= 0 ? l[jb] : "")));
}

function mudarAba(i) {
  ui.abaFrotas = i;
  ui.filtroFrotas = "todos";
  redesenhar();
}

export const frotas = {
  titulo: "Relação de frotas",
  barra() {
    const rel = F.relacao();
    if (!rel) return null;
    const aba = abaNaTela(rel);
    const nomes = nomesDasAbas(rel);
    return el("div", { class: "barra" },
      segmentos(rel.abas.map((a, i) => [String(i), `${nomes[i]} (${a.linhas.length})`]), String(rel.abas.indexOf(aba)),
        v => mudarAba(Number(v)), { rotulo: "Aba da planilha" }),
      el("input", {
        type: "search", class: "busca", value: ui.buscaFrotas, "aria-label": "Buscar na relação",
        placeholder: "Buscar bem, placa, motorista, modelo…",
        oninput: e => { ui.buscaFrotas = e.target.value; redesenharCorpo(); },
      }),
      el("select", { "aria-label": "Mostrar", onchange: e => { ui.filtroFrotas = e.target.value; redesenharCorpo(); } },
        F.filtros(aba).map(f => el("option", { value: f.id, selected: f.id === filtroDa(aba).id }, f.rotulo))),
      el("button", { type: "button", class: ui.editarFrotas ? "primario" : "", "aria-pressed": String(ui.editarFrotas),
        title: ui.editarFrotas ? "Sair da edição" : "Cada célula vira campo: mude e passe para a próxima (salva sozinho)",
        onclick: () => { ui.editarFrotas = !ui.editarFrotas; redesenhar(); } },
      ui.editarFrotas ? "Concluir edição" : [icone("editar"), "Editar tabela"]),
      el("button", { type: "button", onclick: exportar }, icone("baixar"), "Excel"));
  },
  corpo() {
    const rel = F.relacao();
    if (!rel) return boasVindas();
    const aba = abaNaTela(rel), iAba = rel.abas.indexOf(aba);
    const linhas = visiveis(aba);
    return el("div", { class: "frotas" },
      numerosDoAlto(rel),
      aba.tipo === "motoristas" ? cartaoDisponiveis(rel) : null,
      el("section", { class: "cartao frotas-cartao" + (ui.editarFrotas ? " editando" : "") },
        ui.editarFrotas ? el("p", { class: "frotas-editando" }, el("b", {}, "Editando a tabela. "),
          "Mude a célula e saia dela: salva sozinho. Enter desce para a linha de baixo. ✎ no título renomeia ou tira a coluna; × tira a linha.") : null,
        linhas.length ? el("div", { class: "rolagem" }, tabela(rel, aba, linhas))
          : el("p", { class: "vazio frotas-vazio" }, ui.buscaFrotas ? `Nada com "${ui.buscaFrotas}" nesta aba.` : "Nenhuma linha com esse filtro."),
        el("div", { class: "frotas-pe" },
          el("span", { class: "dica" },
            linhas.length < aba.linhas.length ? `Mostrando ${linhas.length} de ${plural(aba.linhas.length, TIPOS_UM(aba), TIPOS_VARIOS(aba))}. ` : "",
            ui.editarFrotas ? "" : F.colunaDoBem(aba) >= 0 ? "Toque no bem para ver a ficha e editar." : "Toque na linha para editar."),
          el("span", { class: "vao" }),
          el("button", { type: "button", class: "mini forte", onclick: () => abrirEdicao([{ i: iAba, r: -1 }]) }, icone("mais"), "Linha"),
          el("button", { type: "button", class: "mini forte", onclick: () => abrirNovaColuna(iAba) }, icone("mais"), "Coluna"),
          el("button", { type: "button", class: "mini", onclick: escolher }, "Carregar planilha nova"))),
      el("p", { class: "frotas-origem" },
        rel.arquivo ? [el("b", {}, rel.arquivo), " · "] : null,
        `carregada em ${quando(rel.em)}`,
        rel.editadaEm && rel.editadaEm > rel.em ? `, editada aqui em ${quando(rel.editadaEm)}` : "",
        ". Fica só neste navegador: não vai para o GitHub. ",
        el("button", { type: "button", class: "link-acao", onclick: tirar }, "Tirar a relação deste navegador")));
  },
};

const TIPOS_UM = aba => F.TIPOS[aba.tipo].um;
const TIPOS_VARIOS = aba => F.TIPOS[aba.tipo].varios;

/** "2026-12-25T17:40:00Z" → "25/12/2026 às 14:40" (na hora daqui). */
function quando(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || d.getTime() === 0) return "—";
  const pad = n => String(n).padStart(2, "0");
  return `${brData(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── os números do alto ───────────────────────────────────────────────────────

/** Tocar no número mostra os bens dele na relação geral. */
function numerosDoAlto(rel) {
  const n = F.numeros(rel), disp = F.disponiveis(rel);
  const iGeral = Math.max(0, rel.abas.findIndex(a => a.tipo === "geral"));
  const iMot = rel.abas.findIndex(a => a.tipo === "motoristas");
  const ir = (i, filtro) => () => { ui.abaFrotas = i; ui.filtroFrotas = filtro; ui.buscaFrotas = ""; redesenhar(); };
  const num = (valor, rotulo, { sub = "", classe = "", acao = null, titulo = "" } = {}) => el(acao ? "button" : "div", {
    class: "num" + (acao ? " num-botao" : "") + (classe ? " " + classe : ""), ...(acao ? { type: "button", onclick: acao, title: titulo } : {}) },
  el("b", {}, String(valor)), el("span", {}, rotulo), sub ? el("small", {}, sub) : null);
  const [cat1, cat2] = n.categorias;
  return el("div", { class: "nums nums-frotas" },
    num(n.bens, n.bens === 1 ? "Bem na relação" : "Bens na relação", {
      sub: [n.cavalos ? plural(n.cavalos, "cavalo", "cavalos") : "", n.implementos ? plural(n.implementos, "implemento", "implementos") : ""].filter(Boolean).join(" · "),
      acao: ir(iGeral, "todos"), titulo: "Ver todos" }),
    cat1 ? num(cat1[1], cat1[0], { sub: cat2 ? `${cat2[1]} ${cat2[0]}` : "", acao: ir(iGeral, "cat:" + F.norm(cat1[0])), titulo: `Ver os de ${cat1[0]}` }) : null,
    num(n.pendentes, "Contrato não cadastrado", { classe: n.pendentes ? "aviso" : "bom", sub: n.pendentes ? "contrato de arrendamento" : "todos os contratos em dia",
      acao: n.pendentes ? ir(iGeral, "pendente") : null, titulo: "Ver os bens sem contrato cadastrado" }),
    num(n.fora, "Em posse de outra unidade", { sub: n.onde.slice(0, 3).map(([o, q]) => `${q} ${o}`).join(" · ") + (n.onde.length > 3 ? " · …" : ""),
      acao: n.fora ? ir(iGeral, "fora") : null, titulo: "Ver os bens em posse de outra unidade" }),
    disp ? num(disp.cavalos.length + disp.implementos.length, "Frotas disponíveis", {
      classe: disp.cavalos.length + disp.implementos.length + disp.motoristas.length ? "livre" : "",
      sub: [plural(disp.cavalos.length, "cavalo", "cavalos"), plural(disp.implementos.length, "implemento", "implementos"),
        plural(disp.motoristas.length, "motorista livre", "motoristas livres")].join(" · "),
      acao: ir(iMot, "todos"), titulo: "Ver os disponíveis no homem × frota" }) : null,
    iMot >= 0 ? num(n.motoristas, n.motoristas === 1 ? "Motorista" : "Motoristas", {
      classe: n.semMotorista ? "aviso" : "", sub: n.semMotorista ? `${plural(n.semMotorista, "frota", "frotas")} sem motorista` : `nas ${plural(n.frotas, "frota", "frotas")}`,
      acao: ir(iMot, n.semMotorista ? "semMotorista" : "todos"), titulo: "Ver o homem × frota" }) : null,
    n.inoperantes ? num(n.inoperantes, n.inoperantes === 1 ? "Inoperante" : "Inoperantes", { classe: "alerta", acao: ir(iGeral, "inoperante"), titulo: "Ver os inoperantes" }) : null);
}

// ── a tabela ─────────────────────────────────────────────────────────────────

const chip = (txt, cor) => el("span", { class: "chip-f c-" + cor }, txt);

const COR_CATEGORIA = v => /particular/.test(F.norm(v)) ? "roxo" : /aluguel/.test(F.norm(v)) ? "azul" : "cinza";

/** A célula pintada pelo que a coluna é. */
function celula(papel, v, { fora = false, abrirBem } = {}) {
  if (!v) return papel === "motorista" ? el("span", { class: "falta" }, "sem motorista") : "";
  switch (papel) {
    case "categoria": return chip(v, COR_CATEGORIA(v));
    case "contrato": {
      const c = F.contrato(v);
      return c === "pendente" ? chip("Não cadastrado", "laranja") : c === "ok" ? chip(v.toUpperCase(), "verde") : c === "na" ? chip("N/A", "cinza") : v;
    }
    case "status": return F.inoperante(v) ? chip(v, "vermelho") : v;
    case "posse": return fora ? chip(v, "ambar") : v;
    case "carreta": return el("button", { type: "button", class: "link-acao", title: `Abrir a ficha do bem ${v}`,
      onclick: e => { e.stopPropagation(); abrirBem(v); } }, v);
    default: return v;
  }
}

function tabela(rel, aba, linhas) {
  if (ui.editarFrotas) return tabelaEditando(rel, aba, linhas);
  const iAba = rel.abas.indexOf(aba), jb = F.colunaDoBem(aba);
  const papeis = aba.colunas.map((_, j) => F.papel(aba, j));
  const fora = F.foraDeCasa(aba);
  const abrirBem = b => abrirFichaFrota(b);
  const ordem = ordemDasColunas(aba);
  return el("table", { class: "frotas-tabela" },
    el("thead", {}, el("tr", {}, ordem.map(j => el("th", { scope: "col", class: papeis[j] }, aba.colunas[j].titulo)))),
    el("tbody", {}, linhas.map(l => {
      const bem = jb >= 0 ? l[jb] : "";
      // com o bem, a ficha (e nela, Editar); sem o bem (o motorista sem
      // frota), direto o formulário da linha
      const abre = bem ? () => abrirFichaFrota(bem) : () => abrirEdicao([{ i: iAba, r: aba.linhas.indexOf(l) }]);
      return el("tr", { tabindex: "0", "aria-label": bem ? `Bem ${bem}: abrir a ficha` : "Editar a linha", onclick: abre,
        onkeydown: e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abre(); } } },
      ordem.map(j => el(j === jb ? "th" : "td", { class: papeis[j], ...(j === jb ? { scope: "row" } : {}) },
        celula(papeis[j], l[j] || "", { fora: papeis[j] === "posse" && fora(l), abrirBem }))));
    })));
}

/** O bem vem na frente (e fica à vista quando a tabela rola para o lado). */
function ordemDasColunas(aba) {
  const jb = F.colunaDoBem(aba), ordem = aba.colunas.map((_, j) => j);
  if (jb > 0) ordem.unshift(...ordem.splice(jb, 1));
  return ordem;
}

/** A tabela em edição: cada célula é um campo, que salva ao sair dele. */
function tabelaEditando(rel, aba, linhas) {
  const iAba = rel.abas.indexOf(aba), jb = F.colunaDoBem(aba), ordem = ordemDasColunas(aba);
  const largura = aba.colunas.map((c, j) => Math.min(28, Math.max(6, c.titulo.length,
    ...aba.linhas.slice(0, 400).map(l => (l[j] || "").length)) + 1));
  const listas = listasDaAba(aba, `ed-${iAba}`);
  const doBem = l => jb >= 0 && l[jb] ? ` do bem ${l[jb]}` : "";

  const titulo = j => el("th", { scope: "col", class: j === jb ? "bem" : "" },
    el("button", { type: "button", class: "th-editar", title: "Renomear ou tirar a coluna", onclick: () => abrirColuna(iAba, j) },
      aba.colunas[j].titulo, el("span", { "aria-hidden": "true" }, " ✎")));
  const cabeca = el("thead", {}, el("tr", {}, ordem.map(titulo),
    el("th", { scope: "col", class: "tirar" }, el("span", { class: "so-leitor" }, "Tirar"))));

  const campoDa = (l, j) => el("input", {
    value: l[j] || "", size: largura[j], list: listas.id(j), "aria-label": aba.colunas[j].titulo + doBem(l), dataset: { col: j },
    onchange: e => {
      if (!F.editarCelula(iAba, aba.linhas.indexOf(l), j, e.target.value)) avisar(NAO_GUARDOU);
      e.target.value = l[j];
    },
    // Enter desce para a mesma coluna na linha de baixo (como no Excel)
    onkeydown: e => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const ao = e.target.closest("tr")[e.shiftKey ? "previousElementSibling" : "nextElementSibling"]?.querySelector(`input[data-col="${j}"]`);
      if (ao) ao.focus(); else e.target.blur();
    },
  });
  const celulaDa = (l, j) => el(j === jb ? "th" : "td", { class: j === jb ? "bem" : "", scope: j === jb ? "row" : null }, campoDa(l, j));
  const tirar = l => el("td", { class: "tirar" },
    el("button", { type: "button", class: "mini perigo-link", title: "Tirar a linha", "aria-label": "Tirar a linha" + doBem(l),
      onclick: () => tirarLinha(iAba, aba.linhas.indexOf(l)) }, "×"));
  const corpo = el("tbody", {}, linhas.map(l => el("tr", { class: "sem-ficha" }, ordem.map(j => celulaDa(l, j)), tirar(l))));

  return el("table", { class: "frotas-tabela tabela-editando" }, cabeca, corpo, listas.elementos);
}

/** As listas de escolha de cada coluna: os valores que já estão nela (a
 *  categoria, o status, a função...). Coluna de valor único (bem, placa)
 *  fica sem lista; as carretas sugerem os implementos. */
function listasDaAba(aba, prefixo) {
  const rel = F.relacao(), ids = {}, elementos = [];
  const implementos = rel.abas.filter(a => a.tipo === "implementos" || a.tipo === "geral")
    .flatMap(a => F.colunaDoBem(a) >= 0 ? a.linhas.map(l => l[F.colunaDoBem(a)]) : []);
  aba.colunas.forEach((c, j) => {
    const p = F.papel(aba, j);
    let valores;
    if (p === "carreta") valores = implementos;
    else if (p === "bem" || p === "placa") valores = [];
    else valores = aba.linhas.map(l => l[j]);
    valores = [...new Set(valores.filter(Boolean))];
    if (!valores.length || (p !== "carreta" && valores.length > 80)) return;
    ids[j] = `${prefixo}-${j}`;
    elementos.push(el("datalist", { id: ids[j] }, valores.sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })).map(v => el("option", { value: v }))));
  });
  return { id: j => ids[j] || null, elementos };
}

function tirarLinha(i, r) {
  const saiu = F.excluirLinha(i, r);
  if (!saiu) return;
  redesenharCorpo();
  avisar("Linha tirada.", { acao: () => { F.devolverLinha(saiu); redesenharCorpo(); }, tempo: 8000 });
}

async function exportar() {
  const rel = F.relacao();
  if (!rel) return;
  const aba = abaNaTela(rel);
  const linhas = visiveis(aba);
  if (!linhas.length) return avisar("Nada na tabela para baixar.");
  const { colunas, linhas: celulas } = F.planilha(aba, linhas);
  const nome = `relacao-de-frotas-${F.norm(aba.nome).replace(/ /g, "-") || "aba"}-${hoje()}.xlsx`;
  baixar(nome, await gerarXlsx({ aba: aba.nome, colunas, linhas: celulas }), XLSX);
}

// ── a ficha do bem ───────────────────────────────────────────────────────────

/** A ficha: tudo o que as abas dizem do bem e o conjunto (quem dirige, com que
 *  carretas; ou, se é carreta, quem puxa). */
export function abrirFichaFrota(bem) {
  const rel = F.relacao();
  if (!rel) return;
  const f = F.ficha(rel, bem);
  const abre = b => () => abrirFichaFrota(b);
  const linkBem = b => el("button", { type: "button", class: "link-acao", onclick: abre(b), title: `Abrir a ficha do bem ${b}` }, b);

  const valor = c => c.papel === "categoria" || c.papel === "contrato" || c.papel === "status" ? celula(c.papel, c.valor) : c.valor;
  const dados = f.campos.length
    ? el("dl", { class: "ficha-dados" }, f.campos.map(c => [el("dt", {}, c.titulo), el("dd", {}, valor(c))]))
    : el("p", { class: "vazio" }, `O bem ${f.bem} não está nas abas de bens da planilha.`);

  const carreta = b => {
    const r = F.resumoDoBem(rel, b);
    return el("li", {}, linkBem(b),
      el("span", {}, [r.placa, [r.nome, r.metragem && r.metragem !== "N/A" ? r.metragem : ""].filter(Boolean).join(" · ")].filter(Boolean).join(" — ") || "não está na planilha"),
      r.categoria ? celula("categoria", r.categoria) : null);
  };
  const conjunto = f.dirige.length ? el("section", { class: "ficha-secao" },
    el("h3", {}, "Conjunto"),
    f.dirige.map(c => el("div", { class: "conjunto-frota" },
      el("p", {}, el("b", {}, c.motorista || "Sem motorista"), c.funcao ? el("span", { class: "dica" }, ` · ${c.funcao.toLowerCase()}`) : null),
      c.carretas.length ? el("ul", { class: "carretas-frota" }, c.carretas.map(carreta)) : el("p", { class: "vazio" }, "Sem carreta no homem × frota.")))) : null;
  const puxa = f.puxa.length ? el("section", { class: "ficha-secao" },
    el("h3", {}, "Puxada por"),
    el("ul", { class: "carretas-frota" }, f.puxa.map(c => {
      const r = F.resumoDoBem(rel, c.frota);
      return el("li", {}, linkBem(c.frota), el("span", {}, [r.placa, c.motorista || "sem motorista"].filter(Boolean).join(" — ")));
    }))) : null;

  const motorista = f.dirige.find(c => c.motorista)?.motorista || "";
  const lugares = F.ondeEsta(rel, bem);
  const iBens = rel.abas.findIndex(a => a.tipo === "geral" && F.colunaDoBem(a) >= 0);
  abrir(`Bem ${f.bem}`, el("div", { class: "ficha-bem" },
    f.abas.length ? el("p", { class: "dica" }, `Na planilha: ${f.abas.join(", ")}.`) : null,
    dados, conjunto, puxa), [
    lugares.length
      ? el("button", { type: "button", onclick: () => abrirEdicao(lugares, { bem: f.bem }) }, icone("editar"), "Editar")
      : iBens >= 0 ? el("button", { type: "button", title: "Pôr este bem na relação geral",
        onclick: () => abrirEdicao([{ i: iBens, r: -1, bem: f.bem }], { bem: f.bem }) }, icone("mais"), "Pôr na relação") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", class: "primario", onclick: () => abrirFormulario(null,
      { frota: normalizaFrota(f.bem.replace(/^0+(?=\d)/, "")), responsavel: motorista, data: hoje() },
      { voltar: abre(bem) }) }, "+ Programar"),
  ]);
}

// ── editar ───────────────────────────────────────────────────────────────────

const NAO_GUARDOU = "O navegador não deixou guardar. Janela anônima ou memória cheia?";

/** O formulário das linhas: as do bem em cada aba (pela ficha), uma linha só
 *  (o motorista sem frota) ou uma linha nova (r = -1). Cada aba é um grupo,
 *  com todos os campos dela; o que muda aqui fica neste navegador. */
function abrirEdicao(lugares, { bem = "" } = {}) {
  const rel = F.relacao();
  if (!rel) return;
  const nova = lugares.length === 1 && lugares[0].r < 0;
  const nomes = nomesDasAbas(rel);
  const grupos = lugares.map(({ i, r, bem: preencher }, k) => {
    const aba = rel.abas[i], linha = r >= 0 ? aba.linhas[r] : [], jb = F.colunaDoBem(aba);
    const listas = listasDaAba(aba, `fr-${k}`);
    return el("fieldset", { class: "grupo-form", dataset: { k } },
      el("legend", {}, nomes[i]),
      el("div", { class: "linha-2" }, aba.colunas.map((c, j) => campo(c.titulo,
        entrada(`fr-${k}-${j}`, r >= 0 ? linha[j] : j === jb && preencher ? preencher : "", { list: listas.id(j), autofocus: k === 0 && j === (jb >= 0 ? jb : 0) && nova ? "" : null })))),
      el("small", { class: "erro", role: "alert" }),
      r >= 0 ? el("p", { class: "tirar-linha" }, el("button", { type: "button", class: "perigo-link", onclick: () => {
        fechar();
        tirarLinha(i, r);
      } }, `Tirar esta linha de ${nomes[i].toLowerCase()}`)) : null,
      listas.elementos);
  });
  const form = el("form", { class: "form form-frota", onsubmit: e => { e.preventDefault(); salvar(); } },
    el("p", { class: "dica" }, nova ? "A linha entra no fim da aba." : "Muda só aqui, neste navegador. Carregar a planilha de novo troca tudo pela planilha."),
    grupos);
  const salvar = () => {
    const valores = lugares.map(({ i }, k) => rel.abas[i].colunas.map((_, j) => form.querySelector(`#f-fr-${k}-${j}`).value));
    let erro = false;
    lugares.forEach(({ i }, k) => {
      const e = F.conferirLinha(rel.abas[i], valores[k]).linha || "";
      grupos[k].querySelector(":scope > .erro").textContent = e;
      if (e && !erro) { erro = true; grupos[k].querySelector("input")?.focus(); }
    });
    if (erro) return;
    let ok = true;
    lugares.forEach(({ i, r }, k) => { ok = (r >= 0 ? F.editarLinha(i, r, valores[k]) : F.novaLinha(i, valores[k]) >= 0) && ok; });
    fechar();
    redesenhar();
    if (!ok) return avisar(NAO_GUARDOU, { tempo: 10000 });
    avisar(nova ? "Linha acrescentada." : "Salvo.");
    // de volta à ficha (com o número novo, se mudou)
    if (bem) {
      const { i } = lugares[0], jb = F.colunaDoBem(rel.abas[i]);
      setTimeout(() => abrirFichaFrota(jb >= 0 && valores[0][jb] ? valores[0][jb] : bem), 300);
    }
  };
  abrir(nova ? `Nova linha em ${nomes[lugares[0].i].toLowerCase()}` : bem ? `Editar o bem ${bem}` : "Editar a linha", form, [
    el("button", { type: "button", onclick: () => { fechar(); if (bem && !nova) setTimeout(() => abrirFichaFrota(bem), 300); } }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, nova ? "Acrescentar" : "Salvar"),
  ]);
}

/** + Coluna: o nome; a coluna entra no fim, vazia, e a tabela fica em edição
 *  para preencher. */
function abrirNovaColuna(i) {
  const rel = F.relacao(), aba = rel?.abas[i];
  if (!aba) return;
  const nome = entrada("col-nome", "", { autofocus: "", maxlength: 80, placeholder: "Ex.: Telefone, Escala, Base" });
  const form = el("form", { class: "form", onsubmit: e => { e.preventDefault(); criar(); } },
    campo("Nome da coluna", nome, { nome: "nome", dica: `Entra no fim de ${nomesDasAbas(rel)[i].toLowerCase()}, vazia. Depois é só preencher na tabela.` }));
  const criar = () => {
    const r = F.novaColuna(i, nome.value);
    if (r.erro) {
      form.querySelector(".erro").textContent = r.erro;
      return nome.focus();
    }
    fechar();
    ui.editarFrotas = true;
    redesenhar();
    avisar(`Coluna ${aba.colunas[r.j].titulo} criada. Preencha na tabela.`);
    // o primeiro campo da coluna nova, à vista
    const c = document.querySelector(`.tabela-editando input[data-col="${r.j}"]`);
    if (c) { c.scrollIntoView({ block: "nearest", inline: "center" }); c.focus({ preventScroll: true }); }
  };
  abrir("Nova coluna", form, [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: criar }, "Criar coluna"),
  ]);
}

/** O ✎ do título: renomear ou tirar a coluna (a do bem só muda o nome). */
function abrirColuna(i, j) {
  const rel = F.relacao(), aba = rel?.abas[i];
  if (!aba?.colunas[j]) return;
  const doBem = j === F.colunaDoBem(aba);
  const preenchidas = aba.linhas.filter(l => l[j]).length;
  const nome = entrada("col-nome", aba.colunas[j].titulo, { autofocus: "", maxlength: 80 });
  const form = el("form", { class: "form", onsubmit: e => { e.preventDefault(); salvar(); } },
    campo("Nome da coluna", nome, { nome: "nome",
      dica: doBem ? "É a coluna do bem: muda o nome, mas não sai (é por ela que o site acha cada bem)."
        : `${plural(preenchidas, "linha preenchida", "linhas preenchidas")} nesta coluna.` }));
  const salvar = () => {
    const r = F.renomearColuna(i, j, nome.value);
    if (r.erro) { form.querySelector(".erro").textContent = r.erro; return nome.focus(); }
    fechar();
    redesenhar();
  };
  abrir("Coluna", form, [
    doBem ? null : el("button", { type: "button", class: "perigo-link", onclick: () => {
      const saiu = F.excluirColuna(i, j);
      fechar();
      if (saiu.erro) return avisar(saiu.erro);
      redesenhar();
      avisar(`A coluna ${saiu.col.titulo} saiu.`, { acao: () => { F.devolverColuna(saiu); redesenhar(); }, tempo: 10000 });
    } }, "Tirar a coluna"),
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, "Salvar"),
  ]);
}

// ── disponíveis (no homem × frota) ───────────────────────────────────────────

const PRIMEIROS = 8;

/** Quem está livre: cavalo sem motorista, implemento que nenhum conjunto
 *  puxa, motorista sem frota. Inoperante não conta (vem no pé). */
function cartaoDisponiveis(rel) {
  const d = F.disponiveis(rel);
  if (!d) return null;
  const bemLink = b => el("button", { type: "button", class: "link-acao disp-bem", onclick: () => abrirFichaFrota(b), title: `Abrir a ficha do bem ${b}` }, b);
  const corta = lista => ui.dispTudo ? lista : lista.slice(0, PRIMEIROS);
  const mais = lista => lista.length > PRIMEIROS && !ui.dispTudo
    ? el("li", {}, el("button", { type: "button", class: "link-acao", onclick: () => { ui.dispTudo = true; redesenharCorpo(); } }, `+ ${lista.length - PRIMEIROS} — ver todos`)) : null;
  const vazio = txt => el("li", { class: "disp-nada" }, txt);
  const bens = (lista, nada) => el("ul", { class: "disp-lista" },
    lista.length ? corta(lista).map(b => el("li", {}, bemLink(b.bem),
      el("span", {}, [b.placa, b.nome].filter(Boolean).join(" · ")),
      b.posse ? chip(`em ${b.posse}`, "ambar") : null,
      b.carretas?.length ? el("small", {}, `com ${b.carretas.join(", ")}`) : null)) : vazio(nada),
    mais(lista));
  const motoristas = el("ul", { class: "disp-lista" },
    d.motoristas.length ? corta(d.motoristas).map(m => el("li", {},
      el("button", { type: "button", class: "link-acao disp-nome", onclick: () => abrirEdicao([{ i: m.i, r: m.r }]), title: "Editar a linha (dar uma frota)" }, m.nome),
      m.funcao ? el("span", {}, m.funcao.toLowerCase()) : null,
      m.frota ? chip(`frota ${m.frota} inoperante`, "vermelho") : null)) : vazio("Todos com frota."),
    mais(d.motoristas));
  const col = (titulo, n, lista, classe) => el("div", { class: "disp-col " + classe },
    el("h3", {}, titulo, el("b", {}, String(n))), lista);
  return el("section", { class: "cartao disponiveis" },
    el("header", { class: "disp-cab" },
      el("h2", {}, "Disponíveis"),
      el("span", { class: "dica" }, "Pelo homem × frota: cavalo sem motorista, implemento que nenhum conjunto puxa e motorista sem frota."),
      ui.dispTudo ? el("button", { type: "button", class: "mini", onclick: () => { ui.dispTudo = false; redesenharCorpo(); } }, "Ver menos") : null),
    el("div", { class: "disp-grade" },
      col("Cavalos", d.cavalos.length, bens(d.cavalos, "Todos com motorista."), "d-cavalos"),
      col("Implementos", d.implementos.length, bens(d.implementos, "Todos atrelados."), "d-implementos"),
      col("Motoristas", d.motoristas.length, motoristas, "d-motoristas")),
    d.inoperantes.length ? el("p", { class: "disp-pe" }, el("b", {}, `Fora da conta, ${plural(d.inoperantes.length, "inoperante", "inoperantes")}: `),
      d.inoperantes.map((b, k) => [k ? ", " : "", bemLink(b.bem)])) : null);
}

// ── carregar a planilha ──────────────────────────────────────────────────────

function boasVindas() {
  return el("div", { class: "cartao boas-vindas" },
    el("h2", {}, "Nenhuma relação de frotas carregada"),
    el("p", {}, "Carregue a planilha da relação de frotas (.xlsx). O site mostra cada aba numa tabela — a relação geral, os cavalos, " +
      "os implementos e o homem × frota —, com busca, filtros e os números do alto: aluguel e particular, contrato não cadastrado, " +
      "em posse de outra unidade, frotas sem motorista."),
    el("p", {}, "Tocar no bem abre a ficha dele, com tudo o que a planilha diz e o conjunto: o motorista e as carretas."),
    el("p", { class: "dica" }, PRIVADO),
    el("div", { class: "botoes" },
      el("button", { type: "button", class: "primario", onclick: escolher }, "Carregar planilha (.xlsx)")));
}

// o campo de arquivo, um só para a tela
const arquivo = el("input", { type: "file", accept: ".xlsx,.xlsm,.csv", hidden: true, "aria-hidden": "true" });
document.body.append(arquivo);
arquivo.addEventListener("change", async () => {
  const f = arquivo.files[0];
  arquivo.value = "";
  if (!f) return;
  const lendo = avisar("Lendo a planilha…", { tempo: 30000 });
  try {
    const { relacao, deFora } = F.daPlanilha(await lerArquivo(new Uint8Array(await f.arrayBuffer()), f.name), f.name);
    if (!F.temBens(relacao)) {
      return avisar("Não achei a relação de frotas nessa planilha: ela precisa de uma aba com a coluna Bem (ou Frota) " +
        "e a Placa, ou da aba homem × frota (Nome e Frota).", { tempo: 10000 });
    }
    conferir(relacao, deFora);
  } catch (e) {
    avisar(e instanceof ErroPlanilha ? e.message : "Não deu para ler esse arquivo. É uma planilha .xlsx?", { tempo: 10000 });
  } finally {
    lendo.remove();
  }
});
const escolher = () => arquivo.click();

function conferir(rel, deFora) {
  const atual = F.relacao();
  const nomes = nomesDasAbas(rel);
  abrir("Relação de frotas da planilha", el("div", { class: "form" },
    el("p", { class: "dica quebra" }, rel.arquivo),
    el("ul", { class: "abas-lidas" }, rel.abas.map((a, i) => el("li", {},
      el("b", {}, a.nome), F.norm(nomes[i]) !== F.norm(a.nome) ? ` (${nomes[i].toLowerCase()})` : "", ` — ${plural(a.linhas.length, F.TIPOS[a.tipo].um, F.TIPOS[a.tipo].varios)}`))),
    deFora.length ? el("p", { class: "dica" }, `Sem tabela, ficaram de fora: ${deFora.join(", ")}.`) : null,
    atual ? el("p", {}, `A relação de agora${atual.arquivo ? ` (${atual.arquivo})` : ""}, carregada em ${quando(atual.em)}, será trocada por esta.`,
      atual.editadaEm && atual.editadaEm > atual.em ? el("b", {}, " O que foi editado aqui (células, linhas e colunas) sai junto: vale a planilha nova.") : "") : null,
    el("p", { class: "dica" }, PRIVADO)), [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: () => {
      if (!F.guardar(rel)) avisar("O navegador não deixou guardar. Janela anônima ou memória cheia?", { tempo: 10000 });
      fechar();
      ui.abaFrotas = 0;
      ui.filtroFrotas = "todos";
      ui.buscaFrotas = "";
      ui.editarFrotas = false;
      redesenhar();
      const n = F.numeros(rel);
      avisar(`Relação de frotas carregada: ${plural(n.bens, "bem", "bens")}` + (n.frotas ? ` e ${plural(n.frotas, "frota", "frotas")} no homem × frota.` : "."));
    } }, atual ? "Trocar a relação" : "Carregar"),
  ]);
}

function tirar() {
  confirmar("Tirar a relação de frotas?", "A relação some deste navegador (a planilha no seu computador continua). Para ver de novo, carregue a planilha.",
    "Tirar", () => { F.remover(); ui.editarFrotas = false; redesenhar(); avisar("A relação de frotas saiu deste navegador."); }, { perigo: true });
}
