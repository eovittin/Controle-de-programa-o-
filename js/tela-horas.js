// A tela Controle de horas extras (em Gestão): três abas — Lançamentos (cada
// dia de cada motorista, com as horas que o site conta), Resumo por motorista
// e Exportar Excel (o período, o motorista e o que vai na planilha). A
// jornada da semana e os feriados da cidade ficam em "Jornada e feriados", e
// "Anexar Excel" traz os dias de uma planilha (o ponto, ou a que o site
// exportou), conferidos antes de lançar.

import { el, hoje, plural, brData, somaMes, nomeMes, diaDaSemana, diasNoMes, SEMANA, porExtenso } from "./util.js";
import * as H from "./horas.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, campo, entrada, lista as listaDeEscolha, mostrarErros } from "./caixas.js";
import { icone, avisar, baixar, segmentos } from "./ui.js";
import { gerarXlsx, lerArquivo, ErroPlanilha } from "./excel.js";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ABAS = [["lancar", "Lançamentos"], ["resumo", "Resumo por motorista"], ["exportar", "Exportar Excel"]];
const NAO_GUARDOU = "O navegador não deixou guardar. Janela anônima ou memória cheia?";

const doMes = () => H.filtrar({ mes: ui.horasMes, motorista: ui.horasMotorista });

function mudarMes(m) {
  ui.horasMes = m;
  redesenhar();
}

export const horasExtras = {
  titulo: "Controle de horas extras",
  nova: { rotulo: "Lançar horas", acao: () => abrirLancamento() },
  barra() {
    const mes = ui.horasMes, atual = hoje().slice(0, 7);
    const nomes = H.motoristas();
    if (ui.horasMotorista && !nomes.includes(ui.horasMotorista)) ui.horasMotorista = "";
    return el("div", { class: "barra barra-horas" },
      segmentos(ABAS, ui.horasAba, v => { ui.horasAba = v; redesenhar(); }, { rotulo: "Parte do controle" }),
      ui.horasAba === "exportar" ? null : [
        el("div", { class: "nav" },
          el("button", { type: "button", class: "seta", "aria-label": "Mês anterior", onclick: () => mudarMes(somaMes(mes, -1)) }, "‹"),
          el("b", { class: "nav-rot" }, nomeMes(mes)),
          el("button", { type: "button", class: "seta", "aria-label": "Próximo mês", onclick: () => mudarMes(somaMes(mes, 1)) }, "›")),
        mes !== atual ? el("button", { type: "button", class: "pilula", onclick: () => mudarMes(atual) }, "Este mês") : null,
        el("select", { "aria-label": "Motorista", onchange: e => { ui.horasMotorista = e.target.value; redesenharCorpo(); } },
          el("option", { value: "" }, "Todos os motoristas"),
          nomes.map(n => el("option", { value: n, selected: n === ui.horasMotorista }, n)))],
      el("span", { class: "vao" }),
      el("button", { type: "button", onclick: escolherExcel, title: "Trazer os dias de uma planilha do Excel (.xlsx ou .csv)" }, icone("anexar"), "Anexar Excel"),
      el("button", { type: "button", onclick: abrirConfig }, "Jornada e feriados"));
  },
  corpo() {
    if (ui.horasAba === "exportar") return telaExportar();
    const lista = doMes();
    return el("div", { class: "horas" },
      numeros(H.totais(lista)),
      ui.horasAba === "resumo" ? resumo(lista) : lancamentos(lista));
  },
};

// ── números e tabelas ────────────────────────────────────────────────────────

function numeros(t) {
  const num = (valor, rotulo, sub = "", classe = "") => el("div", { class: "num" + (classe ? " " + classe : "") },
    el("b", {}, valor), el("span", {}, rotulo), sub ? el("small", {}, sub) : null);
  return el("div", { class: "nums nums-horas" },
    num(H.hhmm(t.extras), "Horas extras no mês", `${H.decimal(t.extras).toLocaleString("pt-BR")} h em decimal`, t.extras ? "destaque" : ""),
    num(H.hhmm(t.extras50), "Extras a 50%", "dias úteis e sábado"),
    num(H.hhmm(t.extras100), "Extras a 100%", "domingo e feriado"),
    num(H.hhmm(t.trabalhado), "Horas trabalhadas", plural(t.lancamentos, "lançamento", "lançamentos")),
    num(String(t.motoristas), t.motoristas === 1 ? "Motorista" : "Motoristas", t.abaixo ? `${H.hhmm(t.abaixo)} abaixo da jornada` : ""));
}

