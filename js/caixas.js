// As caixas que abrem por cima da tela: a programação (nova e editar), a
// ficha do item, concluir e cancelar. Uma <dialog> só, reaproveitada.

import { el, hoje, ehData, difDias, brCurto, brData, porExtenso, inicioDaSemana, plural, SEMANA, diaDaSemana } from "./util.js";
import * as D from "./dados.js";
import { ui, redesenhar } from "./estado.js";
import { icone, avisar, seloSituacao, segmentos } from "./ui.js";

const caixa = () => document.getElementById("caixa");

/** Quando a caixa abriu, trocou de conteúdo ou fechou pela última vez. Um
 *  clique logo depois é o 2º de um clique duplo: cairia no botão que acabou
 *  de aparecer no mesmo lugar (o "+ Programar" da ficha e o "Programar" do
 *  formulário ficam um em cima do outro) — app.js o ignora. */
let trocouEm = -Infinity;
export const marcarTroca = () => { trocouEm = performance.now(); };
export const desdeATroca = () => performance.now() - trocouEm;

export function abrir(titulo, corpo, rodape) {
  const d = caixa();
  marcarTroca();
  // conteúdo novo: ainda não foi mexido (ver o "tocar fora" em app.js)
  delete d.dataset.mexeu;
  d.replaceChildren(el("div", { class: "cx" },
    el("header", { class: "cx-cab" }, el("h2", { id: "caixa-titulo", tabindex: "-1" }, titulo),
      el("button", { type: "button", class: "cx-fechar so-icone", "aria-label": "Fechar", onclick: fechar }, icone("fechar"))),
    el("div", { class: "cx-corpo" }, corpo),
    rodape ? el("footer", { class: "cx-pe" }, rodape) : null));
  if (!d.open) d.showModal();
  d.querySelector(".cx-corpo").scrollTop = 0;
  // sem campo para começar, o foco fica no título — não no X, que um Enter
  // ou espaço apertaria, fechando a caixa
  (d.querySelector("[autofocus]") || d.querySelector("#caixa-titulo")).focus();
}
// marca na hora: o evento "close" chega depois, e o 2º clique de um clique
// duplo pode chegar antes dele
export const fechar = () => { marcarTroca(); caixa().close(); };

/** Fecha, redesenha e dá o recado. */
export function pronto(recado) {
  fechar();
  redesenhar();
  if (recado) avisar(recado);
}

// ── campos ───────────────────────────────────────────────────────────────────

export function campo(rotulo, controle, { nome = "", dica = "", classe = "" } = {}) {
  return el("div", { class: "campo " + classe, dataset: { campo: nome } },
    el("label", { class: "rot", for: controle.id || null }, rotulo),
    controle,
    dica ? el("small", { class: "dica" }, dica) : null,
    el("small", { class: "erro", role: "alert" }));
}

export function entrada(nome, valor, attrs = {}) {
  return el("input", { id: "f-" + nome, name: nome, value: valor || "", autocomplete: "off", ...attrs });
}

export function lista(id, valores) {
  return el("datalist", { id }, valores.map(v => el("option", { value: v })));
}

/** Põe cada erro debaixo do seu campo e leva o foco ao primeiro. */
export function mostrarErros(form, erros) {
  form.querySelectorAll(".campo").forEach(c => {
    const msg = erros[c.dataset.campo] || "";
    c.classList.toggle("com-erro", !!msg);
    c.querySelector(".erro").textContent = msg;
  });
  const primeiro = form.querySelector(".com-erro");
  if (primeiro) {
    primeiro.scrollIntoView({ block: "nearest" });
    (primeiro.querySelector("input, textarea, select, button") || primeiro).focus();
  }
  return !primeiro;
}

/** O porquê, para tocar: os motivos prontos e o detalhe escrito. "Outro
 *  motivo" exige o detalhe. */
