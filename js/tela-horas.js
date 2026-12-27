// A tela Controle de horas extras (em Gestão), no formato da planilha
// "PROGRAMAÇÃO H.E": três abas — Programação H.E (cada motorista em cada dia,
// agrupado por dia: Motorista, Programação, Jornada, Data, Dia e Operação, e
// as horas extras que o site conta), Resumo por motorista e Exportar Excel
// (a mesma planilha, com as horas). A carga normal da semana, o horário
// padrão e os feriados da cidade ficam em "Carga e feriados", e "Anexar
// Excel" traz as linhas de uma planilha, conferidas antes de lançar.

import { el, hoje, plural, brData, somaMes, nomeMes, diaDaSemana, diasNoMes, SEMANA, porExtenso, ehData } from "./util.js";
import * as H from "./horas.js";
import { ui, redesenhar, redesenharCorpo } from "./estado.js";
import { abrir, fechar, campo, entrada, lista as listaDeEscolha, mostrarErros } from "./caixas.js";
import { icone, avisar, baixar, segmentos } from "./ui.js";
import { gerarXlsx, lerArquivo, ErroPlanilha } from "./excel.js";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ABAS = [["lancar", "Programação H.E"], ["resumo", "Resumo por motorista"], ["exportar", "Exportar Excel"]];
const NAO_GUARDOU = "O navegador não deixou guardar. Janela anônima ou memória cheia?";

const doMes = () => H.filtrar({ mes: ui.horasMes, motorista: ui.horasMotorista, busca: ui.horasBusca });

function mudarMes(m) {
  ui.horasMes = m;
  redesenhar();
}

/** "2026-12-26" + 1 → "2026-12-27". */
const somaDias = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** O dia que vem no formulário: no mês de hoje, o próximo sábado (ou hoje,
 *  se é fim de semana); noutro mês, o primeiro sábado dele. */
function diaSugerido() {
  let d = ui.horasMes === hoje().slice(0, 7) ? hoje() : `${ui.horasMes}-01`;
  if (diaDaSemana(d) === 6 && d === hoje()) return d;
  while (diaDaSemana(d) !== 5) d = somaDias(d, 1);
  return d;
}

/** "Sábado, 26/12" (com o feriado). */
const tituloDoDia = iso => `${porExtenso(iso).split(",")[0]}, ${brData(iso).slice(0, 5)}`;

export const horasExtras = {
  titulo: "Controle de horas extras",
  nova: { rotulo: "Programar H.E", acao: () => abrirLancamento() },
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
        el("input", { type: "search", class: "busca", value: ui.horasBusca, "aria-label": "Buscar na programação",
          placeholder: "Buscar motorista, programação, operação…", oninput: e => { ui.horasBusca = e.target.value; redesenharCorpo(); } }),
        el("select", { "aria-label": "Motorista", onchange: e => { ui.horasMotorista = e.target.value; redesenharCorpo(); } },
          el("option", { value: "" }, "Todos os motoristas"),
          nomes.map(n => el("option", { value: n, selected: n === ui.horasMotorista }, n)))],
      el("span", { class: "vao" }),
      el("button", { type: "button", onclick: escolherExcel, title: "Trazer as linhas de uma planilha do Excel (.xlsx ou .csv), como a PROGRAMAÇÃO H.E" }, icone("anexar"), "Anexar Excel"),
      el("button", { type: "button", onclick: abrirConfig, title: "A carga normal de cada dia, o horário padrão e os feriados" }, "Carga e feriados"));
  },
  corpo() {
    if (ui.horasAba === "exportar") return telaExportar();
    const lista = doMes();
    return el("div", { class: "horas" },
      numeros(H.totais(lista), lista),
      ui.horasAba === "resumo" ? resumo(lista) : programacao(lista));
  },
};

// ── números e tabelas ────────────────────────────────────────────────────────

function numeros(t, lista) {
  const num = (valor, rotulo, sub = "", classe = "") => el("div", { class: "num" + (classe ? " " + classe : "") },
    el("b", {}, valor), el("span", {}, rotulo), sub ? el("small", {}, sub) : null);
  const dias = new Set(lista.map(l => l.data)).size;
  return el("div", { class: "nums nums-horas" },
    num(H.hhmm(t.extras), "H.E. no mês", `${H.decimal(t.extras).toLocaleString("pt-BR")} h em decimal`, t.extras ? "destaque" : ""),
    num(H.hhmm(t.extras50), "H.E. a 50%", "sábado e dias úteis"),
    num(H.hhmm(t.extras100), "H.E. a 100%", "domingo e feriado"),
    num(String(dias), dias === 1 ? "Dia programado" : "Dias programados", plural(t.lancamentos, "lançamento", "lançamentos")),
    num(String(t.motoristas), t.motoristas === 1 ? "Motorista" : "Motoristas", `${H.hhmm(t.trabalhado)} trabalhadas`));
}