function vazio() {
  return el("section", { class: "cartao boas-vindas horas-vazio" },
    el("h2", {}, ui.horasMotorista ? `Nada lançado para ${ui.horasMotorista} em ${nomeMes(ui.horasMes).toLowerCase()}` : `Nada lançado em ${nomeMes(ui.horasMes).toLowerCase()}`),
    el("p", {}, "Lance a entrada, a saída e o intervalo de cada dia: o site conta as horas trabalhadas, a jornada do dia e as extras — a 50%, ou a 100% no domingo e no feriado."),
    el("p", { class: "dica" }, "Os motoristas do homem × frota (na Relação de frotas) aparecem como sugestão. Tudo fica neste navegador e vai no backup."),
    el("p", { class: "dica" }, "Já tem as horas numa planilha? ", el("b", {}, "Anexar Excel"), " traz os dias dela: a data, o motorista, a frota, a entrada, a saída e o intervalo (ou o ponto com entrada e saída duas vezes)."),
    el("div", { class: "botoes" },
      el("button", { type: "button", class: "primario", onclick: () => abrirLancamento() }, icone("mais"), "Lançar horas"),
      el("button", { type: "button", onclick: escolherExcel }, icone("anexar"), "Anexar Excel")));
}

function lancamentos(lista) {
  if (!lista.length) return vazio();
  const linha = l => {
    const c = H.calcular(l);
    return el("tr", { tabindex: "0", "aria-label": `${l.motorista}, ${brData(l.data)}: editar`, onclick: () => abrirLancamento(l),
      onkeydown: e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrirLancamento(l); } } },
    el("td", { class: "h-data" }, el("b", {}, brData(l.data).slice(0, 5)), " ", el("span", {}, SEMANA[diaDaSemana(l.data)]),
      c.feriado ? el("small", { class: "h-feriado", title: c.feriado }, c.feriado) : null),
    el("td", { class: "h-mot" }, l.motorista),
    el("td", {}, l.frota),
    el("td", { class: "h-num" }, l.entrada),
    el("td", { class: "h-num" }, l.saida),
    el("td", { class: "h-num" }, l.intervalo ? H.hhmm(H.minutos(l.intervalo)) : "—"),
    el("td", { class: "h-num" }, H.hhmm(c.trabalhado)),
    el("td", { class: "h-num" + (l.jornada ? " h-mudou" : "") }, H.hhmm(c.jornada)),
    el("td", { class: "h-num h-extra" + (c.extras ? "" : " zero") }, c.extras ? H.hhmm(c.extras) : c.abaixo ? el("small", { class: "h-abaixo" }, `−${H.hhmm(c.abaixo)}`) : "—"),
    el("td", {}, c.extras ? el("span", { class: "chip-f " + (c.percentual === 100 ? "c-roxo" : "c-azul") }, `${c.percentual}%`) : ""),
    el("td", { class: "h-obs" }, l.obs));
  };
  const t = H.totais(lista);
  return el("section", { class: "cartao horas-cartao" },
    el("div", { class: "rolagem" }, el("table", { class: "horas-tabela" },
      el("thead", {}, el("tr", {}, ["Dia", "Motorista", "Frota", "Entrada", "Saída", "Intervalo", "Trabalhado", "Jornada", "Extras", "%", "Observação"]
        .map((t, i) => el("th", { scope: "col", class: i >= 3 && i <= 8 ? "h-num" : "" }, t)))),
      el("tbody", {}, lista.map(linha)),
      el("tfoot", {}, el("tr", {},
        el("th", { scope: "row", colspan: "6" }, `Total — ${plural(lista.length, "lançamento", "lançamentos")}`),
        el("td", { class: "h-num" }, H.hhmm(t.trabalhado)), el("td", {}),
        el("td", { class: "h-num h-extra" }, H.hhmm(t.extras)), el("td", { colspan: "2" }, `50%: ${H.hhmm(t.extras50)} · 100%: ${H.hhmm(t.extras100)}`))))),
    el("p", { class: "frotas-pe dica" }, "Toque na linha para editar ou apagar. A jornada em itálico foi mudada só naquele dia."));
}

