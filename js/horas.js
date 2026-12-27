// O controle de horas extras (em Gestão): cada dia de cada motorista — a
// entrada, a saída e o intervalo —, e o site conta as horas trabalhadas, a
// jornada do dia e as extras: a 50%, ou a 100% no domingo e no feriado.
//
// A jornada de cada dia da semana e os feriados do estado e da cidade ficam
// na configuração (os nacionais já contam). Tudo fica neste navegador, vai
// no backup e no link para outro aparelho, e sai em Excel (lançamentos e
// resumo por motorista), com as horas como duração — soma no Excel.

import { banco, gravar } from "./armazem.js";
import { texto, novoId, ehData, diaDaSemana, SEMANA } from "./util.js";
import * as FR from "./frotas.js";

const LIMITE = 20000;

/** Seg a sex 8h, sábado 4h, domingo 0 (em minutos; Seg = 0, como em util.js). */
export const JORNADA_PADRAO = [480, 480, 480, 480, 480, 240, 0];

export const TIPOS = { auto: "Automático", 50: "50%", 100: "100%" };

const vazio = () => ({ lancamentos: [], config: { jornada: [...JORNADA_PADRAO], feriados: [] } });

/** O controle (sempre existe: banco.horas vazio é criado aqui). */
export function horas() {
  if (!banco.horas) banco.horas = vazio();
  return banco.horas;
}
export const lancamentos = () => horas().lancamentos;
export const config = () => horas().config;

// ── horas e minutos ──────────────────────────────────────────────────────────

/** "07:30" → 450; "7:30", "7h30", "7h" e "7" também. Inválido → null. */
export function minutos(v) {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return null;
  const m = /^(\d{1,2})(?:[:h](\d{2})?)?$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] || 0);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** 450 → "7:30"; 0 → "0:00"; negativo → "-1:15". */