function blocoMotivo(motivos, nome, rotulo) {
  let escolhido = "";
  const detalhe = el("input", { id: "f-" + nome + "-det", placeholder: "Detalhe (opcional)", autocomplete: "off" });
  const bloco = campo(rotulo, el("div", {},
    segmentos(motivos.map(m => [m, m]), "", v => {
      escolhido = v;
      detalhe.placeholder = v === "Outro motivo" ? "Escreva o motivo" : "Detalhe (opcional)";
    }, { rotulo, classe: "chips" }),
    detalhe), { nome });
  return {
    bloco,
    erro: () => !escolhido ? "Escolha o motivo." : escolhido === "Outro motivo" && !detalhe.value.trim() ? "Escreva o motivo." : "",
    motivo: () => escolhido,
    detalhe: () => detalhe.value.trim(),
    texto: () => [escolhido === "Outro motivo" ? "" : escolhido, detalhe.value.trim()].filter(Boolean).join(": "),
  };
}

// ── nova programação e editar ────────────────────────────────────────────────

/** `it` para editar; sem ele é nova, com `padrao` preenchendo os campos
 *  (o dia tocado, ou a cópia de outro item). `depois` roda depois de salvar
 *  (a ficha do bem volta a abrir, com a programação nova); `voltar` é o que
 *  o Cancelar faz em vez de fechar; `bem` (o número), quando vem da ficha do
 *  bem: a frota fica fixa, a dele. */