function resumo(lista) {
  if (!lista.length) return vazio();
  const verDele = x => () => { ui.horasMotorista = x.motorista; ui.horasAba = "lancar"; redesenhar(); };
  const num = v => el("td", { class: "h-num" }, v);
  const linha = x => el("tr", { tabindex: "0", title: "Ver os lançamentos deste motorista", onclick: verDele(x),
    onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); verDele(x)(); } } },
  el("td", { class: "h-mot" }, x.motorista),
  el("td", {}, x.frotas.join(", ")),
  num(String(x.dias)),
  num(H.hhmm(x.trabalhado)),
  num(H.hhmm(x.extras50)),
  num(H.hhmm(x.extras100)),
  el("td", { class: "h-num h-extra" }, H.hhmm(x.extras)),
  num(H.decimal(x.extras).toLocaleString("pt-BR")),
  num(x.abaixo ? H.hhmm(x.abaixo) : "—"));
  const titulos = ["Motorista", "Frota", "Dias", "Trabalhado", "Extras 50%", "Extras 100%", "Total de extras", "Em decimal", "Abaixo da jornada"];
  const tabela = el("table", { class: "horas-tabela" },
    el("thead", {}, el("tr", {}, titulos.map((t, i) => el("th", { scope: "col", class: i >= 2 ? "h-num" : "" }, t)))),
    el("tbody", {}, H.resumo(lista).map(linha)));
  return el("section", { class: "cartao horas-cartao" },
    el("div", { class: "rolagem" }, tabela),
    el("p", { class: "frotas-pe dica" }, "Toque no motorista para ver os lançamentos dele."));
}

// ── lançar ───────────────────────────────────────────────────────────────────

/** O formulário do dia: data, motorista, frota, entrada, saída e intervalo;
 *  a conta aparece embaixo enquanto escreve. */
