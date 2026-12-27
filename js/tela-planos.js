// A tela Plano de mobilização (em Gestão): o plano escolhido, com as carretas
// separadas por rota (origem → destino, com o KM pela estrada; a origem e o
// destino de uma rota mudam de uma vez), o valor de cada carreta (R$/km do
// conjunto × KM) e a otimização de carga — tirar carretas do plano juntando
// a carga em outra da mesma rota — com a economia em R$. No alto, a busca e
// os filtros (rota e situação) das carretas.

import { el, hoje, brData, plural, normalizaFrota } from "./util.js";
import * as PL from "./planos.js";
import * as P from "./precos.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, pronto, campo, entrada, lista, mostrarErros, confirmar } from "./caixas.js";
import { avisar, baixar } from "./ui.js";
import { gerarXlsx } from "./excel.js";
import { calcularKm, linkMapa, ErroRota } from "./rota.js";

const SEM_INTERNET = "Não deu para calcular o KM agora (sem internet?). Digite o KM ou tente de novo.";
const n2 = PL.numeroDaCarreta;
const { reais } = P;
const pct = n => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const kmTexto = n => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
/** "Carga Seca = R$ 12,00/km": o tipo como está na Tabela de preços. */
const porKm = tipo => `${PL.nomeDoTipo(tipo)} = ${reais(tipo.valorKm)}/km`;

/** O plano na tela: o escolhido, ou o mexido por último. */
function atual() {
  return PL.achar(ui.plano) ||
    [...PL.todos()].sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))[0] || null;
}

/** Os filtros da tela valendo para o plano (a rota que não existe mais não conta). */
function filtrosDe(plano, rs = PL.rotas(plano)) {
  const f = { busca: ui.buscaPlano.trim(), rota: rs.some(r => r.chave === ui.rotaPlano) ? ui.rotaPlano : "",
    filtro: PL.FILTROS.some(([v]) => v === ui.filtroPlano) ? ui.filtroPlano : "todas" };
  return { ...f, ativo: !!(f.busca || f.rota || f.filtro !== "todas") };
}

function limparFiltros() {
  ui.buscaPlano = "";
  ui.rotaPlano = "";
  ui.filtroPlano = "todas";
}

export const planos = {
  titulo: "Plano de mobilização",
  nova: { rotulo: "Novo plano", acao: () => abrirPlano() },
  barra() {
    const todos = PL.todos();
    const p = atual();
    if (!p || (todos.length < 2 && !p.carretas.length)) return null;
    const rs = PL.rotas(p);
    const f = filtrosDe(p, rs);
    return el("div", { class: "barra barra-planos" },
      todos.length > 1 ? el("select", { class: "escolha-plano", "aria-label": "Plano", onchange: e => {
        ui.plano = e.target.value;
        limparFiltros();
        redesenhar();
      } },
      [...todos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })).map(x =>
        el("option", { value: x.id, selected: x.id === p.id }, `${x.nome} (${plural(x.carretas.length, "carreta", "carretas")})`))) : null,
      p.carretas.length ? [
        el("input", {
          type: "search", class: "busca", value: ui.buscaPlano, "aria-label": "Buscar carreta",
          placeholder: "Buscar nº, frota, conjunto, carga, lugar…",
          oninput: e => { ui.buscaPlano = e.target.value; redesenharCorpo(); },
        }),
        rs.length > 1 ? el("select", { class: "filtro-rota", "aria-label": "Rota", onchange: e => { ui.rotaPlano = e.target.value; redesenharCorpo(); } },
          el("option", { value: "" }, "Todas as rotas"),
          rs.map(r => el("option", { value: r.chave, selected: r.chave === f.rota }, `${r.origem} → ${r.destino} (${r.carretas.length})`))) : null,
        el("select", { "aria-label": "Situação da carreta", onchange: e => { ui.filtroPlano = e.target.value; redesenharCorpo(); } },
          PL.FILTROS.map(([v, n]) => el("option", { value: v, selected: v === f.filtro }, n))),
      ] : null);
  },
  corpo() {
    const plano = atual();
    if (!plano) return boasVindas();
    ui.plano = plano.id;
    calcularRotas(plano);
    const k = PL.contas(plano);
    const rs = PL.rotas(plano);
    const f = filtrosDe(plano, rs);
    const ids = f.ativo ? PL.filtrar(plano, k, f) : null;
    const naTela = ids ? rs.map(r => ({ ...r, carretas: r.carretas.filter(c => ids.has(c.id)) })).filter(r => r.carretas.length) : rs;
    const limpar = () => { limparFiltros(); redesenhar(); };
    return el("div", { class: "planos" },
      cabecalho(plano),
      rs.length ? numeros(k) : null,
      ids ? el("p", { class: "plano-filtro", role: "status" },
        `Mostrando ${ids.size} de ${plural(plano.carretas.length, "carreta", "carretas")}. `,
        el("button", { type: "button", class: "link-acao", onclick: limpar }, "Limpar filtros")) : null,
      !rs.length ? el("section", { class: "cartao boas-vindas" },
        el("p", {}, "Nenhuma carreta ainda. Adicione as carretas do plano: o conjunto transportador, a carga, a origem e o destino."),
        el("button", { type: "button", class: "primario", onclick: () => abrirCarreta(plano) }, "+ Adicionar carreta"))
        : naTela.length ? naTela.map(r => cartaoRota(plano, r, k, !!ids))
        : el("section", { class: "cartao" }, el("p", { class: "vazio" }, "Nenhuma carreta com esses filtros. ",
          el("button", { type: "button", class: "link-acao", onclick: limpar }, "Limpar filtros"))),
      rs.length ? otimizacao(plano, k) : null);
  },
};