export function abrirFormulario(it = null, padrao = {}, opcoes = {}) {
  const { depois = null, voltar = null, bem = "" } = opcoes;
  // a nova que fechou sem programar (tocou fora, Esc, recarregou a página)
  // volta com o que já estava preenchido: não se preenche duas vezes
  const contexto = padrao.frota || "";
  const rascunho = it || padrao.atividade ? null : lerRascunho(contexto);
  const base = it || { categoria: "viagem", prioridade: "media", data: ui.dia || hoje(), ...padrao, ...rascunho,
    ...(bem ? { frota: padrao.frota } : {}) };
  let categoria = base.categoria, prioridade = base.prioridade, tipoMob = base.tipoMob || "";

  // a frota já vem preenchida (do bem, na Programação mensal): o cursor não
  // vai para ela, para o teclado do celular não cobrir as categorias
  // vindo da ficha do bem, a frota é a dele e não se escreve (digitar "623"
  // depois do "F-623" já escrito fazia "F-623623", e a programação ia para
  // uma frota que não é o bem)
  const frota = entrada("frota", base.frota, bem
    ? { readonly: true, tabindex: "-1", title: `A frota do bem ${bem}` }
    : { list: "sug-frota", placeholder: "Ex.: 617 ou F-617", autofocus: !base.frota || !!it });
  const atividade = entrada("atividade", base.atividade, { list: "sug-atividade" });
  const projeto = entrada("projeto", base.projeto, { list: "sug-projeto", placeholder: "Ex.: MK-334 ou o nome da obra", maxlength: 120 });
  const operacao = entrada("operacao", base.operacao, { list: "sug-operacao", placeholder: "Ex.: Eólica", maxlength: 80 });
  const onde = entrada("onde", base.onde, { list: "sug-onde", placeholder: "Origem, destino, cliente, fornecedor…" });
  const data = entrada("data", base.data, { type: "date", required: true });
  const dataFim = entrada("dataFim", base.dataFim, { type: "date", min: base.data });
  const responsavel = entrada("responsavel", base.responsavel, { list: "sug-responsavel", placeholder: "Motorista ou quem faz" });
  const obs = el("textarea", { id: "f-obs", name: "obs", rows: 3, placeholder: "Carga, contato, documentos…", value: base.obs || "" });

  // o horário saiu do formulário: o de uma programação antiga continua
  // guardado quando ela é editada
  const valores = () => ({ frota: frota.value, categoria, tipoMob, projeto: projeto.value, operacao: operacao.value,
    atividade: atividade.value.trim() || D.tituloPadrao({ categoria, tipoMob, onde: onde.value }),
    onde: onde.value, data: data.value, dataFim: dataFim.value,
    horaInicio: it?.horaInicio || "", horaFim: it?.horaFim || "", responsavel: responsavel.value, prioridade, obs: obs.value });

  // "O que fazer" em branco: o nome sai da categoria (ou do tipo de
  // mobilização) e do onde — o campo mostra qual vai ser
  const verTitulo = () => { atividade.placeholder = `Em branco, fica: ${D.tituloPadrao({ categoria, tipoMob, onde: onde.value })}`; };
  onde.addEventListener("input", verTitulo);

  // a cada mudança, o que está preenchido fica guardado (só na nova)
  const rascunhar = () => {
    if (it || padrao.atividade) return;
    guardarRascunho(contexto, { frota: frota.value, categoria, tipoMob, projeto: projeto.value,
      operacao: operacao.value, atividade: atividade.value, onde: onde.value, data: data.value, dataFim: dataFim.value,
      responsavel: responsavel.value, prioridade, obs: obs.value });
  };

  // remarcar (só ao editar): aparece quando o dia muda
  const remarcar = it ? blocoMotivo(D.MOTIVOS_REMARCAR, "motivo", "Por que mudou o dia?") : null;
  if (remarcar) remarcar.bloco.classList.add("destaque");
  const verRemarcar = () => {
    if (!remarcar) return;
    const muda = D.remarca(it, D.conferir(valores()).limpo);
    remarcar.bloco.hidden = !muda;
  };

  // repetir (só na nova)
  const repetir = el("select", { id: "f-repetir" },
    [["", "Não repete"], ["dia", "Todo dia"], ["util", "Dias úteis (seg a sex)"], ["semana", "Toda semana, no mesmo dia"]]
      .map(([v, n]) => el("option", { value: v }, n)));
  const repetirAte = entrada("repetirAte", "", { type: "date" });
  const contaRepeticao = el("small", { class: "dica" });
  const blocoAte = campo("Até", repetirAte, { nome: "repetirAte" });
  const verRepetir = () => {
    blocoAte.hidden = !repetir.value;
    repetirAte.min = data.value;
    const n = repetir.value && ehData(repetirAte.value) ? D.repeticoes(data.value, repetir.value, repetirAte.value).length : 0;
    contaRepeticao.textContent = n > 1 ? `Vai criar ${n} programações${n === 120 ? " (o máximo)" : ""}.` : "";
  };

  data.addEventListener("change", () => { dataFim.min = data.value; verRemarcar(); verRepetir(); });
  dataFim.addEventListener("change", verRemarcar);
  repetir.addEventListener("change", verRepetir);
  repetirAte.addEventListener("change", verRepetir);

  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    lista("sug-frota", D.sugestoes("frota")),
    lista("sug-atividade", D.sugestoes("atividade")),
    lista("sug-projeto", D.sugestoesProjeto()),
    lista("sug-operacao", D.sugestoesOperacao()),
    lista("sug-onde", D.sugestoes("onde")),
    lista("sug-responsavel", D.sugestoes("responsavel")),
    el("div", { class: "linha-frota" },
      campo("Frota", frota, { nome: "frota", dica: bem ? `A do bem ${bem}.` : "" }),
      campo("Prioridade", segmentos(D.PRIORIDADES.map(p => [p.id, p.nome]), prioridade, v => { prioridade = v; rascunhar(); }, { rotulo: "Prioridade" }), { nome: "prioridade" })),
    campo("Categoria", segmentos(D.CATEGORIAS.map(c => [c.id, c.nome]), categoria, v => { categoria = v; verTitulo(); rascunhar(); }, { rotulo: "Categoria", classe: "chips" }), { nome: "categoria" }),
    campo("Tipo de mobilização", chipsOpcionais(D.TIPOS_MOB, tipoMob, v => { tipoMob = v; verTitulo(); rascunhar(); }, "Tipo de mobilização"),
      { nome: "tipoMob", dica: "Só se for. Toque de novo para tirar." }),
    el("div", { class: "linha-2" },
      campo("Projeto", projeto, { nome: "projeto" }),
      campo("Operação", operacao, { nome: "operacao" })),
    campo("O que fazer", atividade, { nome: "atividade" }),
    campo("Onde", onde, { nome: "onde" }),
    el("div", { class: "linha-2" },
      campo("Dia *", data, { nome: "data" }),
      campo("Até o dia", dataFim, { nome: "dataFim", dica: "Só se durar mais de um dia." })),
    remarcar ? remarcar.bloco : null,
    campo("Responsável", responsavel, { nome: "responsavel" }),
    campo("Observações", obs, { nome: "obs" }),
    it ? null : el("div", { class: "linha-2" },
      campo("Repetir", el("div", {}, repetir, contaRepeticao), { nome: "repetir" }),
      blocoAte),
    el("button", { type: "submit", hidden: true }));
  form.addEventListener("input", rascunhar);
  form.addEventListener("change", rascunhar);
  if (rascunho) {
    form.prepend(el("p", { class: "nota-rascunho", role: "status" }, "Voltou o que você tinha preenchido. ",
      el("button", { type: "button", class: "link-acao", onclick: () => { guardarRascunho(contexto, null); abrirFormulario(null, padrao, opcoes); } },
        "Começar do zero")));
  }

  verTitulo();
  verRemarcar();
  verRepetir();

  function salvar() {
    const { limpo, erros } = D.conferir(valores());
    // um horário antigo que não fecha não pode travar: ele nem aparece aqui
    if (erros.horaInicio || erros.horaFim) { limpo.horaInicio = limpo.horaFim = ""; delete erros.horaInicio; delete erros.horaFim; }
    if (!it && repetir.value && !ehData(repetirAte.value)) erros.repetirAte = "Até quando?";
    else if (!it && repetir.value && repetirAte.value < limpo.data) erros.repetirAte = "Tem de ser depois do dia.";
    if (remarcar && D.remarca(it, limpo) && remarcar.erro()) erros.motivo = remarcar.erro();
    // o erro aparece no campo e também embaixo da tela, para não passar batido
    if (!mostrarErros(form, erros)) { avisar(`Ainda não ${it ? "salvou" : "programou"}: ${Object.values(erros)[0]}`, { tempo: 6000 }); return; }

    if (it) {
      D.editar(it.id, limpo, remarcar && D.remarca(it, limpo) ? remarcar.texto() : "");
    } else {
      const dias = D.repeticoes(limpo.data, repetir.value, repetirAte.value);
      D.criar(limpo, dias);
      guardarRascunho(contexto, null);
    }
    // a tela vai para o dia do item, para ele aparecer
    ui.dia = limpo.data;
    ui.mes = limpo.data.slice(0, 7);
    ui.semana = inicioDaSemana(limpo.data);
    const n = it ? 0 : D.repeticoes(limpo.data, repetir.value, repetirAte.value).length;
    const qual = `${limpo.frota || "sem frota"}, ${brCurto(limpo.data)}`;
    pronto(it ? "Alterações salvas." : n > 1 ? `${n} programações criadas (${qual} em diante).` : `Programação criada: ${qual}.`);
    if (depois) depois(limpo);
  }

  // só o Cancelar joga fora de propósito; o Voltar (para a ficha do bem) e o X
  // guardam o rascunho — ele volta ao abrir de novo, com "Começar do zero"
  const desistir = () => { if (!it && !padrao.atividade && !voltar) guardarRascunho(contexto, null); };
  abrir(it ? "Editar programação" : padrao.atividade ? "Nova programação (cópia)" : "Nova programação", form, [
    el("button", { type: "button", onclick: () => { desistir(); (it ? () => abrirFicha(it.id) : voltar || fechar)(); } },
      it || voltar ? "Voltar" : "Cancelar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, it ? "Salvar" : "Programar"),
  ]);
  // voltou preenchida: conta como mexida (tocar fora não fecha)
  if (rascunho) caixa().dataset.mexeu = "1";
}