function abrirLancamento(l = null, padrao = {}) {
  const v = l || { data: padrao.data || (ui.horasMes === hoje().slice(0, 7) ? hoje() : `${ui.horasMes}-01`),
    motorista: padrao.motorista ?? ui.horasMotorista, frota: "", entrada: "", saida: "", intervalo: "01:00", jornada: "", tipo: "auto", obs: "" };
  const nomes = H.motoristas();
  const f = {
    data: entrada("h-data", v.data, { type: "date", required: true }),
    motorista: entrada("h-motorista", v.motorista, { list: "h-nomes", maxlength: 80, autofocus: l ? null : "", placeholder: "Nome do motorista" }),
    frota: entrada("h-frota", v.frota || H.frotaDe(v.motorista), { maxlength: 20, placeholder: "Ex.: 617" }),
    entrada: entrada("h-entrada", v.entrada, { type: "time" }),
    saida: entrada("h-saida", v.saida, { type: "time" }),
    intervalo: entrada("h-intervalo", v.intervalo, { type: "time" }),
    jornada: entrada("h-jornada", v.jornada, { type: "time" }),
    tipo: el("select", { id: "f-h-tipo", name: "tipo" }, Object.entries(H.TIPOS).map(([k, n]) =>
      el("option", { value: k, selected: k === (v.tipo || "auto") }, k === "auto" ? "Automático (100% domingo e feriado)" : n))),
    obs: el("textarea", { id: "f-h-obs", name: "obs", rows: 2, maxlength: 300 }, v.obs || ""),
  };
  const conta = el("p", { class: "h-conta", "aria-live": "polite" });
  const valores = () => Object.fromEntries(Object.entries(f).map(([k, c]) => [k, c.value]));
  const atualizar = () => {
    const x = valores();
    const jornadaDia = H.jornadaDoDia(x.data);
    f.jornada.placeholder = H.campoHora(jornadaDia);
    jornadaDica.textContent = x.data ? `Vazio: ${H.hhmm(jornadaDia)} (${H.feriado(x.data) || porExtenso(x.data).split(",")[0].toLowerCase()}).` : "";
    const { erros } = H.conferir(x);
    if (erros.entrada || erros.saida || erros.intervalo || erros.data) { conta.replaceChildren("Escreva a entrada e a saída para ver as horas."); conta.className = "h-conta"; return; }
    const c = H.calcular(x);
    conta.className = "h-conta" + (c.extras ? " tem" : "");
    conta.replaceChildren(`Trabalhou ${H.hhmm(c.trabalhado)} · jornada ${H.hhmm(c.jornada)} · `,
      c.extras ? el("b", {}, `${H.hhmm(c.extras)} extras a ${c.percentual}%`) : c.abaixo ? `${H.hhmm(c.abaixo)} abaixo da jornada` : "sem extras",
      c.feriado ? ` (${c.feriado})` : c.domingo ? " (domingo)" : "");
  };
  const jornadaDica = el("small", { class: "dica" });
  f.motorista.addEventListener("change", () => { if (!f.frota.value) f.frota.value = H.frotaDe(f.motorista.value); });
  const form = el("form", { class: "form form-horas", oninput: atualizar, onchange: atualizar, onsubmit: e => { e.preventDefault(); salvar(false); } },
    el("div", { class: "linha-2" }, campo("Dia", f.data, { nome: "data" }), campo("Motorista", f.motorista, { nome: "motorista" }), campo("Frota", f.frota, { nome: "frota" })),
    el("div", { class: "linha-2" }, campo("Entrada", f.entrada, { nome: "entrada" }), campo("Saída", f.saida, { nome: "saida", dica: "Antes da entrada? Passou da meia-noite." }),
      campo("Intervalo", f.intervalo, { nome: "intervalo", dica: "Almoço e descanso (horas:minutos)." })),
    conta,
    el("details", { class: "h-mais", open: !!(v.jornada || (v.tipo && v.tipo !== "auto")) || null },
      el("summary", {}, "Jornada do dia e percentual"),
      el("div", { class: "linha-2" },
        el("div", { class: "campo", dataset: { campo: "jornada" } }, el("label", { class: "rot", for: "f-h-jornada" }, "Jornada deste dia"), f.jornada, jornadaDica, el("small", { class: "erro", role: "alert" })),
        campo("Percentual das extras", f.tipo, { nome: "tipo" }))),
    campo("Observação", f.obs, { nome: "obs" }),
    listaDeEscolha("h-nomes", nomes));
  const salvar = outra => {
    const { limpo, erros } = H.conferir(valores());
    if (Object.keys(erros).length) return mostrarErros(form, erros);
    const feito = l ? H.editar(l.id, limpo) : H.lancar(limpo);
    if (!feito) return avisar("Não deu para lançar: o controle está cheio.");
    fechar();
    ui.horasMes = limpo.data.slice(0, 7);
    if (ui.horasAba === "exportar") ui.horasAba = "lancar";
    redesenhar();
    const c = H.calcular(limpo);
    avisar(`${l ? "Salvo" : "Lançado"}: ${limpo.motorista}, ${brData(limpo.data)} — ${c.extras ? `${H.hhmm(c.extras)} extras a ${c.percentual}%` : "sem extras"}.`);
    if (outra) setTimeout(() => abrirLancamento(null, { data: limpo.data }), 300);
  };
  abrir(l ? "Editar lançamento" : "Lançar horas", form, [
    l ? el("button", { type: "button", class: "perigo-link", onclick: () => {
      const saiu = H.excluir(l.id);
      fechar();
      redesenhar();
      if (saiu) avisar("Lançamento apagado.", { acao: () => { H.devolver(saiu); redesenhar(); }, tempo: 8000 });
    } }, "Apagar") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    l ? null : el("button", { type: "button", onclick: () => salvar(true), title: "Salva e abre outro lançamento no mesmo dia" }, "Salvar e lançar outro"),
    el("button", { type: "button", class: "primario", onclick: () => salvar(false) }, l ? "Salvar" : "Lançar"),
  ]);
  atualizar();
}

// ── jornada e feriados ───────────────────────────────────────────────────────