function boasVindas() {
  return el("div", { class: "cartao boas-vindas" },
    el("h2", {}, "Nenhum plano de mobilização ainda"),
    el("p", {}, "Anexe o PDF do plano que veio da engenharia: o site lê as carretas (o conjunto transportador, a carga, o peso, " +
      "a origem e o destino) e separa por rota. Ou cadastre à mão. " +
      "O site calcula o KM pela estrada e o valor de cada carreta: o R$/km do conjunto (da Tabela de preços) × o KM."),
    el("p", {}, "Depois, na otimização de carga, tire carretas do plano juntando a carga delas em outras da mesma rota: " +
      "o valor das que saem vira a economia."),
    el("div", { class: "botoes" },
      el("button", { type: "button", class: "primario", onclick: escolherPdf }, "Anexar PDF do plano"),
      el("button", { type: "button", onclick: () => abrirPlano() }, "+ Novo plano à mão")));
}

// ── ler o plano em PDF ───────────────────────────────────────────────────────

// o campo de arquivo, um só para a tela
const arquivoPdf = el("input", { type: "file", accept: ".pdf,application/pdf", hidden: true, "aria-hidden": "true" });
document.body.append(arquivoPdf);
arquivoPdf.addEventListener("change", () => {
  const f = arquivoPdf.files[0];
  arquivoPdf.value = "";
  if (f) lerPdf(f);
});
const escolherPdf = () => arquivoPdf.click();

const NAO_LEU = "Este leitor conhece os planos desenhados no AutoCAD (a tabela de cada carreta com \"CONJ. TRANSP.:\", os itens " +
  "e o \"PESO TOTAL DA CARGA\", e a origem e o destino no carimbo). Se o PDF for de outro jeito, cadastre o plano à mão.";

async function lerPdf(f) {
  const estado = el("p", { class: "lendo", role: "status" }, "Abrindo o PDF…");
  const caixaAberta = () => estado.isConnected && document.getElementById("caixa").open;
  abrir("Lendo o plano em PDF", el("div", { class: "form" },
    el("p", { class: "quebra" }, el("b", {}, f.name)),
    estado,
    el("p", { class: "dica" }, "O arquivo é lido aqui no navegador: não sai do seu aparelho.")),
    [el("span", { class: "vao" }), el("button", { type: "button", onclick: fechar }, "Cancelar")]);
  try {
    if (f.size > 80e6) throw new Error("grande");
    const { lerPlanoPdf } = await import("./leitor-plano.js");
    const r = await lerPlanoPdf(new Uint8Array(await f.arrayBuffer()), f.name,
      (i, n) => { estado.textContent = `Lendo a página ${i} de ${n}…`; });
    if (caixaAberta()) conferirLido(r, f.name);
  } catch (e) {
    if (!caixaAberta()) return;
    const msg = e?.message === "grande" ? "O PDF é grande demais (mais de 80 MB)."
      : e?.name === "ErroPdf" ? e.message : "Não deu para abrir esse arquivo. É o PDF do plano?";
    naoLeu(msg);
  }
}

function naoLeu(msg) {
  abrir("Não deu para ler o plano", el("div", { class: "form" }, el("p", {}, msg), el("p", { class: "dica" }, NAO_LEU)), [
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Fechar"),
    el("button", { type: "button", class: "primario", onclick: () => abrirPlano() }, "Cadastrar à mão"),
  ]);
}

