// A tela Relação de frotas (em Gestão): a planilha "Relação de Frotas" do
// Excel aberta aqui — os números do alto (aluguel, particular, contrato não
// cadastrado, em posse de outra unidade), uma tabela por aba (relação geral,
// cavalos, implementos, homem × frota) com busca e filtro, e a ficha de cada
// bem com o conjunto: o motorista e as carretas.

import { el, hoje, plural, brData, normalizaFrota } from "./util.js";
import * as F from "./frotas.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, confirmar, abrirFormulario } from "./caixas.js";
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
      el("button", { type: "button", onclick: exportar }, icone("baixar"), "Excel"));
  },
  corpo() {
    const rel = F.relacao();
    if (!rel) return boasVindas();
    const aba = abaNaTela(rel);
    const linhas = visiveis(aba);
    return el("div", { class: "frotas" },
      numerosDoAlto(rel),
      el("section", { class: "cartao frotas-cartao" },
        linhas.length ? el("div", { class: "rolagem" }, tabela(rel, aba, linhas))
          : el("p", { class: "vazio frotas-vazio" }, ui.buscaFrotas ? `Nada com "${ui.buscaFrotas}" nesta aba.` : "Nenhuma linha com esse filtro."),
        el("div", { class: "frotas-pe" },
          el("span", { class: "dica" },
            linhas.length < aba.linhas.length ? `Mostrando ${linhas.length} de ${plural(aba.linhas.length, TIPOS_UM(aba), TIPOS_VARIOS(aba))}. ` : "",
            F.colunaDoBem(aba) >= 0 ? "Toque no bem para ver a ficha, com o conjunto e o motorista." : ""),
          el("span", { class: "vao" }),
          el("button", { type: "button", class: "mini", onclick: escolher }, "Carregar planilha nova"))),
      el("p", { class: "frotas-origem" },
        rel.arquivo ? [el("b", {}, rel.arquivo), " · "] : null,
        `carregada em ${quando(rel.em)}. Fica só neste navegador: não vai para o GitHub. `,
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
  const n = F.numeros(rel);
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
  const jb = F.colunaDoBem(aba);
  const papeis = aba.colunas.map((_, j) => F.papel(aba, j));
  const fora = F.foraDeCasa(aba);
  const abrirBem = b => abrirFichaFrota(b);
  // o bem vem na frente (e fica à vista quando a tabela rola para o lado)
  const ordem = aba.colunas.map((_, j) => j);
  if (jb > 0) ordem.unshift(...ordem.splice(jb, 1));
  return el("table", { class: "frotas-tabela" },
    el("thead", {}, el("tr", {}, ordem.map(j => el("th", { scope: "col", class: papeis[j] }, aba.colunas[j].titulo)))),
    el("tbody", {}, linhas.map(l => {
      const bem = jb >= 0 ? l[jb] : "";
      const abre = bem ? () => abrirFichaFrota(bem) : null;
      return el("tr", bem ? { tabindex: "0", "aria-label": `Bem ${bem}: abrir a ficha`, onclick: abre,
        onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abre(); } } } : { class: "sem-ficha" },
      ordem.map(j => el(j === jb ? "th" : "td", { class: papeis[j], ...(j === jb ? { scope: "row" } : {}) },
        celula(papeis[j], l[j] || "", { fora: papeis[j] === "posse" && fora(l), abrirBem }))));
    })));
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
  abrir(`Bem ${f.bem}`, el("div", { class: "ficha-bem" },
    f.abas.length ? el("p", { class: "dica" }, `Na planilha: ${f.abas.join(", ")}.`) : null,
    dados, conjunto, puxa), [
    el("span", { class: "vao" }),
    el("button", { type: "button", class: "primario", onclick: () => abrirFormulario(null,
      { frota: normalizaFrota(f.bem.replace(/^0+(?=\d)/, "")), responsavel: motorista, data: hoje() },
      { voltar: abre(bem) }) }, "+ Programar"),
  ]);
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
    atual ? el("p", {}, `A relação de agora${atual.arquivo ? ` (${atual.arquivo})` : ""}, carregada em ${quando(atual.em)}, será trocada por esta.`) : null,
    el("p", { class: "dica" }, PRIVADO)), [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: () => {
      if (!F.guardar(rel)) avisar("O navegador não deixou guardar. Janela anônima ou memória cheia?", { tempo: 10000 });
      fechar();
      ui.abaFrotas = 0;
      ui.filtroFrotas = "todos";
      ui.buscaFrotas = "";
      redesenhar();
      const n = F.numeros(rel);
      avisar(`Relação de frotas carregada: ${plural(n.bens, "bem", "bens")}` + (n.frotas ? ` e ${plural(n.frotas, "frota", "frotas")} no homem × frota.` : "."));
    } }, atual ? "Trocar a relação" : "Carregar"),
  ]);
}

function tirar() {
  confirmar("Tirar a relação de frotas?", "A relação some deste navegador (a planilha no seu computador continua). Para ver de novo, carregue a planilha.",
    "Tirar", () => { F.remover(); redesenhar(); avisar("A relação de frotas saiu deste navegador."); }, { perigo: true });
}