function vazio() {
  if (ui.horasBusca || ui.horasMotorista) {
    return el("section", { class: "cartao boas-vindas horas-vazio" },
      el("h2", {}, `Nada encontrado em ${nomeMes(ui.horasMes).toLowerCase()}`),
      el("p", {}, ui.horasBusca ? `Nenhuma linha com “${ui.horasBusca}”` + (ui.horasMotorista ? ` para ${ui.horasMotorista}.` : ".") : `Nada programado para ${ui.horasMotorista}.`),
      el("div", { class: "botoes" }, el("button", { type: "button", onclick: () => { ui.horasBusca = ""; ui.horasMotorista = ""; redesenhar(); } }, "Ver todos")));
  }
  return el("section", { class: "cartao boas-vindas horas-vazio" },
    el("h2", {}, `Nada programado em ${nomeMes(ui.horasMes).toLowerCase()}`),
    el("p", {}, "Como na planilha PROGRAMAÇÃO H.E: cada linha é um motorista num dia — a programação (origem x destino), a jornada, o dia e a operação. " +
      "O site conta as horas extras: a 50% no sábado e nos dias úteis, a 100% no domingo e no feriado."),
    el("p", { class: "dica" }, "Já tem a planilha? ", el("b", {}, "Anexar Excel"), " traz as linhas dela. Os motoristas do homem × frota (na Relação de frotas) aparecem como sugestão."),
    el("div", { class: "botoes" },
      el("button", { type: "button", class: "primario", onclick: () => abrirLancamento() }, icone("mais"), "Programar H.E"),
      el("button", { type: "button", onclick: escolherExcel }, icone("anexar"), "Anexar Excel")));
}

const TITULOS = ["Motorista", "Programação", "Jornada", "Data", "Dia", "Operação", "H.E.", "%"];

/** A programação do mês, como a planilha, agrupada por dia. */
function programacao(lista) {
  if (!lista.length) return vazio();
  const abre = l => () => abrirLancamento(l);
  const linha = l => {
    const c = H.calcular(l);
    return el("tr", { tabindex: "0", "aria-label": `${l.motorista}, ${brData(l.data)}: editar`, onclick: abre(l),
      onkeydown: e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abre(l)(); } } },
    el("td", { class: "h-mot" }, l.motorista, l.frota ? el("small", {}, `frota ${l.frota}`) : null),
    el("td", { class: "h-prog" }, l.programacao || el("span", { class: "h-falta" }, "—")),
    el("td", { class: "h-jornada" }, `${l.entrada} – ${l.saida}`,
      el("small", { class: l.jornada ? "h-mudou" : "" }, l.intervalo ? `intervalo ${H.hhmm(H.minutos(l.intervalo))}` : "sem intervalo", l.jornada ? ` · carga ${H.hhmm(c.jornada)}` : "")),
    el("td", { class: "h-num" }, brData(l.data)),
    el("td", { class: "h-dia" }, H.nomeDoDia(l.data), c.feriado ? el("small", { class: "h-feriado", title: c.feriado }, c.feriado) : null),
    el("td", { class: "h-op" }, l.operacao || el("span", { class: "h-falta" }, "—"), l.obs ? el("small", {}, l.obs) : null),
    el("td", { class: "h-num h-extra" + (c.extras ? "" : " zero") }, c.extras ? H.hhmm(c.extras) : c.abaixo ? el("small", { class: "h-abaixo", title: "Abaixo da carga normal" }, `−${H.hhmm(c.abaixo)}`) : "—"),
    el("td", {}, c.extras ? el("span", { class: "chip-f " + (c.percentual === 100 ? "c-roxo" : "c-azul") }, `${c.percentual}%`) : ""));
  };
  const grupo = ({ data, lista: ls }) => {
    const t = H.totais(ls), fer = H.feriado(data);
    return [
      el("tr", { class: "h-grupo" }, el("th", { scope: "rowgroup", colspan: String(TITULOS.length) },
        el("div", { class: "h-grupo-in" },
          el("b", {}, tituloDoDia(data)),
          fer ? el("span", { class: "chip-f c-roxo" }, fer) : null,
          el("span", { class: "h-grupo-conta" }, `${plural(t.motoristas, "motorista", "motoristas")} · `, el("b", {}, `${H.hhmm(t.extras)} H.E.`)),
          el("span", { class: "vao" }),
          el("button", { type: "button", class: "mini", onclick: () => abrirLancamento(null, { data }), title: "Programar mais um motorista neste dia" }, icone("mais"), "Programar"),
          el("button", { type: "button", class: "mini", onclick: () => abrirRepetir(data, ls), title: "Repetir esta programação em outro dia (o domingo, o próximo sábado…)" }, "Repetir em outro dia")))),
      ...ls.map(linha)];
  };
  const t = H.totais(lista);
  return el("section", { class: "cartao horas-cartao" },
    el("div", { class: "rolagem" }, el("table", { class: "horas-tabela he-tabela" },
      el("thead", {}, el("tr", {}, TITULOS.map((x, i) => el("th", { scope: "col", class: i === 3 || i === 6 ? "h-num" : "" }, x)))),
      el("tbody", {}, H.porDia(lista).map(grupo)),
      el("tfoot", {}, el("tr", {},
        el("th", { scope: "row", colspan: "6" }, `Total — ${plural(lista.length, "lançamento", "lançamentos")} · ${H.hhmm(t.trabalhado)} trabalhadas`),
        el("td", { class: "h-num h-extra" }, H.hhmm(t.extras)),
        el("td", { class: "h-split" }, `50%: ${H.hhmm(t.extras50)} · 100%: ${H.hhmm(t.extras100)}`))))),
    el("p", { class: "frotas-pe dica" }, "Toque na linha para editar ou apagar. Carga normal em itálico: mudada só naquele dia."));
}