/** O que foi lido, para conferir antes de criar o plano. */
function conferirLido(r, nomeArquivo) {
  if (!r.carretas.length) {
    return naoLeu(`Li ${plural(r.paginas, "página", "páginas")} de "${nomeArquivo}", mas não achei as carretas.`);
  }
  const b = r.plano;
  const nome = entrada("pl-nome", b.nome, { maxlength: 120 });
  const equipamento = entrada("pl-equip", b.equipamento, { maxlength: 120 });
  const cliente = entrada("pl-cliente", b.cliente, { maxlength: 120 });
  const obra = entrada("pl-obra", b.obra, { maxlength: 160 });
  const data = entrada("pl-data", b.data, { type: "date" });
  const obs = el("textarea", { id: "f-pl-obs", rows: 2, value: b.obs || "" });
  const porRota = new Map();
  for (const c of r.carretas) {
    const k = PL.chaveRota(c.origem, c.destino);
    if (!porRota.has(k)) porRota.set(k, { origem: c.origem, destino: c.destino, carretas: [] });
    porRota.get(k).carretas.push(c);
  }
  const pesoTotal = r.carretas.reduce((s, c) => s + (c.peso || 0), 0);
  const form = el("form", { class: "form lido", novalidate: true, onsubmit: e => { e.preventDefault(); criar(); } },
    el("p", { class: "lido-resumo" }, `Li ${plural(r.carretas.length, "carreta", "carretas")} em ${plural(r.paginas, "página", "páginas")} ` +
      `(${PL.peso(pesoTotal)} t de carga, ${plural(porRota.size, "rota", "rotas")}). Confira e crie o plano: ` +
      "dá para corrigir qualquer carreta depois, no próprio plano."),
    r.avisos.length ? el("ul", { class: "aviso-atraso lido-avisos" }, r.avisos.map(a => el("li", {}, a))) : null,
    campo("Plano (nome ou número)", nome, { nome: "nome" }),
    el("div", { class: "linha-2" }, campo("Equipamento", equipamento, { nome: "equipamento" }), campo("Cliente", cliente, { nome: "cliente" })),
    el("div", { class: "linha-2" }, campo("Obra", obra, { nome: "obra" }), campo("Data", data, { nome: "data" })),
    campo("Observação", obs, { nome: "obs" }),
    [...porRota.values()].map(rota => el("section", { class: "lido-rota" },
      el("h3", {}, `${rota.origem || "(sem origem)"} → ${rota.destino || "(sem destino)"}`,
        el("small", {}, ` · ${plural(rota.carretas.length, "carreta", "carretas")}`)),
      el("table", { class: "tabela-lida" },
        el("thead", {}, el("tr", {}, el("th", {}, "Nº"), el("th", {}, "Conjunto"), el("th", {}, "Carga"), el("th", { class: "numero" }, "Peso"))),
        el("tbody", {}, rota.carretas.map(c => {
          const tipo = PL.tipoDoConjunto(c.conjunto);
          return el("tr", {},
            el("td", { class: "n" }, n2(c.numero)),
            el("td", {}, el("span", { class: "conj-txt" }, c.conjunto || "—"),
              tipo ? el("span", { class: "tipo-chip" }, porKm(tipo)) : el("span", { class: "tipo-chip falta" }, "sem tipo na Tabela de preços")),
            el("td", { class: "carga-txt" }, c.carga || "—"),
            el("td", { class: "numero" }, c.peso == null ? "—" : `${PL.peso(c.peso)} t`));
        }))))),
    el("button", { type: "submit", hidden: true }));
  function criar() {
    const dados = { nome: nome.value, equipamento: equipamento.value, cliente: cliente.value, obra: obra.value, data: data.value, obs: obs.value };
    if (!mostrarErros(form, PL.conferirPlano(dados).erros)) return;
    const novo = PL.criarPlano(dados);
    for (const c of r.carretas) {
      PL.novaCarreta(novo.id, { numero: c.numero, conjunto: c.conjunto, tipo: "", origem: c.origem, destino: c.destino, carga: c.carga, peso: c.peso });
    }
    ui.plano = novo.id;
    limparFiltros();
    pronto(`Plano criado com ${plural(r.carretas.length, "carreta", "carretas")} do PDF. O KM de cada rota é calculado pela estrada agora.`);
  }
  abrir("Conferir o plano lido do PDF", form, [
    el("button", { type: "button", class: "link-acao", onclick: escolherPdf }, "Outro PDF"),
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: criar }, `Criar o plano (${plural(r.carretas.length, "carreta", "carretas")})`),
  ]);
}

// ── o KM das rotas, calculado sozinho ────────────────────────────────────────

/** O que está acontecendo com cada rota sem KM: { estado: "calculando" } ou
 *  { erro }. Só nesta visita: recarregar a página tenta de novo. */
const tentativas = new Map();

function calcularRotas(plano) {
  for (const r of PL.rotas(plano)) {
    const chave = `${plano.id}\n${r.chave}`;
    if (r.km || tentativas.has(chave)) continue;
    tentativas.set(chave, { estado: "calculando" });
    calcularKm(r.origem, r.destino).then(res => {
      tentativas.delete(chave);
      const p = PL.achar(plano.id);
      if (p && !p.kms[r.chave]) PL.definirKm(p.id, r.chave, res.km, { auto: true, achado: `${res.origem} → ${res.destino}` });
    }, e => {
      tentativas.set(chave, { erro: e instanceof ErroRota ? e.message : SEM_INTERNET });
    }).finally(() => { if (ui.vista === "planos") redesenharCorpo(); });
  }
}

// ── o plano ──────────────────────────────────────────────────────────────────

function cabecalho(plano) {
  const sub = [plano.equipamento, plano.cliente, plano.obra, plano.data ? brData(plano.data) : ""].filter(Boolean).join(" · ");
  return el("section", { class: "cartao plano-cab" },
    el("header", { class: "mob-cab" },
      el("div", { class: "mob-tit" }, el("h2", {}, plano.nome), sub ? el("p", { class: "mob-sub" }, sub) : null),
      el("div", { class: "botoes" },
        el("button", { type: "button", class: "mini", onclick: () => abrirPlano(plano) }, "Editar plano"),
        el("button", { type: "button", class: "mini", title: "Uma cópia, para testar outra otimização sem perder esta",
          onclick: () => duplicar(plano) }, "Duplicar"),
        el("button", { type: "button", class: "mini", disabled: !plano.carretas.length, onclick: () => baixarExcel(plano) }, "Baixar Excel"),
        el("button", { type: "button", class: "mini forte", onclick: () => abrirCarreta(plano) }, "+ Carreta"))),
    plano.obs ? el("p", { class: "mob-obs quebra" }, plano.obs) : null);
}

const numero = (valor, rotulo, classe = "") => el("div", { class: "num " + classe }, el("b", {}, String(valor)), el("span", {}, rotulo));

function numeros(k) {
  const t = k.total;
  return el("div", { class: "planos-topo" },
    el("div", { class: "nums nums-plano" },
      numero(t.n, `${t.n === 1 ? "Carreta" : "Carretas"} no plano`),
      numero(`${PL.peso(t.peso)} t`, "Peso da carga"),
      numero(reais(t.valor), "Valor do plano (R$/km × KM)"),
      numero(reais(t.valorOtim), `Plano otimizado (${plural(t.ficam, "carreta", "carretas")})`),
      numero(reais(t.economia), t.saem || t.trocas
        ? `Economia (${[t.saem ? `${t.saem} a menos` : "", t.trocas ? plural(t.trocas, "troca", "trocas") : ""].filter(Boolean).join(", ")}, ${pct(t.pct)})`
        : "Economia", t.economia > 0 ? "bom" : "")),
    valoresDoKm(k),
    t.semValor ? el("p", { class: "aviso-atraso" }, `${plural(t.semValor, "carreta ainda sem valor", "carretas ainda sem valor")}: ` +
      "falta o KM da rota ou o tipo do conjunto na Tabela de preços. As somas ficam sem elas.") : null);
}

