// O Controle de KM vazio: a planilha que vem do Excel vira uma tabela que se
// preenche aqui. As colunas são as da planilha, do jeito que vieram; cada
// linha guarda as células como texto ("03/11/2026", "278,5"). Os totais saem
// das colunas de número. Fica no navegador, junto com o resto, e vai no backup.

import { banco, gravar } from "./armazem.js";
import { hoje, brData, novoId, semAcento, texto } from "./util.js";
import { numeroDe, numeroBr } from "./excel.js";

const LIMITE_LINHAS = 20000;
const LIMITE_COLUNAS = 60;

export const COLUNAS_PADRAO = ["Data", "Frota", "Motorista", "Origem", "Destino", "KM vazio", "Observação"];

export const tabela = () => banco.kmvazio || null;
const agora = () => new Date().toISOString();
const celula = v => texto(v, 500);

/** Linha de total da planilha ("Total", "Soma", "Subtotal" numa célula):
 *  fica de fora, porque o site soma sozinho — senão o total entraria na soma. */
const ehLinhaDeTotal = l => l.some(c => /^(sub)?(total|totais|soma)\b/.test(semAcento(c).trim()));

/** De uma aba lida do arquivo: a primeira linha com pelo menos duas células
 *  preenchidas é o cabeçalho (um título solto em cima fica de fora); o que
 *  vem depois são as linhas. Linha toda vazia sai, e a de total também
 *  (`totais` diz quantas); coluna sem nome e sem nada sai; coluna sem nome
 *  com dados vira "Coluna N". Null se não há nada. */
export function daAba(brutas) {
  const preenchidas = l => l.filter(c => String(c ?? "").trim() !== "").length;
  let ini = brutas.findIndex(l => preenchidas(l) >= 2);
  if (ini < 0) ini = brutas.findIndex(l => preenchidas(l) >= 1);
  if (ini < 0) return null;
  const largura = Math.min(LIMITE_COLUNAS, Math.max(...brutas.slice(ini).map(l => l.length)));
  const cabecalho = Array.from({ length: largura }, (_, i) => texto(brutas[ini][i], 60));
  let linhas = brutas.slice(ini + 1)
    .map(l => Array.from({ length: largura }, (_, i) => celula(l[i])))
    .filter(l => l.some(c => c !== ""));
  const totais = linhas.filter(ehLinhaDeTotal).length;
  linhas = linhas.filter(l => !ehLinhaDeTotal(l));
  const manter = cabecalho.map((c, i) => c !== "" || linhas.some(l => l[i] !== ""));
  const colunas = cabecalho.map((c, i) => c || `Coluna ${i + 1}`).filter((_, i) => manter[i]);
  linhas = linhas.map(l => l.filter((_, i) => manter[i]));
  return { colunas, linhas: linhas.slice(0, LIMITE_LINHAS), cortadas: Math.max(0, linhas.length - LIMITE_LINHAS), totais };
}

export function criar({ arquivo = "", aba = "", colunas, linhas }) {
  banco.kmvazio = {
    id: novoId(), arquivo: texto(arquivo, 120), aba: texto(aba, 60), colunas: colunas.map(c => texto(c, 60)),
    linhas: linhas.map(c => ({ id: novoId(), c: colunas.map((_, i) => celula(c[i])) })),
    importadoEm: agora(), atualizadoEm: agora(),
  };
  gravar();
  return banco.kmvazio;
}

export function editar(linhaId, col, valor) {
  const t = tabela();
  const l = t?.linhas.find(x => x.id === linhaId);
  if (!l) return;
  l.c[col] = celula(valor);
  t.atualizadoEm = agora();
  gravar();
}

/** Uma linha no fim; a coluna de data já vem com o dia de hoje. */
export function novaLinha() {
  const t = tabela();
  const l = { id: novoId(), c: t.colunas.map(nome => /^(data|dia)\b/i.test(semAcento(nome).trim()) ? brData(hoje()) : "") };
  t.linhas.push(l);
  t.atualizadoEm = agora();
  gravar();
  return l;
}

export function excluirLinha(id) {
  const t = tabela();
  const pos = t.linhas.findIndex(l => l.id === id);
  if (pos < 0) return null;
  const [l] = t.linhas.splice(pos, 1);
  t.atualizadoEm = agora();
  gravar();
  return { l, pos };
}
export function devolverLinha({ l, pos }) {
  const t = tabela();
  t.linhas.splice(Math.min(pos, t.linhas.length), 0, l);
  gravar();
}

