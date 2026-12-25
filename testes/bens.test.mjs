// O cadastro dos bens e a programação mensal, sem navegador:
// node --test testes/*.test.mjs
// (bens, placas e motoristas inventados)

import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../js/dados.js";
import * as M from "../js/mobilizacoes.js";
import * as PL from "../js/planos.js";
import * as B from "../js/bens.js";
import * as MS from "../js/mensal.js";
import { lerCsv } from "../js/excel.js";

// como vem ao copiar do Excel: separado por tabulação, com o cabeçalho
const COLADO = [
  "Bem\tPLACA\tNome do Bem\tModelo",
  "101\tAAA1B23\tCAVALO TRATOR\tVOLVO FH 540 6X4T",
  "102\tAAA1C34\tCAVALO TRATOR\tVOLVO FH 540 6X4T",
  "\t\t\t",
  "1050\tBBB2D45\tCAVALO TRATOR\tDAF XF FTT 530",
].join("\r\n") + "\r\n";

const cadastrar = campos => {
  const { limpo, erros } = B.conferirBem(campos);
  assert.deepEqual(erros, {});
  return B.criarBem(limpo);
};

test("a lista copiada do Excel vira bens, com o cabeçalho em qualquer ordem", () => {
  D.apagarTudo();
  const r = B.daTabela(lerCsv(COLADO));
  assert.equal(r.cabecalho, true);
  assert.equal(r.bens.length, 3);
  assert.deepEqual(r.bens[0], { bem: "101", placa: "AAA1B23", nome: "CAVALO TRATOR", modelo: "VOLVO FH 540 6X4T", motorista: "", obs: "" });
  assert.equal(r.bens[2].bem, "1050");

  // outra ordem, com o motorista, um título em cima e uma linha sem número
  const outra = B.daTabela([["Frota da operação"], ["Placa", "Modelo", "Motorista", "Nº do bem"],
    ["ccc-3e56", "scania g 440", "Fulano de Tal", "F-200"], ["DDD4F67", "MAN TGX", "", ""], ["EEE5G78", "IVECO", "", "201"]]);
  assert.equal(outra.bens.length, 2);
  assert.equal(outra.ignoradas, 1);
  assert.deepEqual(outra.bens[0], { bem: "200", placa: "CCC3E56", nome: "", modelo: "SCANIA G 440", motorista: "Fulano de Tal", obs: "" });

  // sem cabeçalho: a ordem da planilha da frota (bem, placa, nome, modelo, motorista)
  const sem = B.daTabela([["300", "FFF6H89", "CAVALO TRATOR", "DAF XF", "Beltrano"]]);
  assert.equal(sem.cabecalho, false);
  assert.equal(sem.bens[0].motorista, "Beltrano");

  // texto que não é lista de bens
  assert.equal(B.daTabela(lerCsv("bom dia\ntudo certo?")).bens.length, 0);
});

test("conferir o bem: número obrigatório, sem repetir o bem nem a placa", () => {
  D.apagarTudo();
  assert.ok(B.conferirBem({ bem: " " }).erros.bem);
  assert.equal(B.conferirBem({ bem: "F-936" }).limpo.bem, "936", "a frota escrita no campo vira o número do bem");
  assert.equal(B.conferirBem({ bem: "936", placa: "abc-1d23" }).limpo.placa, "ABC1D23");
  const b = cadastrar({ bem: "936", placa: "ABC1D23", nome: "Cavalo trator", modelo: "daf xf ftt 530" });
  assert.equal(b.modelo, "DAF XF FTT 530");
  assert.match(B.conferirBem({ bem: "F936" }).erros.bem, /já está cadastrado/);
  assert.match(B.conferirBem({ bem: "937", placa: "ABC1D23" }).erros.placa, /já é do bem 936/);
  assert.deepEqual(B.conferirBem({ bem: "936", placa: "ABC1D23" }, b.id).erros, {}, "editando ele mesmo");

  // a frota escrita de qualquer jeito acha o bem; a placa também
  for (const f of ["F-936", "936", "f 936", "F936", "ABC-1D23"]) assert.equal(B.acharPorFrota(f)?.id, b.id, f);
  assert.equal(B.acharPorFrota("F-93"), null);
  assert.equal(B.frotaDoBem(b), "F-936");
});