/** O R$/km de cada conjunto do plano, como está na Tabela de preços:
 *  "Carga Seca = R$ 12,00/km · 15 carretas". */
function valoresDoKm(k) {
  const usados = new Map();
  for (const l of k.linhas.values()) {
    for (const tipo of [l.tipo, l.trocou ? l.tipoOt : null]) {
      if (tipo) usados.set(tipo.codigo, { tipo, n: (usados.get(tipo.codigo)?.n || 0) + (tipo === l.tipo ? 1 : 0) });
    }
  }
  if (!usados.size) return null;
  const ordem = P.tabela().tipos.map(t => t.codigo);
  return el("p", { class: "valores-km" }, el("span", { class: "valores-rot" }, "R$/km de cada conjunto (Tabela de preços):"),
    [...usados.values()].sort((a, b) => ordem.indexOf(a.tipo.codigo) - ordem.indexOf(b.tipo.codigo)).map(({ tipo, n }) =>
      el("span", { class: "tipo-chip", title: `Tipo ${tipo.codigo}` }, porKm(tipo), n ? ` · ${plural(n, "carreta", "carretas")}` : "")));
}

// ── cada rota ────────────────────────────────────────────────────────────────

function cartaoRota(plano, r, k, filtrando = false) {
  const s = k.porRota.get(r.chave);
  const chave = `${plano.id}\n${r.chave}`;
  const t = tentativas.get(chave);
  const kmCampo = el("input", {
    class: "km-rota", value: r.km ? kmTexto(r.km.km) : "", inputmode: "decimal", placeholder: t?.estado ? "…" : "—",
    "aria-label": `KM de ${r.origem} até ${r.destino}`,
    onchange: e => {
      const v = PL.lerNumero(e.target.value);
      if (Number.isNaN(v)) { avisar("Use só o número do KM, ex.: 312."); e.target.value = r.km ? kmTexto(r.km.km) : ""; return; }
      if (v == null) tentativas.delete(chave);   // apagou: calcula de novo pela estrada
      PL.definirKm(plano.id, r.chave, v);
      redesenharCorpo();
    },
  });
  const deNovo = el("button", { type: "button", class: "link-acao", onclick: () => {
    tentativas.delete(chave);
    PL.definirKm(plano.id, r.chave, null);
    redesenharCorpo();
  } }, t?.erro && !r.km ? "Tentar de novo" : "Calcular pela estrada");
  const estado = r.km
    ? (r.km.auto ? [`pela estrada${r.km.achado ? ` (${r.km.achado})` : ""}`] : ["digitado à mão · ", deNovo])
    : t?.erro ? [t.erro, " ", deNovo]
    : ["Calculando a distância pela estrada…"];
  const resumo = [filtrando && r.carretas.length < s.n ? `mostrando ${r.carretas.length} de ${s.n} carretas` : plural(s.n, "carreta", "carretas"),
    s.saem ? `${s.ficam} no otimizado` : "",
    s.peso ? `${PL.peso(s.peso)} t` : "", s.valor ? reais(s.valor) : "",
    s.economia ? `economia ${reais(s.economia)}` : ""].filter(Boolean).join(" · ");
  const ultima = r.carretas.at(-1);

  return el("section", { class: "cartao rota-plano", dataset: { rota: r.chave } },
    el("header", { class: "rota-cab" },
      el("div", { class: "rota-tit" },
        el("div", { class: "rota-nome" },
          el("h2", { "aria-label": `${r.origem} até ${r.destino}` }, r.origem, el("span", { class: "seta" }, " → "), r.destino),
          el("button", { type: "button", class: "mini rota-editar", title: "Trocar a origem e o destino de todas as carretas desta rota",
            onclick: () => abrirRota(plano, r.chave) }, "Alterar origem/destino")),
        el("p", { class: "mob-sub" }, resumo)),
      el("div", { class: "rota-km" },
        el("div", { class: "km-linha" }, kmCampo, el("span", { class: "km-un" }, "km"),
          el("a", { class: "rota-mapa", href: linkMapa(r.origem, r.destino), target: "_blank", rel: "noopener" }, "Ver no mapa")),
        el("small", { class: "dica rota-estado" + (t?.erro && !r.km ? " erro-rota" : "") }, estado))),
    el("div", { class: "rolagem" }, el("table", { class: "plano-tabela" },
      el("thead", {}, el("tr", {}, ["Nº", "Conjunto transportador", "Carga", "Peso (t)", "Valor", "Otimização de carga", ""]
        .map((h, i) => el("th", { class: i === 3 || i === 4 ? "numero" : "" }, h)))),
      el("tbody", {}, r.carretas.map(c => linhaCarreta(plano, c, k))))),
    el("div", { class: "rota-pe" },
      el("button", { type: "button", class: "mini", onclick: () => abrirCarreta(plano, null,
        { origem: r.origem, destino: r.destino, conjunto: ultima?.conjunto || "" }) }, "+ Carreta nesta rota")));
}