function resumo(lista) {
  if (!lista.length) return vazio();
  const verDele = x => () => { ui.horasMotorista = x.motorista; ui.horasAba = "lancar"; redesenhar(); };
  const num = v => el("td", { class: "h-num" }, v);
  const linha = x => el("tr", { tabindex: "0", title: "Ver a programação deste motorista", onclick: verDele(x),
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
  const titulos = ["Motorista", "Frota", "Dias", "Trabalhado", "H.E. 50%", "H.E. 100%", "Total de H.E.", "Em decimal", "Abaixo da carga"];
  const tabela = el("table", { class: "horas-tabela" },
    el("thead", {}, el("tr", {}, titulos.map((t, i) => el("th", { scope: "col", class: i >= 2 ? "h-num" : "" }, t)))),
    el("tbody", {}, H.resumo(lista).map(linha)));
  return el("section", { class: "cartao horas-cartao" },
    el("div", { class: "rolagem" }, tabela),
    el("p", { class: "frotas-pe dica" }, "Toque no motorista para ver a programação dele."));
}

// ── programar ────────────────────────────────────────────────────────────────

/** O formulário, na ordem da planilha: motorista, programação, jornada
 *  (início, fim e intervalo), dia e operação; a conta aparece embaixo
 *  enquanto escreve. `padrao`: o que vem preenchido (o dia, a programação,
 *  a operação e o horário de "Salvar e programar outro"). */
function abrirLancamento(l = null, padrao = {}) {
  const hp = H.config().horario;
  const v = l || { data: padrao.data || diaSugerido(), motorista: padrao.motorista ?? ui.horasMotorista, frota: "",
    programacao: padrao.programacao || "", operacao: padrao.operacao || "",
    entrada: padrao.entrada ?? hp.entrada, saida: padrao.saida ?? hp.saida, intervalo: padrao.intervalo ?? hp.intervalo, jornada: "", tipo: "auto", obs: "" };
  const f = {
    motorista: entrada("h-motorista", v.motorista, { list: "h-nomes", maxlength: 80, autofocus: l ? null : "", placeholder: "Nome do motorista" }),
    frota: entrada("h-frota", v.frota || H.frotaDe(v.motorista), { maxlength: 20, placeholder: "Ex.: 617" }),
    programacao: entrada("h-programacao", v.programacao || "", { list: "h-progs", maxlength: 150, placeholder: "Ex.: FORTALEZA/CE X MOSSORÓ/RN" }),
    entrada: entrada("h-entrada", v.entrada, { type: "time" }),
    saida: entrada("h-saida", v.saida, { type: "time" }),
    intervalo: entrada("h-intervalo", v.intervalo, { type: "time" }),
    data: entrada("h-data", v.data, { type: "date", required: true }),
    operacao: entrada("h-operacao", v.operacao || "", { list: "h-ops", maxlength: 200, placeholder: "Ex.: OPERAÇÃO F100, APOIO PÁTIO" }),
    jornada: entrada("h-jornada", v.jornada, { type: "time" }),
    tipo: el("select", { id: "f-h-tipo", name: "tipo" }, Object.entries(H.TIPOS).map(([k, n]) =>
      el("option", { value: k, selected: k === (v.tipo || "auto") }, k === "auto" ? "Automático (100% domingo e feriado)" : n))),
    obs: el("textarea", { id: "f-h-obs", name: "obs", rows: 2, maxlength: 300 }, v.obs || ""),
  };
  const conta = el("p", { class: "h-conta", "aria-live": "polite" });
  const diaDica = el("small", { class: "dica" });
  const jornadaDica = el("small", { class: "dica" });
  const valores = () => Object.fromEntries(Object.entries(f).map(([k, c]) => [k, c.value]));
  const atualizar = () => {
    const x = valores();
    const carga = H.jornadaDoDia(x.data);
    f.jornada.placeholder = H.campoHora(carga);
    diaDica.textContent = x.data ? `${H.nomeDoDia(x.data)}${H.feriado(x.data) ? ` · ${H.feriado(x.data)}` : ""} · carga normal ${H.hhmm(carga)}` : "";
    jornadaDica.textContent = x.data ? `Vazio: ${H.hhmm(carga)} (${H.feriado(x.data) || porExtenso(x.data).split(",")[0].toLowerCase()}).` : "";
    for (const b of chips.children) b.classList.toggle("ativo", b.dataset.e === x.entrada && b.dataset.s === x.saida);
    const { erros } = H.conferir(x);
    if (erros.entrada || erros.saida || erros.intervalo || erros.data) { conta.replaceChildren("Escreva o início e o fim da jornada para ver as horas."); conta.className = "h-conta"; return; }
    const c = H.calcular(x);
    conta.className = "h-conta" + (c.extras ? " tem" : "");
    conta.replaceChildren(`Trabalha ${H.hhmm(c.trabalhado)} · carga normal ${H.hhmm(c.jornada)} · `,
      c.extras ? el("b", {}, `${H.hhmm(c.extras)} de H.E. a ${c.percentual}%`) : c.abaixo ? `${H.hhmm(c.abaixo)} abaixo da carga` : "sem H.E.",
      c.feriado ? ` (${c.feriado})` : c.domingo ? " (domingo)" : "");
  };
  const usar = h => () => { f.entrada.value = h.entrada; f.saida.value = h.saida; f.intervalo.value = h.intervalo; atualizar(); };
  const chips = el("div", { class: "h-chips", role: "group", "aria-label": "Horários usados" },
    H.horariosUsados().map(h => el("button", { type: "button", class: "pilula", dataset: { e: h.entrada, s: h.saida }, onclick: usar(h),
      title: h.intervalo ? `Com ${H.hhmm(H.minutos(h.intervalo))} de intervalo` : "Sem intervalo" }, `${h.entrada} – ${h.saida}`)));
  f.motorista.addEventListener("change", () => { if (!f.frota.value) f.frota.value = H.frotaDe(f.motorista.value); });
  const form = el("form", { class: "form form-horas", oninput: atualizar, onchange: atualizar, onsubmit: e => { e.preventDefault(); salvar(false); } },
    el("div", { class: "linha-2 h-linha-mot" }, campo("Motorista", f.motorista, { nome: "motorista" }), campo("Frota", f.frota, { nome: "frota" })),
    campo("Programação", f.programacao, { nome: "programacao", dica: "Origem x destino, ou onde fica (ex.: FORTALEZA/CE)." }),
    el("fieldset", { class: "grupo-form h-jornada-campos" }, el("legend", {}, "Jornada"),
      chips,
      el("div", { class: "linha-2" }, campo("Início", f.entrada, { nome: "entrada" }), campo("Fim", f.saida, { nome: "saida", dica: "Antes do início? Passou da meia-noite." }),
        campo("Intervalo", f.intervalo, { nome: "intervalo", dica: "Almoço (vazio: sem intervalo)." }))),
    el("div", { class: "linha-2" }, el("div", { class: "campo", dataset: { campo: "data" } }, el("label", { class: "rot", for: "f-h-data" }, "Data"), f.data, diaDica, el("small", { class: "erro", role: "alert" })),
      campo("Operação", f.operacao, { nome: "operacao" })),
    conta,
    el("details", { class: "h-mais", open: !!(v.jornada || (v.tipo && v.tipo !== "auto")) || null },
      el("summary", {}, "Carga normal do dia e percentual"),
      el("div", { class: "linha-2" },
        el("div", { class: "campo", dataset: { campo: "jornada" } }, el("label", { class: "rot", for: "f-h-jornada" }, "Carga normal deste dia"), f.jornada, jornadaDica, el("small", { class: "erro", role: "alert" })),
        campo("Percentual da H.E.", f.tipo, { nome: "tipo" }))),
    campo("Observação", f.obs, { nome: "obs" }),
    listaDeEscolha("h-nomes", H.motoristas()),
    listaDeEscolha("h-progs", H.sugestoes("programacao")),
    listaDeEscolha("h-ops", H.sugestoes("operacao")));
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
    avisar(`${l ? "Salvo" : "Programado"}: ${limpo.motorista}, ${tituloDoDia(limpo.data).toLowerCase()} — ${c.extras ? `${H.hhmm(c.extras)} de H.E. a ${c.percentual}%` : "sem H.E."}.`);
    if (outra) {
      const { data, programacao, operacao, entrada: e, saida, intervalo } = limpo;
      setTimeout(() => abrirLancamento(null, { data, programacao, operacao, entrada: e, saida, intervalo, motorista: "" }), 300);
    }
  };
  abrir(l ? "Editar programação" : "Programar H.E", form, [
    l ? el("button", { type: "button", class: "perigo-link", onclick: () => {
      const saiu = H.excluir(l.id);
      fechar();
      redesenhar();
      if (saiu) avisar("Linha apagada.", { acao: () => { H.devolver(saiu); redesenhar(); }, tempo: 8000 });
    } }, "Apagar") : null,
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    l ? null : el("button", { type: "button", onclick: () => salvar(true), title: "Salva e abre outro no mesmo dia, com a mesma programação, operação e jornada" }, "Salvar e programar outro"),
    el("button", { type: "button", class: "primario", onclick: () => salvar(false) }, l ? "Salvar" : "Programar"),
  ]);
  atualizar();
}

/** Repete a programação de um dia (as linhas que aparecem) em outro. */
function abrirRepetir(data, ls) {
  const sugerido = diaDaSemana(data) === 5 ? somaDias(data, 1) : somaDias(data, 7);
  const para = entrada("h-repetir", sugerido, { type: "date", required: true });
  const conta = el("p", { class: "dica", "aria-live": "polite" });
  const atualizar = () => {
    conta.textContent = ehData(para.value) ? `Vai para ${tituloDoDia(para.value).toLowerCase()} (${H.nomeDoDia(para.value)}) com a mesma programação, jornada e operação. Quem já está nesse dia, no mesmo horário, não repete.` : "Escolha o dia.";
  };
  para.addEventListener("input", atualizar);
  const repetir = () => {
    if (!ehData(para.value) || para.value === data) return mostrarErros(form, { para: para.value === data ? "Escolha outro dia." : "Escolha o dia." });
    const ids = H.repetirDia(data, para.value, ls);
    fechar();
    if (!ids.length) return avisar("Todos já estavam programados nesse dia.");
    ui.horasMes = para.value.slice(0, 7);
    redesenhar();
    avisar(`${plural(ids.length, "motorista programado", "motoristas programados")} em ${tituloDoDia(para.value).toLowerCase()}.`,
      { acao: () => { H.tirarImportados(ids); redesenhar(); }, tempo: 10000 });
  };
  const form = el("form", { class: "form", onsubmit: e => { e.preventDefault(); repetir(); } },
    el("p", {}, `A programação de ${tituloDoDia(data).toLowerCase()}: `, el("b", {}, plural(ls.length, "linha", "linhas")), "."),
    campo("Repetir em", para, { nome: "para" }),
    conta);
  abrir("Repetir em outro dia", form, [
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: repetir }, "Repetir"),
  ]);
  atualizar();
}