test("juntar a lista: o mesmo bem é atualizado e o motorista não se perde", () => {
  D.apagarTudo();
  cadastrar({ bem: "101", placa: "AAA1B23", modelo: "VOLVO FH 440", motorista: "Fulano" });
  const r = B.daTabela(lerCsv(COLADO));
  assert.deepEqual(B.previa(r.bens), { novos: 2, atualizar: 1 });
  assert.deepEqual(B.juntar(r.bens), { novos: 2, atualizados: 1 });
  const b101 = B.acharPorFrota("101");
  assert.equal(b101.modelo, "VOLVO FH 540 6X4T");
  assert.equal(b101.motorista, "Fulano");
  assert.deepEqual(B.todos().map(b => b.bem), ["101", "102", "1050"], "em ordem de número");
  assert.deepEqual(B.juntar(r.bens), { novos: 0, atualizados: 0 }, "a mesma lista de novo não muda nada");
});

test("o mês do bem junta programações, mobilizações e planos", () => {
  D.apagarTudo();
  const b = cadastrar({ bem: "936", placa: "ABC1D23", modelo: "DAF XF FTT 530" });
  cadastrar({ bem: "938", placa: "ABC2E34", modelo: "DAF XF FTT 530" });
  const prog = (campos) => D.criar(D.conferir({ categoria: "viagem", ...campos }).limpo)[0];
  const feita = prog({ frota: "936", atividade: "Levar à oficina", data: "2026-12-03" });
  D.concluir(feita.id, "2026-12-03");
  const viagem = prog({ frota: "F-936", atividade: "Viagem para Natal", data: "2026-12-23", responsavel: "Fulano" });
  const longa = prog({ frota: "ABC1D23", atividade: "Carregamento em Fortaleza", data: "2026-12-29", dataFim: "2027-01-02" });
  const cancelada = prog({ frota: "936", atividade: "Lavagem", data: "2026-12-24" });
  D.cancelar(cancelada.id, "não precisa");
  prog({ frota: "700", atividade: "Revisão", data: "2026-12-10" });
  prog({ frota: "936", atividade: "Em janeiro", data: "2027-01-10" });

  const m = M.criarMob(M.conferirMob({ nome: "Parque eólico", inicio: "2026-12-05" }).limpo);
  M.adicionarFrota(m.id, M.conferirFrota({ frota: "936", motorista: "Ciclano", situacao: "mobilizada", dataMobilizacao: "2026-12-12" }, m).limpo);

  const p = PL.criarPlano({ nome: "Plano 334", data: "2026-12-15" });
  PL.novaCarreta(p.id, { numero: "5", conjunto: "Prancha 4 eixos", origem: "Mossoró, RN", destino: "Natal, RN", peso: "20", frota: "936" });
  const semData = PL.criarPlano({ nome: "Plano sem data" });
  PL.novaCarreta(semData.id, { numero: "1", conjunto: "Carga seca", origem: "Mossoró, RN", destino: "Natal, RN", frota: "936" });

  const ref = "2026-12-21";
  const [de, ate] = MS.limites("2026-12");
  assert.deepEqual([de, ate], ["2026-12-01", "2026-12-31"]);
  const evs = MS.doBem(b, MS.eventos(de, ate, ref));
  assert.deepEqual(evs.map(ev => [ev.tipo, ev.de, ev.ate]), [
    ["prog", "2026-12-03", "2026-12-03"],
    ["mob", "2026-12-12", null],
    ["plano", "2026-12-15", "2026-12-15"],
    ["prog", "2026-12-23", "2026-12-23"],
    ["prog", "2026-12-29", "2027-01-02"],
  ], "a cancelada, a de janeiro e o plano sem data ficam de fora; a frota está na mobilização desde que chegou, sem data de saída");

  // o quadro do mês
  const dias = MS.dias(evs, "2026-12");
  assert.equal(dias.length, 31);
  assert.equal(dias[0].classe, "", "1º de dezembro: livre");
  assert.equal(dias[2].classe, "s-concluida");
  assert.equal(dias[10].classe, "", "a frota chega na mobilização no dia 12 (a mobilização começou no dia 5)");
  assert.equal(dias[11].classe, "e-mob");
  assert.equal(dias[14].classe, "e-plano", "o plano vence a mobilização no mesmo dia");
  assert.equal(dias[14].eventos.length, 2);
  assert.equal(dias[22].classe, "s-programada", "a viagem do dia 23");
  assert.equal(dias[30].classe, "s-programada");

  // a ficha: o que vem e o que passou
  const s = MS.separar(MS.doBem(b, MS.eventos(de, ate, ref, { semData: true })), ref);
  assert.deepEqual(s.proximas.map(ev => ev.titulo), ["Mobilização: Parque eólico", "Viagem para Natal", "Carregamento em Fortaleza"]);
  assert.deepEqual(s.passadas.map(ev => ev.titulo), ["Levar à oficina", "Plano de mobilização: Plano 334"]);
  assert.deepEqual(s.semData.map(ev => ev.titulo), ["Plano de mobilização: Plano sem data"]);
  assert.equal(MS.quando(s.proximas[0]), "desde 12/12");
  assert.equal(MS.quando(s.proximas[2]), "29/12 a 02/01");

  // o motorista: sem o do cadastro, o da mobilização
  assert.deepEqual(MS.motoristaDo(b, evs), { nome: "Ciclano", de: "Mobilização: Parque eólico" });
  assert.equal(MS.motoristaDo({ ...b, motorista: "Fulano" }, evs).nome, "Fulano");

  // o 938 está livre; a F-700 tem programação e não está no cadastro
  const mapa = MS.eventos(de, ate, ref);
  assert.equal(MS.doBem(B.acharPorFrota("938"), mapa).length, 0);
  assert.deepEqual(MS.foraDoCadastro(mapa), ["F-700"]);

  // a planilha do mês: uma linha por coisa, e o bem livre numa linha só
  const pl = MS.planilha(B.todos(), "2026-12", ref);
  assert.equal(pl.colunas[0], "Bem");
  assert.equal(pl.linhas.length, 6);
  assert.deepEqual(pl.linhas[1].slice(0, 9), ["936", "ABC1D23", "", "DAF XF FTT 530", "Ciclano", "12/12/2026", "sem data de saída",
    "Mobilização", "Parque eólico"]);
  assert.deepEqual(pl.linhas.at(-1).slice(0, 1).concat(pl.linhas.at(-1).slice(-1)), ["938", "Livre no mês"]);
});