function linhaCarreta(plano, c, k) {
  const l = k.linhas.get(c.id);
  const tipo = l.tipo ? el("span", { class: "tipo-chip", title: `Tipo ${l.tipo.codigo} na Tabela de preços` }, porKm(l.tipo))
    : el("span", { class: "tipo-chip falta" }, c.tipo ? `${c.tipo}: fora da Tabela de preços` : "tipo sem preço: escolha em Editar");
  const pesoCel = [c.peso != null ? PL.peso(c.peso) : "—",
    l.recebe.length ? el("small", { class: "recebe" }, `+ carga da ${l.recebe.map(x => n2(x.numero)).join(", ")} = ${PL.peso(l.pesoFinal ?? 0)} t`) : null];
  const valorCel = l.valor == null ? ["—", el("small", {}, l.km == null ? "falta o KM" : "falta o tipo")]
    : c.sai ? [el("s", {}, reais(l.valor)), el("small", { class: "economia" }, "economia")]
    : l.trocou ? [el("s", {}, reais(l.valor)), el("small", { class: "troca" }, `${l.tipoOt ? PL.nomeDoTipo(l.tipoOt) : "?"}: ${reais(l.valorOtim)}`)]
    : [reais(l.valor), el("small", {}, `${kmTexto(l.km)} km × ${reais(l.tipo.valorKm)}`)];
  return el("tr", { class: c.sai ? "sai" : l.recebe.length ? "recebe" : "", dataset: { id: c.id } },
    el("td", { class: "n" }, n2(c.numero), c.frota ? el("small", { class: "frota", title: "Frota" }, c.frota) : null),
    el("td", { class: "conjunto" }, el("span", { class: "conj-txt" }, c.conjunto || "—"), tipo),
    el("td", { class: "carga" }, c.carga ? el("span", { class: "carga-txt", title: c.carga }, c.carga) : el("span", { class: "vazio" }, "—")),
    el("td", { class: "numero", dataset: { rotulo: "Peso (t)" } }, el("div", {}, pesoCel)),
    el("td", { class: "numero", dataset: { rotulo: "Valor" } }, el("div", {}, valorCel)),
    el("td", { class: "otim" }, seletorOtim(plano, c, k)),
    el("td", { class: "acoes" }, el("button", { type: "button", class: "mini", onclick: () => abrirCarreta(plano, c) }, "Editar")));
}

/** As escolhas da otimização: ficar, sair, ou sair mandando a carga para
 *  outra carreta da mesma rota (as que ficam, com o peso que já têm). */
function opcoesOtim(plano, c, k) {
  const outras = plano.carretas.filter(x => (!x.sai || x.id === c.vaiPara) && PL.podeIrPara(plano, c, x));
  return [["", "Fica no plano"], ["sai", "Sai (carga dividida)"],
    ...outras.map(x => {
      const p = k?.linhas.get(x.id)?.pesoFinal ?? x.peso;
      return [`sai:${x.id}`, `Sai → junta na ${n2(x.numero)}` + (x.sai ? " (que também sai)" : p != null ? ` (${PL.peso(p)} t)` : "")];
    })];
}

function seletorOtim(plano, c, k) {
  const valor = c.sai ? (c.vaiPara ? `sai:${c.vaiPara}` : "sai") : "";
  return el("select", { "aria-label": `Otimização da carreta ${n2(c.numero)}`, onchange: e => {
    const [sai, vaiPara = ""] = e.target.value ? e.target.value.split(":") : [""];
    PL.otimizar(plano.id, c.id, { sai: !!sai, vaiPara });
    const l = PL.contas(plano).linhas.get(c.id);
    redesenharCorpo();
    avisar(sai ? `Carreta ${n2(c.numero)} fora do plano otimizado` + (l.economia ? `: economia de ${reais(l.economia)}.` : ".")
      : `Carreta ${n2(c.numero)} de volta ao plano.`);
  } }, opcoesOtim(plano, c, k).map(([v, n]) => el("option", { value: v, selected: v === valor }, n)));
}

// ── o resumo da otimização ───────────────────────────────────────────────────

function otimizacao(plano, k) {
  const t = k.total;
  const mudadas = [...k.linhas.values()].filter(l => l.c.sai || l.trocou).sort((a, b) => a.c.numero - b.c.numero);
  const cab = el("div", { class: "cartao-cab" }, el("h2", {}, "Otimização de carga"),
    el("span", { class: "cartao-sub" }, `${plural(t.n, "carreta", "carretas")} → ${t.ficam}`));
  if (!mudadas.length) {
    return el("section", { class: "cartao otimizacao" }, cab,
      el("p", {}, "Nenhuma carreta saiu do plano ainda."),
      el("p", { class: "dica" }, "Na coluna Otimização de carga, escolha para qual carreta vai a carga da que sai (aparecem só as da mesma rota, " +
        "com o peso que já levam). O valor da carreta que sai vira economia. Para trocar o conjunto de uma carreta " +
        "(ex.: uma prancha por uma carga seca), use Editar → Conjunto no plano otimizado."));
  }
  const linhas = mudadas.map(l => {
    const c = l.c;
    const alvo = c.sai ? PL.destinoFinal(plano, c) : null;
    const oQue = c.sai
      ? (alvo ? `Sai: a carga vai para a ${n2(alvo.numero)}, que fica com ${PL.peso(k.linhas.get(alvo.id).pesoFinal ?? 0)} t`
        : "Sai: a carga é dividida em outras carretas")
      : `Troca ${PL.nomeDoTipo(l.tipo) || "?"} por ${PL.nomeDoTipo(l.tipoOt) || "?"}`;
    return el("tr", {},
      el("td", { class: "conjunto" }, el("b", {}, n2(c.numero)), " · ", c.conjunto),
      el("td", { class: "rota" }, `${c.origem} → ${c.destino}`),
      el("td", { class: "mudou" }, oQue),
      el("td", { class: "numero", dataset: { rotulo: "Economia" } }, el("div", {}, l.economia == null ? "—" : reais(l.economia))));
  });
  return el("section", { class: "cartao otimizacao" }, cab,
    el("p", { class: "otim-frase" }, `De ${plural(t.n, "carreta", "carretas")} para ${t.ficam}` +
      (t.saem ? ` (${t.saem} a menos)` : "") + ": o plano sai de ", el("b", {}, reais(t.valor)), " para ", el("b", {}, reais(t.valorOtim)),
      " — economia de ", el("b", { class: "economia" }, reais(t.economia)), ` (${pct(t.pct)}).`),
    el("div", { class: "rolagem" }, el("table", { class: "plano-tabela resumo-otim" },
      el("thead", {}, el("tr", {}, ["Carreta", "Rota", "O que mudou", "Economia"].map((h, i) => el("th", { class: i === 3 ? "numero" : "" }, h)))),
      el("tbody", {}, linhas),
      el("tfoot", {}, el("tr", {}, el("td", { colspan: "3" }, "Total"),
        el("td", { class: "numero", dataset: { rotulo: "Total" } }, el("div", {}, reais(t.economia))))))),
    el("p", { class: "dica" }, "O valor de cada carreta é o R$/km do conjunto × o KM da rota (só a ida carregada). " +
      "Os preços vêm da Tabela de preços, no Controle de KM vazio."));
}

