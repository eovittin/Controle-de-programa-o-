// O controle de horas extras (em Gestão), no formato da planilha
// "PROGRAMAÇÃO H.E": cada linha é um motorista num dia — a programação
// (origem x destino), a jornada (início e fim, e o intervalo), o dia e a
// operação —, e o site conta as horas trabalhadas e as horas extras: a 50%,
// ou a 100% no domingo e no feriado.
//
// A carga normal de cada dia da semana (de início, segunda a sexta 8:48 —
// 07:50 às 17:38 com 1h de intervalo — e sábado e domingo zero), o horário
// padrão e os feriados do estado e da cidade ficam na configuração (os
// nacionais já contam). Tudo fica neste navegador, vai no backup e no link
// para outro aparelho, e sai em Excel no mesmo formato da planilha.

import { banco, gravar } from "./armazem.js";
import { texto, novoId, ehData, diaDaSemana } from "./util.js";
import * as FR from "./frotas.js";

const LIMITE = 20000;

/** A carga normal de cada dia, em minutos (Seg = 0, como em util.js): seg a
 *  sex 8:48 (07:50 às 17:38 com 1h de intervalo, 44h na semana), sábado e
 *  domingo zero — o dia todo é hora extra. */
export const JORNADA_PADRAO = [528, 528, 528, 528, 528, 0, 0];
/** O padrão das primeiras versões: quem nunca mudou passa para o novo. */
const JORNADA_ANTIGA = [480, 480, 480, 480, 480, 240, 0];
/** O horário que vem preenchido ao programar. */
export const HORARIO_PADRAO = { entrada: "07:50", saida: "17:38", intervalo: "01:00" };

export const TIPOS = { auto: "Automático", 50: "50%", 100: "100%" };

/** O nome do dia, como na planilha: "SÁBADO", "SEGUNDA-FEIRA". */
export const DIAS = ["SEGUNDA-FEIRA", "TERÇA-FEIRA", "QUARTA-FEIRA", "QUINTA-FEIRA", "SEXTA-FEIRA", "SÁBADO", "DOMINGO"];
export const nomeDoDia = iso => ehData(iso) ? DIAS[diaDaSemana(iso)] : "";

const vazio = () => ({ lancamentos: [], config: { jornada: [...JORNADA_PADRAO], horario: { ...HORARIO_PADRAO }, feriados: [] } });