test("a mobilização desmobilizada some depois da saída", () => {
  D.apagarTudo();
  const b = cadastrar({ bem: "617" });
  const m = M.criarMob(M.conferirMob({ nome: "Obra", inicio: "2026-11-20" }).limpo);
  M.adicionarFrota(m.id, M.conferirFrota({ frota: "617", situacao: "desmobilizada", dataMobilizacao: "2026-11-22",
    dataDesmobilizacao: "2026-12-04" }, m).limpo);
  const evs = MS.doBem(b, MS.eventos(...MS.limites("2026-12"), "2026-12-21"));
  assert.deepEqual(evs.map(ev => [ev.de, ev.ate]), [["2026-11-22", "2026-12-04"]]);
  assert.equal(MS.dias(evs, "2026-12")[4].classe, "", "dia 5: já saiu");
  assert.equal(MS.doBem(b, MS.eventos(...MS.limites("2027-01"), "2026-12-21")).length, 0);
});

test("o cadastro vai no backup e no link, e backup antigo não apaga os bens", () => {
  D.apagarTudo();
  cadastrar({ bem: "936", placa: "ABC1D23", motorista: "Fulano" });
  const copia = D.backup();
  assert.equal(JSON.parse(copia).bens.length, 1);

  D.apagarTudo();
  cadastrar({ bem: "101" });
  const r = D.restaurarBackup(copia, false);
  assert.equal(r.bensNovos, 1);
  assert.deepEqual(B.todos().map(b => b.bem), ["101", "936"]);
  assert.equal(B.acharPorFrota("936").motorista, "Fulano");

  // o mesmo bem com outro id (de outro aparelho) atualiza em vez de repetir
  const outro = JSON.parse(copia);
  outro.bens[0].id = "outro-id";
  outro.bens[0].motorista = "Beltrano";
  const r2 = D.restaurarBackup(JSON.stringify(outro), false);
  assert.equal(r2.bensAtualizados, 1);
  assert.equal(B.todos().length, 2);
  assert.equal(B.acharPorFrota("936").motorista, "Beltrano");

  // backup de antes do cadastro (sem "bens") não mexe nos bens daqui
  D.restaurarBackup(JSON.stringify({ itens: [] }), true);
  assert.equal(B.todos().length, 2);
  // e o que vem estragado fica de fora
  const ruim = B.sanear([null, { bem: "" }, { bem: "5" }, { bem: "F-5" }, "x"]);
  assert.deepEqual(ruim.bons.map(b => b.bem), ["5"]);
  assert.equal(ruim.ignorados, 4);
});