// ── as caixas ────────────────────────────────────────────────────────────────

/** A origem e o destino de uma rota: mudam em todas as carretas dela. */
function abrirRota(plano, chave) {
  const r = PL.rotas(plano).find(x => x.chave === chave);
  if (!r) return;
  const origem = entrada("rt-origem", r.origem, { list: "rt-lugares", maxlength: 120, autofocus: true, placeholder: "Ex.: Fortaleza, CE" });
  const destino = entrada("rt-destino", r.destino, { list: "rt-lugares", maxlength: 120, placeholder: "Ex.: São Bento do Norte, RN" });
  const info = el("p", { class: "dica rota-info", role: "status" });
  function ver() {
    const o = origem.value.trim(), d = destino.value.trim();
    if (!o || !d) { info.textContent = ""; return; }
    const nova = PL.chaveRota(o, d);
    const outra = nova !== chave ? PL.rotas(plano).find(x => x.chave === nova) : null;
    const km = nova === chave ? r.km : plano.kms[nova];
    info.textContent = [
      outra ? `Essa rota já está no plano: ${r.carretas.length === 1 ? "a carreta se junta" : "as carretas se juntam"} ` +
        (outra.carretas.length === 1 ? "à carreta que já está nela." : `às ${outra.carretas.length} carretas dela.`) : "",
      nova === chave ? (km ? `É o mesmo lugar: o KM continua ${kmTexto(km.km)} km.` : "É o mesmo lugar.")
        : km ? `KM da rota: ${kmTexto(km.km)} km (o que o plano já tem).`
        : "Ao salvar, o KM é calculado de novo pela estrada (ou digite depois, no campo de KM).",
    ].filter(Boolean).join(" ");
  }
  origem.addEventListener("input", ver);
  destino.addEventListener("input", ver);
  ver();
  const inverter = el("button", { type: "button", class: "mini inverter-rota", title: "Trocar a origem pelo destino (a volta)",
    "aria-label": "Inverter origem e destino", onclick: () => {
      [origem.value, destino.value] = [destino.value, origem.value];
      ver();
    } }, "⇄ Inverter");
  const nums = r.carretas.map(c => n2(c.numero)).join(", ");
  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    lista("rt-lugares", PL.lugares()),
    el("p", {}, r.carretas.length === 1 ? `Muda a origem e o destino da carreta ${nums}.`
      : `Muda a origem e o destino das ${r.carretas.length} carretas desta rota (${nums}).`),
    el("div", { class: "linha-rota" }, campo("Origem", origem, { nome: "origem" }), inverter, campo("Destino", destino, { nome: "destino" })),
    info,
    el("p", { class: "dica" }, "Para mudar uma carreta só, use Editar na linha dela."),
    el("button", { type: "submit", hidden: true }));
  function salvar() {
    const res = PL.mudarRota(plano.id, chave, { origem: origem.value, destino: destino.value });
    if (res.erros) { mostrarErros(form, res.erros); return; }
    if (ui.rotaPlano === chave) ui.rotaPlano = res.nova;
    tentativas.delete(`${plano.id}\n${res.nova}`);
    const temKm = !!PL.achar(plano.id)?.kms[res.nova];
    pronto(`Rota alterada: ${origem.value.trim()} → ${destino.value.trim()}` + (res.juntou ? ", junto com a que já estava no plano" : "") +
      (temKm ? "." : ". O KM é calculado pela estrada agora."));
  }
  abrir("Origem e destino da rota", form, [
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, "Salvar"),
  ]);
}