// os rascunhos ficam nesta aba (sessionStorage), um por frota de onde a
// nova foi aberta ("" = a Nova do topo), por 3 horas; somem ao fechar o navegador
const RASCUNHO = "programacao-operacao:rascunho-programacao";
const VALE = 3 * 3600e3;
function rascunhos() {
  try { return JSON.parse(sessionStorage.getItem(RASCUNHO)) || {}; } catch { return {}; }
}
function lerRascunho(contexto) {
  const r = rascunhos()[contexto];
  return r && Date.now() - r.em < VALE ? r.valores : null;
}
function guardarRascunho(contexto, valores) {
  const todos = rascunhos();
  for (const [k, r] of Object.entries(todos)) if (!(Date.now() - r?.em < VALE)) delete todos[k];
  if (valores) todos[contexto] = { em: Date.now(), valores }; else delete todos[contexto];
  try { sessionStorage.setItem(RASCUNHO, JSON.stringify(todos)); } catch { /* sem guardar */ }
}

/** Botões para escolher um ou nenhum: tocar no escolhido tira a escolha. */
function chipsOpcionais(opcoes, atual, aoMudar, rotulo) {
  let valor = atual || "";
  const grupo = el("div", { class: "segmentos chips", role: "group", "aria-label": rotulo });
  const pintar = () => grupo.querySelectorAll(".seg").forEach(b => {
    b.classList.toggle("on", b.dataset.v === valor);
    b.setAttribute("aria-pressed", b.dataset.v === valor ? "true" : "false");
  });
  for (const o of opcoes) {
    grupo.append(el("button", { type: "button", class: "seg", dataset: { v: o }, onclick: () => {
      valor = valor === o ? "" : o;
      pintar();
      aoMudar(valor);
    } }, o));
  }
  pintar();
  return grupo;
}