// ── carga e feriados ─────────────────────────────────────────────────────────

function abrirConfig() {
  const c = H.config();
  const hora = (id, valor, rotulo) => entrada(id, valor, { maxlength: 5, placeholder: "00:00", "aria-label": rotulo });
  const horario = { entrada: hora("h-he", c.horario.entrada, "Início"), saida: hora("h-hs", c.horario.saida, "Fim"), intervalo: hora("h-hi", c.horario.intervalo, "Intervalo") };
  const jornada = SEMANA.map((d, i) => hora(`h-j${i}`, H.campoHora(c.jornada[i]), `Carga normal de ${d}`));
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
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Horário padrão"),
      el("p", { class: "dica" }, "Vem preenchido ao programar. O intervalo também vale para as linhas do Excel sem intervalo (nos dias de mais de 6 h)."),
      el("div", { class: "h-semana h-horario" },
        el("label", {}, el("span", {}, "Início"), horario.entrada), el("label", {}, el("span", {}, "Fim"), horario.saida),
        el("label", {}, el("span", {}, "Intervalo"), horario.intervalo))),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Carga normal de cada dia"),
      el("p", { class: "dica" }, "O que passa da carga é hora extra. Com 00:00 (como sábado e domingo), o dia todo é H.E."),
      el("div", { class: "h-semana" }, SEMANA.map((d, i) => el("label", {}, el("span", {}, d), jornada[i])))),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Feriados do estado e da cidade"),
      el("p", { class: "dica" }, "No feriado a carga é zero e a H.E. é a 100%. Os nacionais já contam."),
      linhas,
      el("button", { type: "button", class: "mini forte", onclick: () => linhaFeriado().querySelector("input").focus() }, icone("mais"), "Feriado"),
      el("details", {}, el("summary", {}, `Os nacionais de ${ano}`),
        el("ul", { class: "h-nacionais" }, nac.map(([d, n]) => el("li", {}, el("b", {}, brData(d).slice(0, 5)), ` ${n}`))))));
  const campos = [horario.entrada, horario.saida, horario.intervalo, ...jornada];
  abrir("Carga e feriados", form, [
    el("button", { type: "button", class: "perigo-link", onclick: () => {
      jornada.forEach((j, i) => { j.value = H.campoHora(H.JORNADA_PADRAO[i]); });
      Object.entries(H.HORARIO_PADRAO).forEach(([k, x]) => { horario[k].value = x; });
    } }, "Voltar ao padrão"),
    el("span", { class: "vao" }),
    el("button", { type: "button", onclick: fechar }, "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: () => {
      const precisa = [horario.entrada, horario.saida];
      const ruim = campos.find(j => (j.value.trim() || precisa.includes(j)) && H.minutos(j.value) == null);
      campos.forEach(j => j.classList.toggle("invalido", j === ruim));
      if (ruim) { avisar("Escreva as horas como 07:50 ou 8:48."); return ruim.focus(); }
      const feriados = [...linhas.children].map(li => { const [d, n] = li.querySelectorAll("input"); return { data: d.value, nome: n.value }; }).filter(f => f.data);
      const ok = H.mudarConfig({ jornada: jornada.map(j => H.minutos(j.value) ?? 0), feriados,
        horario: { entrada: horario.entrada.value, saida: horario.saida.value, intervalo: horario.intervalo.value } });
      fechar();
      redesenhar();
      avisar(ok ? "Carga e feriados salvos: as horas foram recontadas." : NAO_GUARDOU);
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
  const intervalo = entrada("hx-intervalo", H.config().horario.intervalo, { type: "time" });
  const colunas = el("div", { class: "linha-2 hx-colunas" });
  const resumo = el("div", { class: "hx-resumo", "aria-live": "polite" });
  const botao = el("button", { type: "button", class: "primario" }, "Lançar");
  let prontas = [];

  const montarColunas = () => colunas.replaceChildren(...H.CAMPOS.map(c => {
    const precisa = ["data", "entrada", "saida"].includes(c.id);
    const sel = el("select", { id: `f-hxc-${c.id}`, onchange: e => { mapa[c.id] = Number(e.target.value); atualizar(); } },
      el("option", { value: "-1" }, precisa ? "— escolha —" : "— não tem —"),
      t.cabecalho.map((titulo, j) => el("option", { value: String(j), selected: mapa[c.id] === j },
        `${letra(j)} · ${titulo || (j > 0 && /jornada|hor[aá]rio/i.test(t.cabecalho[j - 1]) ? "(sem título, o fim da Jornada)" : "(sem título)")}`)));
    return campo(c.rotulo + (precisa ? " *" : ""), sel, { nome: c.id });
  }));

  const atualizar = () => {
    const { linhas, semHorario } = H.linhasDoExcel(t, mapa, { motorista: motorista.value.trim(), frota: frota.value.trim(), intervalo: intervalo.value });
    const comErro = linhas.filter(x => Object.keys(x.erros).length);
    const repetidas = linhas.filter(x => x.repetido);
    prontas = linhas.filter(x => !x.repetido && !Object.keys(x.erros).length);
    const falta = ["data", "entrada", "saida"].filter(c => mapa[c] < 0);
    botao.disabled = !prontas.length || falta.length > 0;
    botao.textContent = prontas.length ? `Lançar ${plural(prontas.length, "linha", "linhas")}` : "Lançar";
    const t2 = H.totais(prontas.map(x => x.limpo));
    const primeiroErro = x => Object.values(x.erros)[0];
    resumo.replaceChildren(...[
      falta.length ? el("p", { class: "erro-txt" }, `Escolha a coluna de: ${falta.map(c => H.CAMPOS.find(x => x.id === c).rotulo.toLowerCase()).join(", ")}.`) : null,
      el("p", { class: "hx-conta" },
        el("b", { class: "hx-ok" }, plural(prontas.length, "linha pronta", "linhas prontas")), " para lançar",
        prontas.length ? [" — ", el("b", {}, `${H.hhmm(t2.extras)} de H.E.`), ` (50%: ${H.hhmm(t2.extras50)} · 100%: ${H.hhmm(t2.extras100)}) de ${plural(t2.motoristas, "motorista", "motoristas")}`] : "",
        repetidas.length ? el("span", {}, ` · ${plural(repetidas.length, "já lançado", "já lançados")} (fica${repetidas.length === 1 ? "" : "m"} de fora)`) : null,
        semHorario ? el("span", {}, ` · ${plural(semHorario, "dia sem horário", "dias sem horário")} (folga, falta) de fora`) : null),
      comErro.length ? el("div", { class: "hx-erros" },
        el("p", {}, el("b", {}, plural(comErro.length, "linha com problema", "linhas com problema")), " (não entram; corrija na planilha e anexe de novo, ou lance à mão):"),
        el("ul", {}, comErro.slice(0, 6).map(x => el("li", {}, `Linha ${x.n}: ${primeiroErro(x)}`)),
          comErro.length > 6 ? el("li", {}, `e mais ${comErro.length - 6}…`) : null)) : null,
      prontas.length ? el("div", { class: "rolagem hx-previa" }, el("table", { class: "horas-tabela" },
        el("thead", {}, el("tr", {}, ["Linha", "Motorista", "Programação", "Jornada", "Data", "Operação", "H.E."].map(x => el("th", { scope: "col" }, x)))),
        el("tbody", {}, prontas.slice(0, 8).map(({ n, limpo }) => {
          const c = H.calcular(limpo);
          return el("tr", {}, el("td", {}, String(n)), el("td", { class: "h-mot" }, limpo.motorista), el("td", { class: "h-prog" }, limpo.programacao || "—"),
            el("td", { class: "h-jornada" }, `${limpo.entrada} – ${limpo.saida}`, el("small", {}, limpo.intervalo ? `intervalo ${H.hhmm(H.minutos(limpo.intervalo))}` : "sem intervalo")),
            el("td", {}, `${brData(limpo.data).slice(0, 5)} ${SEMANA[diaDaSemana(limpo.data)]}`), el("td", { class: "h-op" }, limpo.operacao || "—"),
            el("td", { class: "h-extra" + (c.extras ? "" : " zero") }, c.extras ? `${H.hhmm(c.extras)} (${c.percentual}%)` : "—"));
        })),
        prontas.length > 8 ? el("tfoot", {}, el("tr", {}, el("td", { colspan: "7" }, `e mais ${plural(prontas.length - 8, "linha", "linhas")}`))) : null)) : null,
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
  intervalo.addEventListener("input", atualizar);
  botao.addEventListener("click", () => {
    if (!prontas.length) return;
    const ids = H.importar(prontas.map(x => x.limpo));
    fechar();
    const meses = prontas.map(x => x.limpo.data.slice(0, 7)).sort();
    ui.horasMes = meses.at(-1);
    ui.horasAba = "lancar";
    ui.horasMotorista = "";
    redesenhar();
    avisar(`${plural(ids.length, "linha lançada", "linhas lançadas")} do Excel` + (meses[0] !== meses.at(-1) ? ` (de ${nomeMes(meses[0]).toLowerCase()} a ${nomeMes(meses.at(-1)).toLowerCase()})` : "") + ".",
      { acao: () => { H.tirarImportados(ids); redesenhar(); }, tempo: 12000 });
  });

  montarColunas();
  abrir("Anexar Excel", el("div", { class: "form form-horas-excel" },
    el("p", { class: "dica quebra" }, nomeArquivo),
    tabelas.length > 1 ? campo("Aba da planilha", el("select", { id: "f-hx-aba", onchange: e => trocarAba(Number(e.target.value)) },
      tabelas.map((x, i) => el("option", { value: String(i) }, `${x.nome} (${plural(x.linhas.length, "linha", "linhas")})`))), { nome: "aba" }) : null,
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Qual coluna é qual"),
      el("p", { class: "dica" }, "O site reconheceu pelos títulos; mude se alguma estiver errada. Na PROGRAMAÇÃO H.E, a Jornada são duas colunas: o início e o fim. " +
        "No ponto com entrada e saída duas vezes, o intervalo é o tempo entre a saída 1 e a entrada 2."),
      colunas),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "O que a planilha não diz"),
      el("div", { class: "linha-2" }, campo("Motorista", motorista, { nome: "motorista", dica: "Uma aba por motorista? Escreva o nome aqui." }),
        campo("Frota", frota, { nome: "frota", dica: "Vazio: a do homem × frota." }),
        campo("Intervalo", intervalo, { nome: "intervalo", dica: "Nos dias de mais de 6 h sem intervalo (vazio: nenhum)." })),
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
      ls.length ? el("p", {}, el("b", {}, plural(ls.length, "linha", "linhas")), ` de ${plural(new Set(ls.map(l => l.data)).size, "dia", "dias")} e ${plural(t.motoristas, "motorista", "motoristas")} · `,
        el("b", {}, `${H.hhmm(t.extras)} de H.E.`), ` (50%: ${H.hhmm(t.extras50)} · 100%: ${H.hhmm(t.extras100)})`)
        : el("p", { class: "vazio" }, "Nada programado nesse período" + (exp.motorista ? " para esse motorista." : ".")),
      !exp.lancamentos && !exp.resumo ? el("p", { class: "erro-txt" }, "Marque pelo menos uma aba.") : null,
      ls.length && (exp.lancamentos || exp.resumo) ? el("p", { class: "dica" }, `Abas: ${[exp.lancamentos ? "PROGRAMAÇÃO H.E" : "", exp.resumo ? "Resumo por motorista" : ""].filter(Boolean).join(" e ")}. ` +
        "As H.E. vão como duração (somam no Excel) e também em decimal, para multiplicar pelo valor da hora.") : null].filter(Boolean));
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
    el("p", { class: "dica" }, "A planilha PROGRAMAÇÃO H.E, no mesmo formato da sua, com as horas extras contadas — e o resumo por motorista, para a folha de pagamento."),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Período"),
      el("div", { class: "h-radios" }, radio("mes", "Um mês"), radio("datas", "De um dia a outro")),
      blocoMes, blocoDatas),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "Motorista"),
      el("select", { "aria-label": "Motorista", onchange: mexe(t => { exp.motorista = t.value; }) },
        el("option", { value: "" }, "Todos os motoristas"), nomes.map(n => el("option", { value: n, selected: n === exp.motorista }, n)))),
    el("fieldset", { class: "grupo-form" }, el("legend", {}, "O que vai na planilha"),
      marca("lancamentos", "PROGRAMAÇÃO H.E", "Como a sua planilha: Motorista, Programação, Jornada (início e fim), DATA, DIA e Operação — e, depois, intervalo, horas trabalhadas, H.E., % e o total."),
      marca("resumo", "Resumo por motorista", "Uma linha por motorista: dias, horas trabalhadas, H.E. a 50% e a 100% e o total.")),
    previa,
    el("div", { class: "botoes" }, botao));
  atualizar();
  return el("div", { class: "horas" }, corpo);
}

async function exportar(lista) {
  if (!lista.length) return avisar("Nada programado nesse período.");
  const abas = [exp.lancamentos ? H.abaProgramacao(lista) : null, exp.resumo ? H.abaResumo(lista) : null].filter(Boolean);
  if (!abas.length) return avisar("Marque pelo menos uma aba.");
  const p = periodo();
  const quando = p.mes || `${p.de || "inicio"}-a-${p.ate || "hoje"}`;
  const quem = exp.motorista ? "-" + exp.motorista.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
  baixar(`programacao-he-${quando}${quem}.xlsx`, await gerarXlsx({ abas }), XLSX);
  avisar("Planilha PROGRAMAÇÃO H.E baixada.");
}