function abrirPlano(plano = null) {
  const b = plano || {};
  const nome = entrada("pl-nome", b.nome, { placeholder: "Ex.: MK-MAT-ALP-ACC-334-006-12-26", autofocus: true, maxlength: 120 });
  const equipamento = entrada("pl-equip", b.equipamento, { placeholder: "Ex.: LR 1400 frota 334", maxlength: 120 });
  const cliente = entrada("pl-cliente", b.cliente, { maxlength: 120 });
  const obra = entrada("pl-obra", b.obra, { placeholder: "Ex.: manutenção de parque eólico", maxlength: 160 });
  const data = entrada("pl-data", b.data, { type: "date" });
  const obs = el("textarea", { id: "f-pl-obs", rows: 2, value: b.obs || "" });
  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    plano ? null : el("div", { class: "anexar-pdf" },
      el("p", {}, el("b", {}, "Tem o plano em PDF?"), " Anexe e o site monta as carretas sozinho, separadas por rota."),
      el("button", { type: "button", class: "primario", onclick: escolherPdf }, "Anexar PDF do plano")),
    campo("Plano (nome ou número)", nome, { nome: "nome" }),
    el("div", { class: "linha-2" }, campo("Equipamento", equipamento, { nome: "equipamento" }), campo("Cliente", cliente, { nome: "cliente" })),
    el("div", { class: "linha-2" }, campo("Obra", obra, { nome: "obra" }), campo("Data", data, { nome: "data" })),
    campo("Observação", obs, { nome: "obs" }),
    el("button", { type: "submit", hidden: true }));
  function salvar() {
    const dados = { nome: nome.value, equipamento: equipamento.value, cliente: cliente.value, obra: obra.value, data: data.value, obs: obs.value };
    if (!mostrarErros(form, PL.conferirPlano(dados).erros)) return;
    if (plano) { PL.editarPlano(plano.id, dados); pronto("Plano salvo."); return; }
    const novo = PL.criarPlano(dados);
    ui.plano = novo.id;
    limparFiltros();
    redesenhar();
    abrirCarreta(novo);
    avisar("Plano criado. Agora as carretas.");
  }
  abrir(plano ? "Editar plano" : "Novo plano de mobilização", form, [
    plano ? el("button", { type: "button", class: "perigo-link", onclick: () => excluirPlano(plano) }, "Excluir o plano") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, plano ? "Salvar" : "Criar e adicionar carretas"),
  ]);
}

function excluirPlano(plano) {
  confirmar("Excluir o plano?", `O plano "${plano.nome}"` + (plano.carretas.length ? `, com ${plural(plano.carretas.length, "carreta", "carretas")},` : "") +
    " sai deste navegador.", "Excluir o plano", () => {
    const guardado = PL.excluirPlano(plano.id);
    ui.plano = "";
    redesenhar();
    avisar("Plano excluído.", { acao: () => { PL.devolverPlano(guardado); ui.plano = guardado.plano.id; redesenhar(); }, tempo: 9000 });
  }, { perigo: true });
}

function duplicar(plano) {
  const copia = PL.duplicarPlano(plano.id);
  ui.plano = copia.id;
  limparFiltros();
  redesenhar();
  avisar("Cópia criada: teste outra otimização nela sem perder a do plano original.", { tempo: 8000 });
}