// ── a ficha ──────────────────────────────────────────────────────────────────

export const quandoHist = iso => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export function abrirFicha(id) {
  const it = D.porId(id);
  if (!it) return;
  const s = D.situacao(it);
  const aberta = D.ABERTAS.includes(s);
  const linha = (rot, valor) => valor ? [el("dt", {}, rot), el("dd", {}, valor)] : null;

  const corpo = el("div", { class: "ficha" },
    el("div", { class: "ficha-selos" }, seloSituacao(it), el("span", { class: "tag" }, D.nomeCategoria(it.categoria)),
      it.prioridade === "alta" ? el("span", { class: "tag alta" }, "Prioridade alta") : null),
    el("h3", { class: "ficha-tit" }, it.frota ? el("b", {}, it.frota + " · ") : null, it.atividade),
    el("dl", { class: "ficha-dados" },
      linha("Quando", porExtenso(it.data) + (it.dataFim ? " até " + porExtenso(it.dataFim) : "")),
      linha("Horário", D.horario(it)),
      linha("Tipo de mobilização", it.tipoMob),
      linha("Projeto", it.projeto),
      linha("Operação", it.operacao),
      linha("Onde", it.onde),
      linha("Responsável", it.responsavel),
      linha("Prioridade", D.nomePrioridade(it.prioridade)),
      linha("Remarcada", it.remarcacoes ? `${it.remarcacoes}×` + (it.dataOriginal ? ` (era ${brData(it.dataOriginal)})` : "") : ""),
      linha("Concluída em", it.concluidaEm ? brData(it.concluidaEm) : ""),
      linha("Motivo do atraso", [it.motivoAtraso, it.detalheAtraso].filter(Boolean).join(" — ")),
      linha("Cancelada", it.motivoCancelamento),
      linha("Observações", it.obs ? el("span", { class: "quebra" }, it.obs) : "")),
    D.variosDias(it) && s !== "cancelada" ? diasDaFicha(it) : null,
    it.historico?.length ? el("section", { class: "historico" }, el("h4", {}, "Histórico"),
      el("ol", {}, [...it.historico].reverse().map(h => el("li", {}, el("time", {}, quandoHist(h.quando)), el("span", {}, h.texto)))))
      : null);

  const excluirB = el("button", { type: "button", class: "perigo-link", onclick: () => excluirItem(it.id) }, "Excluir");
  const editarB = el("button", { type: "button", onclick: () => abrirFormulario(it) }, "Editar");
  const duplicarB = el("button", { type: "button", onclick: () => duplicar(it) }, "Duplicar");
  const acoes = aberta
    ? [excluirB, el("span", { class: "vao" }),
        el("button", { type: "button", onclick: () => abrirCancelar(it.id) }, "Cancelar programação"),
        duplicarB, editarB,
        it.status !== "andamento" ? el("button", { type: "button", onclick: () => { D.iniciar(it.id); pronto("Marcada como em andamento."); } }, "Iniciar") : null,
        el("button", { type: "button", class: "primario", onclick: () => abrirConcluir(it.id) }, "Concluir")]
    : s === "cancelada"
      ? [excluirB, el("span", { class: "vao" }), duplicarB,
          el("button", { type: "button", class: "primario", onclick: () => { D.restaurar(it.id); pronto("Cancelamento desfeito."); } }, "Desfazer cancelamento")]
      : [excluirB, el("span", { class: "vao" }), duplicarB, editarB,
          el("button", { type: "button", onclick: () => { D.reabrir(it.id); pronto("Reaberta."); } }, "Reabrir")];

  abrir("Programação", corpo, acoes);
}

/** Na ficha de um item de vários dias: cada dia, a situação dele e o botão
 *  que conclui ou reabre só aquele dia. */