/** O controle (sempre existe: banco.horas vazio é criado aqui). */
export function horas() {
  if (!banco.horas) banco.horas = vazio();
  return banco.horas;
}
export const lancamentos = () => horas().lancamentos;
export function config() {
  const c = horas().config;
  if (!c.horario) c.horario = { ...HORARIO_PADRAO };
  return c;
}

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
    programacao: texto(b.programacao, 150),
    operacao: texto(b.operacao, 200),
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
  if (!limpo.entrada) erros.entrada = String(b.entrada ?? "").trim() ? "Hora inválida (ex.: 07:50)." : "Escreva o início da jornada.";
  if (!limpo.saida) erros.saida = String(b.saida ?? "").trim() ? "Hora inválida (ex.: 17:38)." : "Escreva o fim da jornada.";
  if (String(b.intervalo ?? "").trim() && !limpo.intervalo) erros.intervalo = "Escreva o intervalo em horas (ex.: 01:00).";
  if (String(b.jornada ?? "").trim() && !limpo.jornada) erros.jornada = "Escreva a carga em horas (ex.: 08:48).";
  if (limpo.entrada && limpo.saida) {
    if (limpo.entrada === limpo.saida) erros.saida = "A saída é a mesma hora da entrada.";
    else {
      const e = minutos(limpo.entrada), s = minutos(limpo.saida);
      const bruto = s > e ? s - e : s + 1440 - e;
      if ((minutos(limpo.intervalo) ?? 0) >= bruto) erros.intervalo = "O intervalo é maior que o tempo entre o início e o fim.";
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

/** A carga normal da semana (minutos, Seg a Dom), o horário padrão e os feriados próprios. */
export function mudarConfig({ jornada, horario, feriados }) {
  const c = config();
  if (Array.isArray(jornada)) c.jornada = limparJornada(jornada);
  if (horario) c.horario = limparHorario(horario);
  if (Array.isArray(feriados)) c.feriados = limparFeriados(feriados);
  return salvar();
}

const limparJornada = j => JORNADA_PADRAO.map((p, i) => Number.isFinite(j[i]) ? Math.max(0, Math.min(1440, Math.round(j[i]))) : p);

function limparHorario(h) {
  const hora = (v, padrao) => minutos(v) != null ? campoHora(minutos(v)) : padrao;
  return { entrada: hora(h?.entrada, HORARIO_PADRAO.entrada), saida: hora(h?.saida, HORARIO_PADRAO.saida),
    intervalo: String(h?.intervalo ?? "").trim() === "" ? "" : hora(h.intervalo, HORARIO_PADRAO.intervalo) };
}

function limparFeriados(lista) {
  const vistos = new Set();
  return lista.filter(f => f && ehData(f.data) && !vistos.has(f.data) && vistos.add(f.data))
    .map(f => ({ data: f.data, nome: texto(f.nome, 60) })).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 200);
}

// ── escolher e somar ─────────────────────────────────────────────────────────

/** Os lançamentos do período (de/até, inclusive; ou o mês "aaaa-mm"), do
 *  motorista (vazio, todos) e da busca (motorista, frota, programação,
 *  operação ou observação; sem acento). */
export function filtrar({ mes = "", de = "", ate = "", motorista = "", busca = "" } = {}) {
  const ini = mes ? `${mes}-01` : de, fim = mes ? `${mes}-31` : ate;
  const termos = semAcentoMin(busca).split(" ").filter(Boolean);
  const casa = l => !termos.length || termos.every(t => semAcentoMin([l.motorista, l.frota, l.programacao, l.operacao, l.obs].join(" ")).includes(t));
  return lancamentos().filter(l => (!ini || l.data >= ini) && (!fim || l.data <= fim) && (!motorista || l.motorista === motorista) && casa(l));
}

/** Os dias da lista, na ordem: [{ data, lista }] (a programação vem por dia). */
export function porDia(lista) {
  const dias = new Map();
  for (const l of lista) {
    if (!dias.has(l.data)) dias.set(l.data, []);
    dias.get(l.data).push(l);
  }
  return [...dias].map(([data, ls]) => ({ data, lista: ls }));
}

/** O que já foi escrito num campo (programação, operação), do mais usado
 *  para o menos — as sugestões do formulário. */
export function sugestoes(campo, max = 80) {
  const conta = new Map();
  for (const l of lancamentos()) if (l[campo]) conta.set(l[campo], (conta.get(l[campo]) || 0) + 1);
  return [...conta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).slice(0, max).map(([v]) => v);
}

/** Os horários mais usados (início e fim), com o padrão e o meio período
 *  primeiro: [{ entrada, saida, intervalo }]. */
export function horariosUsados(max = 4) {
  const h = config().horario;
  const lista = [{ entrada: h.entrada, saida: h.saida, intervalo: h.intervalo }, { entrada: h.entrada, saida: "12:00", intervalo: "" }];
  const conta = new Map();
  for (const l of lancamentos()) {
    const k = `${l.entrada}|${l.saida}`;
    if (!conta.has(k)) conta.set(k, { n: 0, entrada: l.entrada, saida: l.saida, intervalo: l.intervalo });
    conta.get(k).n++;
  }
  for (const x of [...conta.values()].sort((a, b) => b.n - a.n)) lista.push(x);
  const vistos = new Set();
  return lista.filter(x => minutos(x.entrada) != null && minutos(x.saida) != null && x.entrada !== x.saida && !vistos.has(`${x.entrada}|${x.saida}`) && vistos.add(`${x.entrada}|${x.saida}`))
    .slice(0, max).map(({ entrada, saida, intervalo }) => ({ entrada, saida, intervalo: intervalo || "" }));
}

/** Repete a programação de um dia em outro (quem já está no outro dia, com
 *  o mesmo horário, não repete). Devolve os ids novos, para desfazer. */
export function repetirDia(de, para, lista = lancamentos().filter(l => l.data === de)) {
  if (!ehData(para) || para === de) return [];
  const ja = new Set(lancamentos().filter(l => l.data === para).map(l => `${semAcentoMin(l.motorista)}|${l.entrada}|${l.saida}`));
  const novos = lista.filter(l => l.data === de && !ja.has(`${semAcentoMin(l.motorista)}|${l.entrada}|${l.saida}`))
    .map(({ id, criadoEm, atualizadoEm, ...resto }) => ({ ...resto, data: para }));
  return importar(novos);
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

const hora = min => min == null ? "" : { hora: min };

/** A aba "PROGRAMAÇÃO H.E", como a planilha: Motorista, Programação, Jornada
 *  (início e fim, com o título nas duas colunas), DATA, DIA e Operação — e,
 *  depois, as horas que o site conta e a linha de total. */
export function abaProgramacao(lista) {
  const colunas = ["Motorista", "Programação", "Jornada", "", "DATA", "DIA", "Operação", "Intervalo", "Horas trabalhadas",
    "Carga normal", "H.E.", "%", "H.E. 50%", "H.E. 100%", "H.E. (h decimal)", "Frota", "Observação"];
  const linhas = lista.map(l => {
    const c = calcular(l);
    const dia = nomeDoDia(l.data) + (c.feriado ? ` (${c.feriado.toUpperCase()})` : "");
    return [l.motorista, l.programacao || "", hora(minutos(l.entrada)), hora(minutos(l.saida)), br(l.data), dia, l.operacao || "",
      dur(minutos(l.intervalo) ?? 0), dur(c.trabalhado), dur(c.jornada), dur(c.extras), c.extras ? `${c.percentual}%` : "",
      dur(c.percentual === 50 ? c.extras : 0), dur(c.percentual === 100 ? c.extras : 0), decimal(c.extras), l.frota, l.obs];
  });
  const t = totais(lista);
  linhas.push([`Total — ${t.lancamentos} ${t.lancamentos === 1 ? "lançamento" : "lançamentos"}`, "", "", "", "", "", "", "", dur(t.trabalhado), "",
    dur(t.extras), "", dur(t.extras50), dur(t.extras100), decimal(t.extras), "", ""]);
  return { aba: "PROGRAMAÇÃO H.E", colunas, linhas, mesclar: ["C1:D1"], cabecalho: "cinza",
    larguras: [40, 44, 9, 9, 13, 16, 52, 10, 11, 10, 9, 7, 10, 10, 11, 9, 30] };
}

/** A aba do resumo por motorista (com a linha de total). */
export function abaResumo(lista) {
  const colunas = ["Motorista", "Frota", "Dias", "Horas trabalhadas", "H.E. 50%", "H.E. 100%", "Total de H.E.",
    "H.E. 50% (h decimal)", "H.E. 100% (h decimal)", "Abaixo da carga"];
  const linhas = resumo(lista).map(r => [r.motorista, r.frotas.join(", "), r.dias, dur(r.trabalhado), dur(r.extras50), dur(r.extras100),
    dur(r.extras), decimal(r.extras50), decimal(r.extras100), dur(r.abaixo)]);
  const t = totais(lista);
  linhas.push(["Total", "", "", dur(t.trabalhado), dur(t.extras50), dur(t.extras100), dur(t.extras), decimal(t.extras50), decimal(t.extras100), dur(t.abaixo)]);
  return { aba: "Resumo por motorista", colunas, linhas, cabecalho: "cinza" };
}

// ── anexar do Excel ──────────────────────────────────────────────────────────
//
// A planilha de horas — a "PROGRAMAÇÃO H.E" (Motorista, Programação,
// Jornada em duas colunas, DATA, DIA, Operação), o ponto, o controle de cada
// um, ou a que o site mesmo exportou: as colunas são reconhecidas pelo
// título — Data, Motorista, Frota, Programação, Operação, Jornada (ou
// Entrada e Saída), Intervalo, Observação; ou o ponto com Entrada 1, Saída 1,
// Entrada 2, Saída 2 (o intervalo é o tempo entre a saída 1 e a entrada 2).
// Sem a coluna do motorista (uma aba por motorista), o nome vem do título
// acima da tabela ("Motorista: FULANO") ou do nome da aba.

const semAcentoMin = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Os campos que o site lê da planilha, com os títulos que reconhece. */
export const CAMPOS = [
  { id: "data", rotulo: "Data", acha: /^(data|date|data do (servico|dia|trabalho)|dt)$/, senao: /^dia$/ },
  { id: "motorista", rotulo: "Motorista", acha: /^(motorista|nome|colaborador|funcionario|condutor|operador|nome do (motorista|colaborador|funcionario))$/ },
  { id: "frota", rotulo: "Frota", acha: /^(frota|bem|cavalo|veiculo|placa|n frota|no frota)$/ },
  { id: "programacao", rotulo: "Programação (origem x destino)", acha: /^(programacao|rota|trecho|percurso|itinerario|origem x destino|origem destino|origem e destino)$/ },
  { id: "operacao", rotulo: "Operação", acha: /^(operacao|servico|atividade|descricao)$/ },
  { id: "entrada", rotulo: "Jornada: início", acha: /^(entrada|entrada 1|1 entrada|ent 1|ent|inicio|hora (de )?entrada|hora inicial|inicio da jornada)$/ },
  { id: "saidaAlmoco", rotulo: "Saída 1 (início do intervalo)", acha: /^(saida 1|1 saida|sai 1|saida almoco|saida intervalo|inicio (do )?intervalo)$/ },
  { id: "voltaAlmoco", rotulo: "Entrada 2 (fim do intervalo)", acha: /^(entrada 2|2 entrada|ent 2|volta almoco|retorno|retorno (do )?(almoco|intervalo)|fim (do )?intervalo)$/ },
  { id: "saida", rotulo: "Jornada: fim", acha: /^(saida|saida 2|2 saida|sai 2|fim|termino|hora (de )?saida|hora final|fim da jornada)$/ },
  { id: "intervalo", rotulo: "Intervalo", acha: /^(intervalo|almoco|refeicao|pausa|descanso|intervalo (de )?(almoco|refeicao))$/ },
  { id: "obs", rotulo: "Observação", acha: /^(obs|observacao|observacoes|historico|ocorrencia)$/ },
];

/** A célula de data → "aaaa-mm-dd" (dd/mm/aaaa, d/m/aa, ISO, com hora, ou o número de série do Excel). */
export function dataDaCelula(v) {
  const s = String(v ?? "").trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (m) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const iso = `${ano}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
    return ehData(iso) && Number(iso.slice(8)) === Number(m[1]) && new Date(iso + "T00:00:00Z").getUTCMonth() + 1 === Number(m[2]) ? iso : "";
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return ehData(m[0]) ? m[0] : "";
  if (/^\d{5}([.,]\d+)?$/.test(s)) {
    const n = Number(s.replace(",", "."));
    if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10);
  }
  return "";
}

/** A célula de hora → minutos, ou null: "07:00", "7:00:00", "7h30", "7",
 *  "21/12/2026 07:00" e a fração do dia do Excel ("0,291667" = 07:00).
 *  `duracao`: o intervalo também vem em minutos ("60") ou horas ("1,5"). */
export function horaDaCelula(v, { duracao = false } = {}) {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return null;
  const comData = /^\d{1,2}\/\d{1,2}\/\d{2,4}\s+(\d{1,2}:\d{2})/.exec(s);
  if (comData) return minutos(comData[1]);
  const seg = /^(\d{1,2}):(\d{2}):\d{2}$/.exec(s);
  if (seg) return minutos(`${seg[1]}:${seg[2]}`);
  if (/^0[.,]\d+$/.test(s)) {
    const min = Math.round(Number(s.replace(",", ".")) * 1440);
    return min >= 0 && min < 1440 ? min : null;
  }
  if (duracao) {
    if (/^\d+$/.test(s) && Number(s) > 12) return Number(s) <= 600 ? Number(s) : null;
    if (/^\d+[.,]\d+$/.test(s)) return Math.round(Number(s.replace(",", ".")) * 60);
  }
  return minutos(s);
}

/** Qual coluna é qual campo: { data: 0, motorista: 2, ... } (-1, não tem). */
export function mapear(cabecalho) {
  const ids = cabecalho.map(semAcentoMin), usados = new Set(), mapa = {};
  for (const c of CAMPOS) {
    let j = ids.findIndex((id, k) => !usados.has(k) && id && c.acha.test(id));
    if (j < 0 && c.senao) j = ids.findIndex((id, k) => !usados.has(k) && id && c.senao.test(id));
    mapa[c.id] = j;
    if (j >= 0) usados.add(j);
  }
  // a "Jornada" da PROGRAMAÇÃO H.E: o título nas duas colunas (início e
  // fim; a do fim sem título) ou numa só ("07:50 às 17:38")
  const jj = ids.findIndex((id, k) => !usados.has(k) && /^(jornada|horario|jornada programada|horario da jornada)$/.test(id));
  if (jj >= 0 && mapa.entrada < 0 && mapa.saida < 0) {
    mapa.entrada = jj;
    mapa.saida = jj + 1 < cabecalho.length && !ids[jj + 1] ? jj + 1 : jj;
  }
  // o ponto com "Entrada | Saída | Entrada | Saída" (sem número): a primeira
  // saída e a segunda entrada são o intervalo; a saída é a última
  const entradas = ids.map((id, k) => id === "entrada" ? k : -1).filter(k => k >= 0);
  const saidas = ids.map((id, k) => id === "saida" ? k : -1).filter(k => k >= 0);
  if (entradas.length >= 2 && saidas.length >= 2 && mapa.saidaAlmoco < 0 && mapa.voltaAlmoco < 0) {
    Object.assign(mapa, { entrada: entradas[0], saidaAlmoco: saidas[0], voltaAlmoco: entradas[1], saida: saidas.at(-1) });
  }
  return mapa;
}

/** O nome do motorista escrito acima da tabela ("Motorista: FULANO", ou o
 *  rótulo numa célula e o nome na do lado). */
function nomeNoTitulo(linhas) {
  const ROTULO = /^(motorista|nome|colaborador|funcionario|empregado)\b/;
  for (const l of linhas) {
    const cel = (l || []).map(x => String(x ?? "").trim());
    for (let j = 0; j < cel.length; j++) {
      if (!ROTULO.test(semAcentoMin(cel[j]))) continue;
      const depois = cel[j].includes(":") ? cel[j].slice(cel[j].indexOf(":") + 1).trim() : "";
      if (depois) return texto(depois, 80);
      const lado = cel.slice(j + 1).find(Boolean);
      if (lado) return texto(lado, 80);
    }
  }
  return "";
}

const NOME_GENERICO = /^(planilha|sheet|plan|folha|aba|pagina)\s*\d*$/i;

/** A tabela de horas de uma aba: { nome, cabecalho, mapa, linhas (com o
 *  número da linha no Excel), motorista (o do título) } — ou null, se a aba
 *  não tem data, entrada e saída. */
export function acharTabela({ nome, linhas }) {
  const topo = (linhas || []).slice(0, 20);
  for (let i = 0; i < topo.length; i++) {
    const cab = (topo[i] || []).map(c => texto(c, 80));
    const mapa = mapear(cab);
    if (mapa.data < 0 || mapa.entrada < 0 || mapa.saida < 0) continue;
    const corpo = linhas.slice(i + 1).map((l, k) => ({ n: i + k + 2, celulas: l || [] }));
    const motorista = mapa.motorista >= 0 ? "" : nomeNoTitulo(linhas.slice(0, i)) || (NOME_GENERICO.test(String(nome).trim()) ? "" : texto(nome, 80));
    return { nome: texto(nome, 60), cabecalho: cab, mapa, linhas: corpo, motorista };
  }
  return null;
}

/** As abas do arquivo (excel.lerArquivo) que têm tabela de horas. */
export const tabelasDoArquivo = abas => abas.map(acharTabela).filter(Boolean);

const chaveDoDia = l => `${l.data}|${semAcentoMin(l.motorista)}|${l.entrada}|${l.saida}`;

/** "07:50 às 17:38", "07:50-17:38", "07:50 / 17:38" → ["07:50", "17:38"]. */
function duasHoras(t) {
  const m = String(t ?? "").match(/\d{1,2}(?::\d{2}|h\d{0,2})/gi) || [];
  return m.length >= 2 ? [m[0], m[1]] : [String(t ?? "").trim(), ""];
}

/** As linhas da tabela, prontas para lançar: [{ n, limpo, erros, repetido }],
 *  e as que ficam de fora sem ser erro (vazias, total, folga): `semHorario`.
 *  `mapa` pode ter sido mudado na tela; `padrao`: o motorista e a frota de
 *  quem não tem. */
export function linhasDoExcel(tabela, mapa = tabela.mapa, padrao = {}) {
  const pega = (cel, campo) => mapa[campo] >= 0 ? String(cel[mapa[campo]] ?? "").trim() : "";
  const ja = new Set(lancamentos().map(chaveDoDia));
  const umaColuna = mapa.entrada >= 0 && mapa.entrada === mapa.saida;
  // o intervalo de quem não tem (a planilha não diz): só nos dias de mais de 6h
  const intervaloPadrao = minutos(padrao.intervalo) ?? 0;
  const prontas = [];
  let semHorario = 0;
  for (const { n, celulas } of tabela.linhas) {
    const dataTxt = pega(celulas, "data");
    let ent = pega(celulas, "entrada"), sai = pega(celulas, "saida");
    if (umaColuna) [ent, sai] = duasHoras(ent);
    if (!celulas.some(c => String(c ?? "").trim())) continue;
    // o ponto com um período só (o segundo par vazio): a saída é a saída 1
    let s1 = horaDaCelula(pega(celulas, "saidaAlmoco"));
    const e2 = horaDaCelula(pega(celulas, "voltaAlmoco"));
    if (!sai && s1 != null && e2 == null) { sai = pega(celulas, "saidaAlmoco"); s1 = null; }
    const e = horaDaCelula(ent), sd = horaDaCelula(sai);
    // sem data e sem horário (o total, uma linha de título) ou dia sem
    // horário (folga, falta, atestado): fica de fora, sem ser erro
    if ((!dataDaCelula(dataTxt) && e == null && sd == null) || (e == null && sd == null && !ent.match(/\d/) && !sai.match(/\d/))) {
      if (dataDaCelula(dataTxt)) semHorario++;
      continue;
    }
    // o intervalo: a coluna dele, ou a saída 1 e a entrada 2 do ponto
    let intervalo = horaDaCelula(pega(celulas, "intervalo"), { duracao: true });
    if (intervalo == null && s1 != null && e2 != null) intervalo = e2 >= s1 ? e2 - s1 : e2 + 1440 - s1;
    if (intervalo == null && mapa.intervalo < 0 && e != null && sd != null && intervaloPadrao && (sd > e ? sd - e : sd + 1440 - e) > 360) intervalo = intervaloPadrao;
    const bruto = {
      data: dataDaCelula(dataTxt), motorista: pega(celulas, "motorista") || padrao.motorista || tabela.motorista || "",
      frota: pega(celulas, "frota") || padrao.frota || "", programacao: pega(celulas, "programacao"), operacao: pega(celulas, "operacao"), entrada: e == null ? ent || "" : campoHora(e), saida: sd == null ? sai || "" : campoHora(sd),
      intervalo: !intervalo ? "" : campoHora(Math.min(intervalo, 1439)), obs: pega(celulas, "obs"),
    };
    if (!bruto.frota && bruto.motorista) bruto.frota = frotaDe(bruto.motorista);
    const { limpo, erros } = conferir(bruto);
    if (!bruto.data && dataTxt) erros.data = `Data que o site não entendeu: "${texto(dataTxt, 20)}".`;
    const chave = chaveDoDia(limpo);
    const repetido = !Object.keys(erros).length && ja.has(chave);
    if (!repetido && !Object.keys(erros).length) ja.add(chave);
    prontas.push({ n, limpo, erros, repetido });
  }
  return { linhas: prontas, semHorario };
}

/** Lança as linhas boas de uma vez; devolve os ids (para desfazer). */
export function importar(limpos) {
  const lista = lancamentos(), ids = [];
  for (const limpo of limpos) {
    if (lista.length >= LIMITE) break;
    const l = { id: novoId(), ...limpo, criadoEm: agora(), atualizadoEm: agora() };
    lista.push(l);
    ids.push(l.id);
  }
  lista.sort(ordem);
  salvar();
  return ids;
}

export function tirarImportados(ids) {
  const fora = new Set(ids), lista = lancamentos();
  const antes = lista.length;
  for (let k = lista.length - 1; k >= 0; k--) if (fora.has(lista[k].id)) lista.splice(k, 1);
  salvar();
  return antes - lista.length;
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
  // a jornada do padrão antigo (nunca mudada) passa para o novo
  if (Array.isArray(c.jornada) && c.jornada.join() !== JORNADA_ANTIGA.join()) r.config.jornada = limparJornada(c.jornada);
  if (c.horario) r.config.horario = limparHorario(c.horario);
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