async function baixarExcel(plano) {
  const { colunas, linhas } = PL.planilha(plano);
  const nome = `${plano.nome.replace(/[\\/:*?"<>|]+/g, "-")}-otimizacao-${hoje()}.xlsx`;
  baixar(nome, await gerarXlsx({ aba: "Plano de mobilização", colunas, linhas }),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

/** Nova carreta (com `padrao` preenchendo: a rota e o conjunto da última) ou
 *  editar uma. */
function abrirCarreta(plano, c = null, padrao = {}) {
  const ultima = [...plano.carretas].sort((a, b) => a.numero - b.numero).at(-1);
  const b = c || { numero: PL.proximoNumero(plano), conjunto: ultima?.conjunto || "", origem: ultima?.origem || "",
    destino: ultima?.destino || "", ...padrao };
  const numeroCampo = entrada("cr-num", String(b.numero ?? ""), { inputmode: "numeric", maxlength: 3 });
  const frota = entrada("cr-frota", b.frota, { list: "cr-frotas", placeholder: "Ex.: 617 ou F-617", maxlength: 30 });
  const frotaInfo = el("small", { class: "dica" });
  // a mesma frota em outra carreta deste plano: só avisa (ela pode fazer duas viagens)
  function verFrota() {
    const f = normalizaFrota(frota.value);
    const outras = f ? plano.carretas.filter(x => x.id !== c?.id && x.frota === f) : [];
    frotaInfo.textContent = outras.length ? `A ${f} também está na carreta ${outras.map(x => n2(x.numero)).join(", ")}.` : "";
  }
  frota.addEventListener("input", verFrota);
  verFrota();
  const pesoCampo = entrada("cr-peso", b.peso != null ? PL.peso(b.peso) : "", { inputmode: "decimal", placeholder: "Ex.: 29,75" });
  const conjunto = entrada("cr-conj", b.conjunto, { list: "cr-conjuntos", placeholder: "Ex.: Cavalo mecânico + carga seca 12m 3 eixos",
    autofocus: !b.conjunto, maxlength: 120 });
  const tipo = el("select", { id: "f-cr-tipo" });
  const origem = entrada("cr-origem", b.origem, { list: "cr-lugares", placeholder: "Ex.: Fortaleza, CE", maxlength: 120 });
  const destino = entrada("cr-destino", b.destino, { list: "cr-lugares", placeholder: "Ex.: São Bento do Norte, RN", maxlength: 120 });
  const kmInfo = el("small", { class: "dica" });
  const carga = el("textarea", { id: "f-cr-carga", rows: 4, value: b.carga || "", autofocus: !!b.conjunto && !c,
    placeholder: "Um item por linha, ex.:\n2x Lastro central tipo 2 (8,00 t)\n1x Placa de contrapeso (10,00 t)" });
  const otim = el("select", { id: "f-cr-otim" });
  const tipoOtim = el("select", { id: "f-cr-tipootim" });
  const campoTipoOtim = campo("Conjunto no plano otimizado", tipoOtim, { nome: "tipoOtim",
    dica: "Troque se no plano otimizado vai outro conjunto (ex.: uma carga seca no lugar da prancha)." });

  const opcoesTipo = (primeira, escolhido) => [el("option", { value: "", selected: !escolhido }, primeira),
    ...P.tabela().tipos.map(t => el("option", { value: t.codigo, selected: t.codigo === escolhido }, `${t.codigo} — ${t.descricao} (${reais(t.valorKm)}/km)`))];
  // o que foi escolhido em cada lista (as listas são refeitas quando o conjunto ou a rota mudam)
  const escolha = { tipo: c?.tipo || "", tipoOtim: c?.tipoOtim || "", otim: c?.sai ? (c.vaiPara ? `sai:${c.vaiPara}` : "sai") : "" };
  // "pelo conjunto" mostra o tipo que o conjunto escrito dá
  function verTipo() {
    const auto = PL.tipoDoConjunto(conjunto.value);
    tipo.replaceChildren(...opcoesTipo(auto ? `Pelo conjunto: ${porKm(auto)}` : "Pelo conjunto: não achei o tipo — escolha", escolha.tipo));
    verTipoOtim();
  }
  function verTipoOtim() {
    const atualTipo = escolha.tipo ? P.acharTipo(escolha.tipo) : PL.tipoDoConjunto(conjunto.value);
    tipoOtim.replaceChildren(...opcoesTipo(atualTipo ? `O mesmo (${porKm(atualTipo)})` : "O mesmo", escolha.tipoOtim));
  }
  // o KM e as carretas que podem receber dependem da rota escrita
  function verRota() {
    const chave = PL.chaveRota(origem.value, destino.value);
    const temRota = origem.value.trim() && destino.value.trim();
    const km = temRota ? plano.kms[chave] : null;
    kmInfo.textContent = !temRota ? "" : km ? `KM desta rota no plano: ${kmTexto(km.km)} km.` : "O KM desta rota é calculado pela estrada ao salvar.";
    const eu = { id: c?.id || "", origem: origem.value, destino: destino.value, sai: false, vaiPara: c?.vaiPara || "" };
    const opcoes = opcoesOtim(plano, eu, PL.contas(plano));
    // a carreta escolhida antes não é mais da mesma rota: fica só "sai"
    if (!opcoes.some(([v]) => v === escolha.otim)) escolha.otim = escolha.otim ? "sai" : "";
    otim.replaceChildren(...opcoes.map(([v, n]) => el("option", { value: v, selected: v === escolha.otim }, n)));
    campoTipoOtim.hidden = escolha.otim !== "";
  }
  conjunto.addEventListener("input", verTipo);
  tipo.addEventListener("change", () => { escolha.tipo = tipo.value; verTipoOtim(); });
  tipoOtim.addEventListener("change", () => { escolha.tipoOtim = tipoOtim.value; });
  origem.addEventListener("change", verRota);
  destino.addEventListener("change", verRota);
  otim.addEventListener("change", () => { escolha.otim = otim.value; campoTipoOtim.hidden = otim.value !== ""; });
  verTipo();
  verRota();

  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    lista("cr-conjuntos", PL.CONJUNTOS),
    lista("cr-lugares", PL.lugares()),
    lista("cr-frotas", PL.frotas()),
    el("div", { class: "linha-2" },
      campo("Nº da carreta", numeroCampo, { nome: "numero" }),
      el("div", { class: "campo-frota" }, campo("Frota", frota, { nome: "frota" }), frotaInfo),
      campo("Peso da carga (t)", pesoCampo, { nome: "peso" })),
    campo("Conjunto transportador", conjunto, { nome: "conjunto" }),
    campo("Tipo na tabela de preços (o R$/km)", tipo, { nome: "tipo" }),
    el("div", { class: "linha-2" },
      campo("Origem", origem, { nome: "origem" }),
      campo("Destino", destino, { nome: "destino" })),
    kmInfo,
    campo("Carga", carga, { nome: "carga" }),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Otimização de carga"),
      campo("No plano otimizado", otim, { nome: "otim" }),
      campoTipoOtim),
    el("button", { type: "submit", hidden: true }));

  const dados = () => ({
    numero: numeroCampo.value, frota: frota.value, peso: pesoCampo.value, conjunto: conjunto.value, tipo: tipo.value,
    origem: origem.value, destino: destino.value, carga: carga.value,
    sai: otim.value.startsWith("sai"), vaiPara: otim.value.split(":")[1] || "", tipoOtim: tipoOtim.value,
  });
  function salvar(outra = false) {
    const d = dados();
    if (!mostrarErros(form, PL.conferirCarreta(plano, d, c?.id || null).erros)) return;
    const n = n2(PL.lerNumero(d.numero));
    // a carreta nova aparece mesmo com a busca ou um filtro na tela
    if (c) PL.editarCarreta(plano.id, c.id, d); else { PL.novaCarreta(plano.id, d); limparFiltros(); }
    if (outra) {
      redesenhar();
      abrirCarreta(plano, null, { conjunto: d.conjunto, origem: d.origem, destino: d.destino });
      avisar(`Carreta ${n} salva. Agora a próxima.`);
      return;
    }
    pronto(c ? `Carreta ${n} salva.` : `Carreta ${n} adicionada.`);
  }
  abrir(c ? `Carreta ${n2(c.numero)}` : "Nova carreta", form, [
    c ? el("button", { type: "button", class: "perigo-link", onclick: () => {
      const guardado = PL.excluirCarreta(plano.id, c.id);
      pronto();
      avisar(`Carreta ${n2(c.numero)} excluída.`, { acao: () => { PL.devolverCarreta(guardado); redesenhar(); }, tempo: 9000 });
    } }, "Excluir a carreta") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    c ? null : el("button", { type: "button", onclick: () => salvar(true) }, "Salvar e adicionar outra"),
    el("button", { type: "button", class: "primario", onclick: () => salvar() }, "Salvar"),
  ]);
}