function abrirConfig() {
  const c = H.config();
  const jornada = SEMANA.map((d, i) => entrada(`h-j${i}`, H.campoHora(c.jornada[i]), { maxlength: 5, placeholder: "00:00", "aria-label": `Jornada de ${d}` }));
  const linhas = el("div", { class: "h-feriados" });
  const linhaFeriado = (f = { data: "", nome: "" }) => {
    const li = el("div", { class: "h-feriado-linha" },
      el("input", { type: "date", value: f.data, "aria-label": "Dia do feriado" }),
      el("input", { value: f.nome, maxlength: 60, placeholder: "Nome (ex.: feriado municipal)", "aria-label": "Nome do feriado" }),
      el("button", { type: "button", class: "mini perigo-link", "aria-label": "Tirar o feriado", onclick: () => li.remove() }, "×"));
    linhas.append(li);
    return li;
  };
  c.feriados.forEach(linhaFeriado);
  const ano = Number(ui.horasMes.slice(0, 4));
  const nac = Object.entries(H.nacionais(ano)).sort(([a], [b]) => a.localeCompare(b));
  const form = el("form", { class: "form", onsubmit: e => e.preventDefault() },
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Jornada de cada dia"),
      el("p", { class: "dica" }, "O que passa da jornada é hora extra. Dia com jornada 00:00 (como o domingo): tudo é extra."),
      el("div", { class: "h-semana" }, SEMANA.map((d, i) => el("label", {}, el("span", {}, d), jornada[i])))),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Feriados do estado e da cidade"),
      el("p", { class: "dica" }, "No feriado a jornada é zero e as extras são a 100%. Os nacionais já contam."),
      linhas,
      el("button", { type: "button", class: "mini forte", onclick: () => linhaFeriado().querySelector("input").focus() }, icone("mais"), "Feriado"),
      el("details", {}, el("summary", {}, `Os nacionais de ${ano}`),
        el("ul", { class: "h-nacionais" }, nac.map(([d, n]) => el("li", {}, el("b", {}, brData(d).slice(0, 5)), ` ${n}`))))));
  abrir("Jornada e feriados", form, [
    el("button", { type: "button", class: "perigo-link", onclick: () => jornada.forEach((j, i) => { j.value = H.campoHora(H.JORNADA_PADRAO[i]); }) }, "Voltar ao padrão"),
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: () => {
      const ruim = jornada.find(j => j.value.trim() && H.minutos(j.value) == null);
      jornada.forEach(j => j.classList.toggle("invalido", j === ruim));
      if (ruim) { avisar("Escreva a jornada em horas, como 08:00 ou 4:30."); return ruim.focus(); }
      const feriados = [...linhas.children].map(li => { const [d, n] = li.querySelectorAll("input"); return { data: d.value, nome: n.value }; }).filter(f => f.data);
      const ok = H.mudarConfig({ jornada: jornada.map(j => H.minutos(j.value) ?? 0), feriados });
      fechar();
      redesenhar();
      avisar(ok ? "Jornada e feriados salvos: as horas foram recontadas." : NAO_GUARDOU);
    } }, "Salvar"),
  ]);
}

// ── anexar Excel ─────────────────────────────────────────────────────────────

// o campo de arquivo, um só para a tela
const arquivo = el("input", { type: "file", accept: ".xlsx,.xlsm,.csv", hidden: true, "aria-hidden": "true" });
document.body.append(arquivo);
const escolherExcel = () => arquivo.click();
arquivo.addEventListener("change", async () => {
  const f = arquivo.files[0];
  arquivo.value = "";
  if (!f) return;
  const lendo = avisar("Lendo a planilha…", { tempo: 30000 });
  try {
    const tabelas = H.tabelasDoArquivo(await lerArquivo(new Uint8Array(await f.arrayBuffer()), f.name));
    if (!tabelas.length) {
      return avisar("Não achei as horas nessa planilha: ela precisa de uma linha de títulos com a Data, a Entrada e a Saída " +
        "(o motorista pode estar numa coluna ou no título, acima da tabela).", { tempo: 12000 });
    }
    conferirExcel(tabelas, f.name);
  } catch (e) {
    avisar(e instanceof ErroPlanilha ? e.message : "Não deu para ler esse arquivo. É uma planilha .xlsx ou .csv?", { tempo: 10000 });
  } finally {
    lendo.remove();
  }
});

/** "A", "B", … "AA": a letra da coluna, como no Excel. */
const letra = j => j < 26 ? String.fromCharCode(65 + j) : letra(Math.floor(j / 26) - 1) + String.fromCharCode(65 + (j % 26));

/** A conferência: a aba, qual coluna é qual campo, o motorista e a frota de
 *  quem não tem, e a prévia — o que entra, o que já estava lançado e as
 *  linhas com problema (com o número da linha no Excel). */