function diasDaFicha(it) {
  const ref = hoje();
  return el("section", { class: "dias-item" }, el("h4", {}, "Dias"),
    el("ul", {}, D.diasDo(it).map(d => {
      const sd = D.situacaoDia(it, d, ref);
      const feito = it.dias?.[d];
      return el("li", {},
        el("span", { class: "dia-rot" }, porExtenso(d)),
        el("span", { class: "selo s-" + sd, title: feito?.motivo ? [feito.motivo, feito.detalhe].filter(Boolean).join(" — ") : null },
          D.SITUACOES[sd] + (feito && feito.em !== d ? ` em ${brCurto(feito.em)}` : "")),
        feito
          ? el("button", { type: "button", class: "mini", onclick: () => { D.reabrirDia(it.id, d); redesenhar(); abrirFicha(it.id); } }, "Reabrir")
          : it.status === "concluida" ? null
          : el("button", { type: "button", class: "mini forte", onclick: () => abrirConcluir(it.id, d) }, "Concluir"));
    })));
}

function duplicar(it) {
  const { frota, categoria, tipoMob, projeto, operacao, atividade, onde, responsavel, prioridade, obs } = it;
  abrirFormulario(null, { frota, categoria, tipoMob, projeto, operacao, atividade, onde, responsavel, prioridade, obs, data: it.data });
}

export function excluirItem(id) {
  const guardado = D.excluir(id);
  if (!guardado) return;
  fechar();
  redesenhar();
  avisar("Programação excluída.", { acao: () => { D.devolver(guardado); redesenhar(); }, tempo: 8000 });
}

// ── concluir ─────────────────────────────────────────────────────────────────

/** Concluir: num item de vários dias, um dia de cada vez (`dia` é o que vem
 *  escolhido); nos outros, o item inteiro. */
export function abrirConcluir(id, dia = null) {
  const it = D.porId(id);
  if (!it) return;
  if (D.variosDias(it) && D.diasPendentes(it).length) concluirDia(it, dia);
  else concluirTudo(it);
}

const rotuloDia = d => `${SEMANA[diaDaSemana(d)]} ${brCurto(d)}`;

function concluirDia(it, pedido) {
  const h = hoje();
  const todos = D.diasDo(it);
  const pendentes = D.diasPendentes(it);
  // o dia pedido; senão o primeiro que passou sem fazer; senão o primeiro que falta
  let dia = pendentes.includes(pedido) ? pedido : pendentes.find(d => d <= h) || pendentes[0];
  const quando = entrada("quando", h, { type: "date", max: h });
  const motivo = blocoMotivo(D.MOTIVOS_ATRASO, "motivo", "Por que atrasou?");
  const aviso = el("p", { class: "aviso-atraso" });
  const ver = () => {
    const atraso = ehData(quando.value) ? difDias(dia, quando.value) : 0;
    aviso.hidden = motivo.bloco.hidden = atraso <= 0;
    aviso.textContent = `O dia era ${brCurto(dia)}: concluído ${plural(atraso, "dia", "dias")} depois.`;
    return atraso;
  };
  quando.addEventListener("change", ver);
  const escolha = segmentos(pendentes.map(d => [d, rotuloDia(d)]), dia, v => { dia = v; ver(); }, { rotulo: "Qual dia", classe: "chips" });

  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    el("p", { class: "ficha-tit" }, it.frota ? el("b", {}, it.frota + " · ") : null, it.atividade),
    el("p", { class: "dica" }, `${todos.length - pendentes.length} de ${todos.length} dias feitos (${brCurto(it.data)} a ${brCurto(D.prazo(it))}).`),
    campo("Qual dia?", escolha, { nome: "dia" }),
    campo("Concluído em", quando, { nome: "quando" }),
    aviso, motivo.bloco,
    el("button", { type: "submit", hidden: true }));
  ver();

  function salvar() {
    const erros = {};
    if (!ehData(quando.value)) erros.quando = "Escolha o dia.";
    else if (quando.value > h) erros.quando = "Não dá para concluir no futuro.";
    else if (ver() > 0 && motivo.erro()) erros.motivo = motivo.erro();
    if (!mostrarErros(form, erros)) return;
    const atrasou = ver() > 0;
    D.concluirDia(it.id, dia, quando.value, atrasou ? motivo.motivo() : "", atrasou ? motivo.detalhe() : "");
    pronto(it.status === "concluida" ? "Último dia feito: programação concluída." : `Dia ${brCurto(dia)} concluído.`);
  }

  abrir("Concluir o dia", form, [
    el("button", { type: "button", onclick: () => abrirFicha(it.id) }, "Voltar"),
    el("button", { type: "button", onclick: () => concluirTudo(it) }, "Concluir todos os dias"),
    el("button", { type: "button", class: "primario", onclick: salvar }, "Concluir o dia"),
  ]);
}