export function apagar() {
  banco.kmvazio = null;
  gravar();
}

// ── ler ──────────────────────────────────────────────────────────────────────

export function casaBusca(l, termo) {
  if (!termo) return true;
  const alvo = semAcento(l.c.join(" "));
  return semAcento(termo).split(/\s+/).filter(Boolean).every(p => alvo.includes(p));
}

/** O número de uma célula ("1.234,5", "278.5", "278 km"), ou null. */
export const numeroDaCelula = v => numeroDe(String(v ?? "").replace(/\s*km$/i, ""));

// colunas que têm número mas não se somam
const NAO_SOMA = new Set(["frota", "placa", "data", "dia", "hora", "no", "n", "numero", "cod", "codigo", "id",
  "telefone", "cpf", "cnpj", "cep", "ano", "mes", "semana", "os", "nf", "nota"]);

/** Para cada coluna, se ela se soma: a maior parte do que está preenchido é
 *  número, e o nome não é de frota, data, código… */
export function colunasDeNumero(t) {
  return t.colunas.map((nome, i) => {
    if (semAcento(nome).split(/[^a-z0-9]+/).some(p => NAO_SOMA.has(p))) return false;
    let cheias = 0, numeros = 0;
    for (const l of t.linhas) {
      const v = l.c[i];
      if (v === "" || v == null) continue;
      cheias++;
      if (numeroDaCelula(v) != null) numeros++;
    }
    return cheias > 0 && numeros / cheias >= 0.8;
  });
}

/** A coluna do KM: a de número com "km" no nome, de preferência "vazio". */
export function colunaKm(t, deNumero = colunasDeNumero(t)) {
  const candidatas = t.colunas.map((nome, i) => [semAcento(nome), i]).filter(([n, i]) => deNumero[i] && /\bkm\b|quilometr/.test(n));
  return (candidatas.find(([n]) => n.includes("vazio")) || candidatas[0] || [])[1] ?? -1;
}

/** As somas das colunas de número, nas linhas dadas (null nas outras). */
export function totais(t, linhas, deNumero = colunasDeNumero(t)) {
  return t.colunas.map((_, i) => deNumero[i]
    ? linhas.reduce((s, l) => s + (numeroDaCelula(l.c[i]) ?? 0), 0)
    : null);
}

/** 1234.5 → "1.234,5". */
export const formatar = n => n == null ? "" : Number(numeroBr(n).replace(",", ".")).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

// ── guardar e backup ─────────────────────────────────────────────────────────

/** O que veio do navegador ou de um backup, conferido; null se não serve. */
export function sanear(bruto) {
  if (!bruto || !Array.isArray(bruto.colunas) || !Array.isArray(bruto.linhas)) return null;
  const colunas = bruto.colunas.slice(0, LIMITE_COLUNAS).map((c, i) => texto(c, 60) || `Coluna ${i + 1}`);
  if (!colunas.length) return null;
  return {
    id: typeof bruto.id === "string" && bruto.id ? bruto.id : novoId(),
    arquivo: texto(bruto.arquivo, 120),
    aba: texto(bruto.aba, 60),
    colunas,
    linhas: bruto.linhas.filter(l => l && Array.isArray(l.c)).slice(0, LIMITE_LINHAS)
      .map(l => ({ id: typeof l.id === "string" && l.id ? l.id : novoId(), c: colunas.map((_, i) => celula(l.c[i])) })),
    importadoEm: typeof bruto.importadoEm === "string" ? bruto.importadoEm : agora(),
    atualizadoEm: typeof bruto.atualizadoEm === "string" ? bruto.atualizadoEm : agora(),
  };
}

/** A tabela de um backup entra? Substituindo, sempre; juntando, se aqui não
 *  tem tabela, ou se é a mesma tabela e a do backup é mais nova. Devolve o
 *  que aconteceu: "nova", "atualizada", "mantida" ou "". */
export function receber(bruto, substituir) {
  const k = sanear(bruto);
  if (!k) return "";
  const aqui = tabela();
  if (substituir || !aqui) { banco.kmvazio = k; return "nova"; }
  if (aqui.id === k.id && k.atualizadoEm > aqui.atualizadoEm) { banco.kmvazio = k; return "atualizada"; }
  return "mantida";
}