export function hhmm(min) {
  const n = Math.round(Number(min) || 0), sinal = n < 0 ? "-" : "", a = Math.abs(n);
  return `${sinal}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

/** 450 → "07:30" (o valor do campo de hora). */
export const campoHora = min => min == null ? "" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** 150 → 2,5 (a hora em decimal, para multiplicar pelo valor da hora). */
export const decimal = min => Math.round((min / 60) * 100) / 100;

// ── feriados e jornada ───────────────────────────────────────────────────────

const FIXOS = [["01-01", "Confraternização Universal"], ["04-21", "Tiradentes"], ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência do Brasil"], ["10-12", "Nossa Senhora Aparecida"], ["11-02", "Finados"],
  ["11-15", "Proclamação da República"], ["11-20", "Dia da Consciência Negra"], ["12-25", "Natal"]];

/** O domingo de Páscoa do ano (o algoritmo de Meeus). */
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

/** Os feriados nacionais do ano: { "2026-12-25": "Natal", ... } (com a Sexta-feira Santa). */
export function nacionais(ano) {
  const r = Object.fromEntries(FIXOS.map(([md, nome]) => [`${ano}-${md}`, nome]));
  const sexta = new Date(pascoa(ano).getTime() - 2 * 864e5).toISOString().slice(0, 10);
  r[sexta] = "Sexta-feira Santa";
  return r;
}

/** O nome do feriado do dia (nacional ou da configuração), ou "". */
export function feriado(iso) {
  if (!ehData(iso)) return "";
  const meu = config().feriados.find(f => f.data === iso);
  return meu ? meu.nome || "Feriado" : nacionais(Number(iso.slice(0, 4)))[iso] || "";
}

/** A jornada do dia, em minutos: a do dia da semana; feriado, 0. */
export const jornadaDoDia = iso => feriado(iso) ? 0 : config().jornada[diaDaSemana(iso)] ?? 0;

// ── a conta ──────────────────────────────────────────────────────────────────

/** As horas de um lançamento: trabalhado (saída − entrada − intervalo; a
 *  saída antes da entrada passa da meia-noite), a jornada, as extras e o
 *  percentual (domingo ou feriado, 100%; senão 50%, a não ser que o
 *  lançamento diga outro). `abaixo`: o que faltou para a jornada. */
export function calcular(l) {
  const e = minutos(l.entrada), s = minutos(l.saida);
  const intervalo = minutos(l.intervalo) ?? 0;
  const bruto = e == null || s == null ? 0 : s > e ? s - e : s + 1440 - e;
  const trabalhado = Math.max(0, bruto - intervalo);
  const jornada = l.jornada !== "" && l.jornada != null && minutos(l.jornada) != null ? minutos(l.jornada) : jornadaDoDia(l.data);
  const extras = Math.max(0, trabalhado - jornada);
  const fer = feriado(l.data), domingo = ehData(l.data) && diaDaSemana(l.data) === 6;
  const percentual = l.tipo === "50" ? 50 : l.tipo === "100" ? 100 : fer || domingo ? 100 : 50;
  return { trabalhado, jornada, extras, percentual, abaixo: Math.max(0, jornada - trabalhado), feriado: fer, domingo };
}

// ── conferir e guardar ───────────────────────────────────────────────────────

/** O lançamento limpo e os erros (por campo). */
export function conferir(bruto) {
  const b = bruto || {};
  const limpo = {
    data: ehData(b.data) ? b.data : "",
    motorista: texto(b.motorista, 80),
    frota: texto(b.frota, 20),
    entrada: minutos(b.entrada) != null ? campoHora(minutos(b.entrada)) : "",
    saida: minutos(b.saida) != null ? campoHora(minutos(b.saida)) : "",
    intervalo: minutos(b.intervalo) != null ? campoHora(minutos(b.intervalo)) : "",
    jornada: minutos(b.jornada) != null ? campoHora(minutos(b.jornada)) : "",
    tipo: TIPOS[b.tipo] ? String(b.tipo) : "auto",
    obs: texto(b.obs, 300),
  };
  const erros = {};
  if (!limpo.data) erros.data = "Escolha o dia.";
  if (!limpo.motorista) erros.motorista = "Escreva o motorista.";
  if (!limpo.entrada) erros.entrada = String(b.entrada ?? "").trim() ? "Hora inválida (ex.: 07:00)." : "Escreva a hora de entrada.";
  if (!limpo.saida) erros.saida = String(b.saida ?? "").trim() ? "Hora inválida (ex.: 17:30)." : "Escreva a hora de saída.";
  if (String(b.intervalo ?? "").trim() && !limpo.intervalo) erros.intervalo = "Escreva o intervalo em horas (ex.: 01:00).";
  if (String(b.jornada ?? "").trim() && !limpo.jornada) erros.jornada = "Escreva a jornada em horas (ex.: 08:00).";
  if (limpo.entrada && limpo.saida) {
    if (limpo.entrada === limpo.saida) erros.saida = "A saída é a mesma hora da entrada.";
    else {
      const e = minutos(limpo.entrada), s = minutos(limpo.saida);
      const bruto = s > e ? s - e : s + 1440 - e;
      if ((minutos(limpo.intervalo) ?? 0) >= bruto) erros.intervalo = "O intervalo é maior que o tempo entre a entrada e a saída.";
    }
  }
  return { limpo, erros };
}

const agora = () => new Date().toISOString();
const salvar = () => gravar();

const ordem = (a, b) => a.data.localeCompare(b.data) || a.motorista.localeCompare(b.motorista, "pt-BR") || a.entrada.localeCompare(b.entrada);

/** Lança (o limpo de conferir). Devolve o lançamento, ou null se está cheio. */
export function lancar(limpo) {
  const lista = lancamentos();
  if (lista.length >= LIMITE) return null;
  const l = { id: novoId(), ...limpo, criadoEm: agora(), atualizadoEm: agora() };
  lista.push(l);
  lista.sort(ordem);
  salvar();
  return l;
}

export function editar(id, limpo) {
  const l = lancamentos().find(x => x.id === id);
  if (!l) return null;
  Object.assign(l, limpo, { atualizadoEm: agora() });
  lancamentos().sort(ordem);
  salvar();
  return l;
}

export function excluir(id) {
  const lista = lancamentos(), pos = lista.findIndex(x => x.id === id);
  if (pos < 0) return null;
  const [l] = lista.splice(pos, 1);
  salvar();
  return { l, pos };
}
export function devolver({ l, pos }) {
  const lista = lancamentos();
  lista.splice(Math.min(pos, lista.length), 0, l);
  lista.sort(ordem);
  salvar();
}

/** A jornada da semana (minutos, Seg a Dom) e os feriados próprios. */
export function mudarConfig({ jornada, feriados }) {
  const c = config();
  if (Array.isArray(jornada)) c.jornada = JORNADA_PADRAO.map((p, i) => Number.isFinite(jornada[i]) ? Math.max(0, Math.min(1440, Math.round(jornada[i]))) : p);
  if (Array.isArray(feriados)) c.feriados = limparFeriados(feriados);
  return salvar();
}

function limparFeriados(lista) {
  const vistos = new Set();
  return lista.filter(f => f && ehData(f.data) && !vistos.has(f.data) && vistos.add(f.data))
    .map(f => ({ data: f.data, nome: texto(f.nome, 60) })).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 200);
}

// ── escolher e somar ─────────────────────────────────────────────────────────

/** Os lançamentos do período (de/até, inclusive; ou o mês "aaaa-mm") e do
 *  motorista (vazio, todos). */
export function filtrar({ mes = "", de = "", ate = "", motorista = "" } = {}) {
  const ini = mes ? `${mes}-01` : de, fim = mes ? `${mes}-31` : ate;
  return lancamentos().filter(l => (!ini || l.data >= ini) && (!fim || l.data <= fim) && (!motorista || l.motorista === motorista));
}

/** Os totais de uma lista: trabalhado, extras a 50% e a 100%, abaixo da jornada. */
export function totais(lista) {
  const t = { lancamentos: lista.length, trabalhado: 0, extras50: 0, extras100: 0, extras: 0, abaixo: 0, motoristas: 0 };
  for (const l of lista) {
    const c = calcular(l);
    t.trabalhado += c.trabalhado;
    t.abaixo += c.abaixo;
    t.extras += c.extras;
    if (c.percentual === 100) t.extras100 += c.extras; else t.extras50 += c.extras;
  }
  t.motoristas = new Set(lista.map(l => l.motorista)).size;
  return t;
}

/** Por motorista: [{ motorista, frotas, dias, ...totais }], de quem fez mais extras para quem fez menos. */
export function resumo(lista) {
  const por = new Map();
  for (const l of lista) {
    if (!por.has(l.motorista)) por.set(l.motorista, []);
    por.get(l.motorista).push(l);
  }
  return [...por].map(([motorista, ls]) => ({
    motorista, frotas: [...new Set(ls.map(l => l.frota).filter(Boolean))], dias: new Set(ls.map(l => l.data)).size, ...totais(ls),
  })).sort((a, b) => b.extras - a.extras || a.motorista.localeCompare(b.motorista, "pt-BR"));
}

/** Os motoristas para sugerir: os já lançados e os do homem × frota. */
export function motoristas() {
  const nomes = new Set(lancamentos().map(l => l.motorista));
  const rel = FR.relacao();
  for (const aba of rel?.abas.filter(a => a.tipo === "motoristas") || []) {
    const jn = FR.coluna(aba, "nome");
    if (jn >= 0) for (const l of aba.linhas) if (l[jn]) nomes.add(l[jn]);
  }
  return [...nomes].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** A frota do motorista: a do homem × frota, ou a do último lançamento dele. */
export function frotaDe(nome) {
  if (!nome) return "";
  const rel = FR.relacao();
  for (const aba of rel?.abas.filter(a => a.tipo === "motoristas") || []) {
    const jn = FR.coluna(aba, "nome"), jf = FR.colunaDoBem(aba);
    const l = jn >= 0 && jf >= 0 ? aba.linhas.find(x => x[jn] && x[jn].toLowerCase() === nome.toLowerCase() && x[jf]) : null;
    if (l) return l[jf];
  }
  return [...lancamentos()].reverse().find(l => l.motorista === nome && l.frota)?.frota || "";
}

// ── Excel ────────────────────────────────────────────────────────────────────

const br = iso => iso.split("-").reverse().join("/");
const dur = min => ({ minutos: min });

/** A aba dos lançamentos (com a linha de total), para excel.gerarXlsx. */
export function abaLancamentos(lista) {
  const colunas = ["Data", "Dia", "Motorista", "Frota", "Entrada", "Saída", "Intervalo", "Trabalhado", "Jornada do dia",
    "Horas extras", "Percentual", "Extras 50%", "Extras 100%", "Extras (h decimal)", "Feriado", "Observação"];
  const linhas = lista.map(l => {
    const c = calcular(l);
    return [br(l.data), SEMANA[diaDaSemana(l.data)], l.motorista, l.frota, dur(minutos(l.entrada)), dur(minutos(l.saida)),
      dur(minutos(l.intervalo) ?? 0), dur(c.trabalhado), dur(c.jornada), dur(c.extras), c.extras ? `${c.percentual}%` : "",
      dur(c.percentual === 50 ? c.extras : 0), dur(c.percentual === 100 ? c.extras : 0), decimal(c.extras), c.feriado, l.obs];
  });
  const t = totais(lista);
  linhas.push(["Total", "", "", "", "", "", "", dur(t.trabalhado), "", dur(t.extras), "", dur(t.extras50), dur(t.extras100), decimal(t.extras), "", ""]);
  return { aba: "Lançamentos", colunas, linhas };
}

/** A aba do resumo por motorista (com a linha de total). */
export function abaResumo(lista) {
  const colunas = ["Motorista", "Frota", "Dias lançados", "Horas trabalhadas", "Extras 50%", "Extras 100%", "Total de extras",
    "Extras 50% (h decimal)", "Extras 100% (h decimal)", "Abaixo da jornada"];
  const linhas = resumo(lista).map(r => [r.motorista, r.frotas.join(", "), r.dias, dur(r.trabalhado), dur(r.extras50), dur(r.extras100),
    dur(r.extras), decimal(r.extras50), decimal(r.extras100), dur(r.abaixo)]);
  const t = totais(lista);
  linhas.push(["Total", "", "", dur(t.trabalhado), dur(t.extras50), dur(t.extras100), dur(t.extras), decimal(t.extras50), decimal(t.extras100), dur(t.abaixo)]);
  return { aba: "Resumo por motorista", colunas, linhas };
}

// ── backup ───────────────────────────────────────────────────────────────────

/** O controle de um backup ou do navegador, conferido. */
export function sanear(bruto) {
  const r = vazio();
  if (!bruto || typeof bruto !== "object") return { horas: r, ignorados: 0 };
  let ignorados = 0;
  const ids = new Set();
  for (const b of Array.isArray(bruto.lancamentos) ? bruto.lancamentos.slice(0, LIMITE) : []) {
    const { limpo, erros } = conferir(b);
    if (Object.keys(erros).length) { ignorados++; continue; }
    const id = typeof b.id === "string" && b.id && !ids.has(b.id) ? b.id : novoId();
    ids.add(id);
    r.lancamentos.push({ id, ...limpo, criadoEm: typeof b.criadoEm === "string" ? b.criadoEm : agora(),
      atualizadoEm: typeof b.atualizadoEm === "string" ? b.atualizadoEm : agora() });
  }
  r.lancamentos.sort(ordem);
  const c = bruto.config || {};
  if (Array.isArray(c.jornada)) r.config.jornada = JORNADA_PADRAO.map((p, i) => Number.isFinite(c.jornada[i]) ? Math.max(0, Math.min(1440, Math.round(c.jornada[i]))) : p);
  if (Array.isArray(c.feriados)) r.config.feriados = limparFeriados(c.feriados);
  return { horas: r, ignorados };
}

/** Do backup: `substituir` troca tudo; senão junta (o mesmo id fica com o
 *  mais novo) e a configuração do backup vale se aqui ainda não tem lançamento. */
export function receber(bruto, substituir = false) {
  const { horas: h, ignorados } = sanear(bruto);
  if (substituir) {
    banco.horas = h;
    return { novos: h.lancamentos.length, atualizados: 0, ignorados };
  }
  const aqui = horas();
  if (!aqui.lancamentos.length) aqui.config = h.config;
  else aqui.config.feriados = limparFeriados([...aqui.config.feriados, ...h.config.feriados]);
  let novos = 0, atualizados = 0;
  for (const l of h.lancamentos) {
    const ja = aqui.lancamentos.find(x => x.id === l.id);
    if (!ja) { aqui.lancamentos.push(l); novos++; }
    else if (l.atualizadoEm > ja.atualizadoEm) { Object.assign(ja, l); atualizados++; }
  }
  aqui.lancamentos.sort(ordem);
  return { novos, atualizados, ignorados };
}

export function apagar() {
  banco.horas = vazio();
}
