// O começo de tudo: carrega os dados, escolhe a tela pelo endereço (#/agenda,
// #/semana, #/lista, #/mobilizacoes, #/kmvazio, #/dados, #/planos, #/mensal,
// #/frotas, #/horas) e cuida do tema e do menu.

import { el, hoje } from "./util.js";
import * as D from "./dados.js";
import { ui, aoRedesenhar, redesenhar } from "./estado.js";
import * as T from "./telas.js";
import * as M from "./mobilizacoes.js";
import { mobilizacoes } from "./tela-mobilizacoes.js";
import { kmvazio } from "./tela-kmvazio.js";
import { planos } from "./tela-planos.js";
import { mensal } from "./tela-mensal.js";
import { frotas } from "./tela-frotas.js";
import { horasExtras } from "./tela-horas.js";
import { abrirFormulario, fechar, marcarTroca, desdeATroca } from "./caixas.js";
import { receber } from "./transferir.js";
import { avisar } from "./ui.js";

/** A versão do site: a mesma `VERSAO` de sw.js (aparece no pé do menu). */
const VERSAO = "v29";

const TELAS = { agenda: T.agenda, semana: T.semana, lista: T.lista, mobilizacoes, kmvazio, dados: T.dados, planos, mensal, frotas, horas: horasExtras };
const CHAVE_TEMA = "programacao-operacao:tema";

/** O "+ Nova" do topo cria o que é da tela: na Mobilizações, uma
 *  mobilização; no Plano de mobilização, um plano; na Programação mensal, um
 *  bem; no resto, uma programação. */
const NOVA_PROGRAMACAO = {
  rotulo: "Nova",
  acao: () => abrirFormulario(null, { data: ui.vista === "agenda" ? ui.dia : hoje() }),
};
let nova = NOVA_PROGRAMACAO;

const rota = () => {
  const v = location.hash.replace(/^#\/?/, "");
  return TELAS[v] ? v : "agenda";
};

function desenhar() {
  ui.vista = rota();
  const tela = TELAS[ui.vista];
  document.title = `${tela.titulo} · Programação da Operação`;
  document.getElementById("titulo").textContent = tela.titulo;
  document.querySelectorAll("[data-tela]").forEach(a => {
    const ativo = a.dataset.tela === ui.vista;
    a.classList.toggle("ativo", ativo);
    if (ativo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  // no celular, a barra de baixo rola: a tela atual fica à vista
  const naBarra = document.querySelector("#barra a.ativo"), barraBaixo = document.getElementById("barra");
  if (naBarra && barraBaixo.scrollWidth > barraBaixo.clientWidth) {
    barraBaixo.scrollLeft = Math.max(0, naBarra.offsetLeft - (barraBaixo.clientWidth - naBarra.offsetWidth) / 2);
  }
  nova = tela.nova || NOVA_PROGRAMACAO;
  document.getElementById("nova").replaceChildren(el("span", { "aria-hidden": "true" }, "+"), " " + nova.rotulo);
  const barra = tela.barra();
  document.getElementById("tela").replaceChildren(
    barra || "",
    el("div", { id: "conteudo" }, tela.corpo()));
  contadores();
}

function desenharCorpo() {
  document.getElementById("conteudo").replaceChildren(TELAS[ui.vista].corpo());
}

/** Os números de atrasadas no menu e na barra de baixo: as programações ao
 *  lado de Agenda, as frotas que não chegaram ao lado de Mobilizações. */
function contadores() {
  const ref = hoje();
  const conta = (seletor, n) => document.querySelectorAll(seletor).forEach(c => {
    c.textContent = n ? String(n) : "";
    c.title = n ? `${n} atrasada(s)` : "";
  });
  conta(".conta-atrasadas", D.todos().filter(it => D.situacao(it, ref) === "atrasada").length);
  conta(".conta-mob", M.todas().flatMap(m => m.frotas).filter(f => M.atrasada(f, ref)).length);
}

// ── tema ─────────────────────────────────────────────────────────────────────

function lerTema() { try { return localStorage.getItem(CHAVE_TEMA); } catch { return null; } }
function trocarTema() {
  const novo = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
  document.documentElement.dataset.tema = novo;
  try { localStorage.setItem(CHAVE_TEMA, novo); } catch { /* sem guardar, só nesta visita */ }
}

// ── começar ──────────────────────────────────────────────────────────────────

document.documentElement.dataset.tema = lerTema() || "claro";
D.carregar();
D.quandoMudar(ok => {
  if (!ok) avisar("O navegador não deixou guardar. Janela anônima ou memória cheia? Baixe um backup em Dados.", { tempo: 10000 });
});
aoRedesenhar(desenhar, desenharCorpo);

document.getElementById("nova").addEventListener("click", () => nova.acao());
document.getElementById("tema").addEventListener("click", trocarTema);
window.addEventListener("hashchange", () => { fechar(); receber(); desenhar(); });

// fechar a caixa ao tocar fora dela — menos o formulário já mexido: o toque
// fora que fecha o calendário ou a lista de sugestões não pode jogar fora o
// que foi preenchido (para fechar, o X ou o Cancelar). E o toque tem de
// começar fora: arrastar de dentro de um campo até fora não fecha.
const caixa = document.getElementById("caixa");

// clique duplo: o 1º clique abre, troca ou fecha a caixa; o 2º, que chega
// logo depois, cairia no que apareceu no lugar (o "+ Programar" da ficha do
// bem, um formulário vazio...) e é ignorado — o 2º de um clique duplo até
// meio segundo depois, e qualquer clique até 0,25 s (rápido demais para ser
// de propósito). O do teclado (detail 0) passa sempre.
caixa.addEventListener("close", marcarTroca);
document.addEventListener("click", e => {
  const t = desdeATroca();
  if (e.detail > 0 && (t < 250 || (e.detail > 1 && t < 500))) { e.stopPropagation(); e.preventDefault(); }
}, true);

let comecouFora = false;
caixa.addEventListener("pointerdown", e => { comecouFora = e.target === caixa; });
const mexeu = () => { caixa.dataset.mexeu = "1"; };
caixa.addEventListener("input", mexeu);
caixa.addEventListener("change", mexeu);
caixa.addEventListener("click", e => {
  if (e.target.closest?.("form .seg")) return mexeu();
  if (e.target === caixa && comecouFora && !caixa.dataset.mexeu) fechar();
});

// "N" abre uma nova, fora de campo de texto
document.addEventListener("keydown", e => {
  if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey || caixa.open) return;
  if (e.target.closest("input, textarea, select, [contenteditable]")) return;
  e.preventDefault();
  nova.acao();
});

// outra aba mudou os dados: carrega de novo
window.addEventListener("storage", e => {
  if (e.key && e.key.startsWith("programacao-operacao:v")) { D.carregar(); if (!caixa.open) redesenhar(); }
});

// virou o dia com a tela aberta: "para hoje" e "atrasada" mudam
let diaVisto = hoje();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || hoje() === diaVisto) return;
  diaVisto = hoje();
  if (!caixa.open) redesenhar();
});

document.getElementById("versao").textContent = `Versão ${VERSAO}`;
receber();   // abriu por um link de transferência?
desenhar();

// funciona sem internet depois da primeira visita
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