function conferirExcel(tabelas, nomeArquivo) {
  let t = tabelas[0], mapa = { ...t.mapa };
  const motorista = entrada("hx-motorista", t.motorista, { list: "hx-nomes", maxlength: 80, placeholder: "Para as linhas sem motorista" });
  const frota = entrada("hx-frota", "", { maxlength: 20, placeholder: "Para as linhas sem frota" });
  const colunas = el("div", { class: "linha-2 hx-colunas" });
  const resumo = el("div", { class: "hx-resumo", "aria-live": "polite" });
  const botao = el("button", { type: "button", class: "primario" }, "Lançar");
  let prontas = [];

  const montarColunas = () => colunas.replaceChildren(...H.CAMPOS.map(c => {
    const precisa = ["data", "entrada", "saida"].includes(c.id);
    const sel = el("select", { id: `f-hxc-${c.id}`, onchange: e => { mapa[c.id] = Number(e.target.value); atualizar(); } },
      el("option", { value: "-1" }, precisa ? "— escolha —" : "— não tem —"),
      t.cabecalho.map((titulo, j) => titulo ? el("option", { value: String(j), selected: mapa[c.id] === j }, `${letra(j)} · ${titulo}`) : null));
    return campo(c.rotulo + (precisa ? " *" : ""), sel, { nome: c.id });
  }));

  const atualizar = () => {
    const { linhas, semHorario } = H.linhasDoExcel(t, mapa, { motorista: motorista.value.trim(), frota: frota.value.trim() });
    const comErro = linhas.filter(x => Object.keys(x.erros).length);
    const repetidas = linhas.filter(x => x.repetido);
    prontas = linhas.filter(x => !x.repetido && !Object.keys(x.erros).length);
    const falta = ["data", "entrada", "saida"].filter(c => mapa[c] < 0);
    botao.disabled = !prontas.length || falta.length > 0;
    botao.textContent = prontas.length ? `Lançar ${plural(prontas.length, "dia", "dias")}` : "Lançar";
    const t2 = H.totais(prontas.map(x => x.limpo));
    const primeiroErro = x => Object.values(x.erros)[0];
    resumo.replaceChildren(...[
      falta.length ? el("p", { class: "erro-txt" }, `Escolha a coluna de: ${falta.map(c => H.CAMPOS.find(x => x.id === c).rotulo.toLowerCase()).join(", ")}.`) : null,
      el("p", { class: "hx-conta" },
        el("b", { class: "hx-ok" }, plural(prontas.length, "dia pronto", "dias prontos")), " para lançar",
        prontas.length ? [" — ", el("b", {}, `${H.hhmm(t2.extras)} extras`), ` (50%: ${H.hhmm(t2.extras50)} · 100%: ${H.hhmm(t2.extras100)}) de ${plural(t2.motoristas, "motorista", "motoristas")}`] : "",
        repetidas.length ? el("span", {}, ` · ${plural(repetidas.length, "já lançado", "já lançados")} (fica${repetidas.length === 1 ? "" : "m"} de fora)`) : null,
        semHorario ? el("span", {}, ` · ${plural(semHorario, "dia sem horário", "dias sem horário")} (folga, falta) de fora`) : null),
      comErro.length ? el("div", { class: "hx-erros" },
        el("p", {}, el("b", {}, plural(comErro.length, "linha com problema", "linhas com problema")), " (não entram; corrija na planilha e anexe de novo, ou lance à mão):"),
        el("ul", {}, comErro.slice(0, 6).map(x => el("li", {}, `Linha ${x.n}: ${primeiroErro(x)}`)),
          comErro.length > 6 ? el("li", {}, `e mais ${comErro.length - 6}…`) : null)) : null,
      prontas.length ? el("div", { class: "rolagem hx-previa" }, el("table", { class: "horas-tabela" },
        el("thead", {}, el("tr", {}, ["Linha", "Dia", "Motorista", "Frota", "Entrada", "Saída", "Intervalo", "Extras"].map(x => el("th", { scope: "col" }, x)))),
        el("tbody", {}, prontas.slice(0, 8).map(({ n, limpo }) => {
          const c = H.calcular(limpo);
          return el("tr", {}, el("td", {}, String(n)), el("td", {}, `${brData(limpo.data).slice(0, 5)} ${SEMANA[diaDaSemana(limpo.data)]}`),
            el("td", { class: "h-mot" }, limpo.motorista), el("td", {}, limpo.frota), el("td", {}, limpo.entrada), el("td", {}, limpo.saida),
            el("td", {}, limpo.intervalo || "—"), el("td", { class: "h-extra" + (c.extras ? "" : " zero") }, c.extras ? `${H.hhmm(c.extras)} (${c.percentual}%)` : "—"));
        })),
        prontas.length > 8 ? el("tfoot", {}, el("tr", {}, el("td", { colspan: "8" }, `e mais ${plural(prontas.length - 8, "dia", "dias")}`))) : null)) : null,
    ].filter(Boolean));
  };

  const trocarAba = i => {
    t = tabelas[i];
    mapa = { ...t.mapa };
    motorista.value = t.motorista;
    montarColunas();
    atualizar();
  };
  motorista.addEventListener("input", atualizar);
  frota.addEventListener("input", atualizar);
  botao.addEventListener("click", () => {
    if (!prontas.length) return;
    const ids = H.importar(prontas.map(x => x.limpo));
    fechar();
    const meses = prontas.map(x => x.limpo.data.slice(0, 7)).sort();
    ui.horasMes = meses.at(-1);
    ui.horasAba = "lancar";
    ui.horasMotorista = "";
    redesenhar();
    avisar(`${plural(ids.length, "dia lançado", "dias lançados")} do Excel` + (meses[0] !== meses.at(-1) ? ` (de ${nomeMes(meses[0]).toLowerCase()} a ${nomeMes(meses.at(-1)).toLowerCase()})` : "") + ".",
      { acao: () => { H.tirarImportados(ids); redesenhar(); }, tempo: 12000 });
  });

  montarColunas();
  abrir("Anexar Excel de horas", el("div", { class: "form form-horas-excel" },
    el("p", { class: "dica quebra" }, nomeArquivo),
    tabelas.length > 1 ? campo("Aba da planilha", el("select", { id: "f-hx-aba", onchange: e => trocarAba(Number(e.target.value)) },
      tabelas.map((x, i) => el("option", { value: String(i) }, `${x.nome} (${plural(x.linhas.length, "linha", "linhas")})`))), { nome: "aba" }) : null,
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Qual coluna é qual"),
      el("p", { class: "dica" }, "O site reconheceu pelos títulos; mude se alguma estiver errada. No ponto com entrada e saída duas vezes, o intervalo é o tempo entre a saída 1 e a entrada 2."),
      colunas),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Linhas sem motorista ou sem frota"),
      el("div", { class: "linha-2" }, campo("Motorista", motorista, { nome: "motorista", dica: "Uma aba por motorista? Escreva o nome aqui." }),
        campo("Frota", frota, { nome: "frota", dica: "Vazio: a do homem × frota." })),
      listaDeEscolha("hx-nomes", H.motoristas())),
    resumo), [
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    botao,
  ]);
  atualizar();
}