function concluirTudo(it) {
  const h = hoje();
  const quando = entrada("quando", h, { type: "date", max: h });
  const motivo = blocoMotivo(D.MOTIVOS_ATRASO, "motivo", "Por que atrasou?");
  const aviso = el("p", { class: "aviso-atraso" });
  const ver = () => {
    const atraso = ehData(quando.value) ? difDias(D.prazo(it), quando.value) : 0;
    aviso.hidden = motivo.bloco.hidden = atraso <= 0;
    aviso.textContent = `O prazo era ${brCurto(D.prazo(it))}: concluída ${plural(atraso, "dia", "dias")} depois.`;
    return atraso;
  };
  quando.addEventListener("change", ver);

  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    el("p", { class: "ficha-tit" }, it.frota ? el("b", {}, it.frota + " · ") : null, it.atividade),
    campo("Concluída em", quando, { nome: "quando" }),
    aviso, motivo.bloco,
    el("button", { type: "submit", hidden: true }));
  ver();

  function salvar() {
    const erros = {};
    if (!ehData(quando.value)) erros.quando = "Escolha o dia.";
    else if (quando.value > h) erros.quando = "Não dá para concluir no futuro.";
    else if (ver() > 0 && motivo.erro()) erros.motivo = motivo.erro();
    if (!mostrarErros(form, erros)) return;
    const atrasou = ver() > 0;
    D.concluir(it.id, quando.value, atrasou ? motivo.motivo() : "", atrasou ? motivo.detalhe() : "");
    pronto(atrasou ? "Concluída com atraso." : "Concluída.");
  }

  const todos = D.variosDias(it);
  abrir(todos ? "Concluir todos os dias" : "Concluir", form, [
    el("button", { type: "button", onclick: () => abrirFicha(it.id) }, "Voltar"),
    el("button", { type: "button", class: "primario", onclick: salvar }, todos ? "Concluir todos" : "Concluir"),
  ]);
}

// ── cancelar ─────────────────────────────────────────────────────────────────

export function abrirCancelar(id) {
  const it = D.porId(id);
  if (!it) return;
  const motivo = el("textarea", { id: "f-motivo", rows: 3, placeholder: "Ex.: cliente desmarcou a carga", autofocus: true });
  const form = el("form", { class: "form", novalidate: true, onsubmit: e => { e.preventDefault(); salvar(); } },
    el("p", { class: "ficha-tit" }, it.frota ? el("b", {}, it.frota + " · ") : null, it.atividade),
    campo("Por que cancelar? *", motivo, { nome: "motivo", dica: "Cancelada não conta como feita nem como atrasada. Dá para desfazer depois." }));

  function salvar() {
    if (!mostrarErros(form, motivo.value.trim() ? {} : { motivo: "Diga o motivo." })) return;
    D.cancelar(it.id, motivo.value);
    pronto("Programação cancelada.");
  }

  abrir("Cancelar programação", form, [
    el("button", { type: "button", onclick: () => abrirFicha(it.id) }, "Voltar"),
    el("button", { type: "button", class: "primario perigo", onclick: salvar }, "Cancelar programação"),
  ]);
}

/** Iniciar direto da lista, sem abrir a ficha. */
export function iniciarItem(id) {
  D.iniciar(id);
  redesenhar();
  avisar("Marcada como em andamento.");
}

/** Pergunta antes de algo sem volta. */
export function confirmar(titulo, texto, rotulo, acao, { perigo = false } = {}) {
  abrir(titulo, el("p", {}, texto), [
    el("button", { type: "button", onclick: fechar, autofocus: true }, "Voltar"),
    el("button", { type: "button", class: "primario" + (perigo ? " perigo" : ""), onclick: () => { fechar(); acao(); } }, rotulo),
  ]);
}