// ── exportar ─────────────────────────────────────────────────────────────────

const exp = { modo: "mes", mes: "", de: "", ate: "", motorista: "", lancamentos: true, resumo: true };

function periodo() {
  return exp.modo === "mes" ? { mes: exp.mes || ui.horasMes } : { de: exp.de, ate: exp.ate };
}

function telaExportar() {
  if (!exp.mes) exp.mes = ui.horasMes;
  if (!exp.de) { exp.de = `${ui.horasMes}-01`; exp.ate = hoje().slice(0, 7) === ui.horasMes ? hoje() : `${ui.horasMes}-${String(diasNoMes(ui.horasMes)).padStart(2, "0")}`; }
  const nomes = H.motoristas();
  const escolhidos = () => H.filtrar({ ...periodo(), motorista: exp.motorista });
  const previa = el("div", { class: "h-previa", "aria-live": "polite" });
  const botao = el("button", { type: "button", class: "primario", onclick: () => exportar(escolhidos()) }, icone("baixar"), "Baixar Excel");
  const atualizar = () => {
    const ls = escolhidos(), t = H.totais(ls);
    const nada = !ls.length || (!exp.lancamentos && !exp.resumo);
    botao.disabled = nada;
    previa.replaceChildren(...[
      ls.length ? el("p", {}, el("b", {}, plural(ls.length, "lançamento", "lançamentos")), ` de ${plural(t.motoristas, "motorista", "motoristas")} · `,
        el("b", {}, `${H.hhmm(t.extras)} extras`), ` (50%: ${H.hhmm(t.extras50)} · 100%: ${H.hhmm(t.extras100)})`)
        : el("p", { class: "vazio" }, "Nenhum lançamento nesse período" + (exp.motorista ? " para esse motorista." : ".")),
      !exp.lancamentos && !exp.resumo ? el("p", { class: "erro-txt" }, "Marque pelo menos uma aba.") : null,
      ls.length && (exp.lancamentos || exp.resumo) ? el("p", { class: "dica" }, `Abas: ${[exp.lancamentos ? "Lançamentos" : "", exp.resumo ? "Resumo por motorista" : ""].filter(Boolean).join(" e ")}. ` +
        "As horas vão como duração (somam no Excel) e também em decimal, para multiplicar pelo valor da hora.") : null].filter(Boolean));
  };
  const mexe = fn => e => { fn(e.target); atualizar(); };
  const radio = (valor, rotulo) => el("label", { class: "h-radio" },
    el("input", { type: "radio", name: "h-modo", value: valor, checked: exp.modo === valor, onchange: mexe(() => { exp.modo = valor; trocaModo(); }) }), rotulo);
  const blocoMes = el("div", { class: "h-periodo" }, campo("Mês", el("input", { id: "f-h-mes", type: "month", value: exp.mes, onchange: mexe(t => { exp.mes = t.value; }) })));
  const blocoDatas = el("div", { class: "h-periodo linha-2" },
    campo("De", el("input", { id: "f-h-de", type: "date", value: exp.de, onchange: mexe(t => { exp.de = t.value; }) })),
    campo("Até", el("input", { id: "f-h-ate", type: "date", value: exp.ate, onchange: mexe(t => { exp.ate = t.value; }) })));
  const trocaModo = () => { blocoMes.hidden = exp.modo !== "mes"; blocoDatas.hidden = exp.modo === "mes"; };
  trocaModo();
  const marca = (chave, rotulo, dica) => el("label", { class: "h-marca" },
    el("input", { type: "checkbox", checked: exp[chave], onchange: mexe(t => { exp[chave] = t.checked; }) }),
    el("span", {}, el("b", {}, rotulo), el("small", {}, dica)));
  const corpo = el("section", { class: "cartao h-exportar" },
    el("h2", {}, "Exportar para o Excel"),
    el("p", { class: "dica" }, "Uma planilha .xlsx com os lançamentos e o resumo por motorista, pronta para a folha de pagamento."),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Período"),
      el("div", { class: "h-radios" }, radio("mes", "Um mês"), radio("datas", "De um dia a outro")),
      blocoMes, blocoDatas),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Motorista"),
      el("select", { "aria-label": "Motorista", onchange: mexe(t => { exp.motorista = t.value; }) },
        el("option", { value: "" }, "Todos os motoristas"), nomes.map(n => el("option", { value: n, selected: n === exp.motorista }, n)))),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "O que vai na planilha"),
      marca("lancamentos", "Lançamentos", "Um dia por linha: entrada, saída, intervalo, trabalhado, jornada, extras e percentual, com o total."),
      marca("resumo", "Resumo por motorista", "Uma linha por motorista: dias, horas trabalhadas, extras a 50% e a 100% e o total.")),
    previa,
    el("div", { class: "botoes" }, botao));
  atualizar();
  return el("div", { class: "horas" }, corpo);
}

async function exportar(lista) {
  if (!lista.length) return avisar("Nenhum lançamento nesse período.");
  const abas = [exp.lancamentos ? H.abaLancamentos(lista) : null, exp.resumo ? H.abaResumo(lista) : null].filter(Boolean);
  if (!abas.length) return avisar("Marque pelo menos uma aba.");
  const p = periodo();
  const quando = p.mes || `${p.de || "inicio"}-a-${p.ate || "hoje"}`;
  const quem = exp.motorista ? "-" + exp.motorista.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
  baixar(`horas-extras-${quando}${quem}.xlsx`, await gerarXlsx({ abas }), XLSX);
  avisar("Planilha de horas extras baixada.");
}
