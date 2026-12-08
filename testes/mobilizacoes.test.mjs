// As contas das mobilizações, sem navegador: node --test testes/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../js/dados.js";
import * as M from "../js/mobilizacoes.js";

const mob = (campos = {}) => {
  const { limpo, erros } = M.conferirMob({ nome: "Contrato Petrobras", local: "Alto do Rodrigues", inicio: "2026-10-20", ...campos });
  assert.deepEqual(erros, {});
  return M.criarMob(limpo);
};
const frota = (m, campos = {}) => {
  const { limpo, erros } = M.conferirFrota({ frota: "617", ...campos }, m);
  assert.deepEqual(erros, {});
  return M.adicionarFrota(m.id, limpo);
};

test("conferir a mobilização: nome obrigatório e datas em ordem", () => {
  assert.ok(M.conferirMob({ nome: "  " }).erros.nome);
  assert.ok(M.conferirMob({ nome: "x", inicio: "2026-10-20", fimPrevisto: "2026-10-19" }).erros.fimPrevisto);
  assert.deepEqual(M.conferirMob({ nome: "x", fimPrevisto: "2026-10-19" }).erros, {}, "fim sem início vale");
});

test("origem, destino e o KM como for digitado", () => {
  assert.equal(M.lerKm(""), "");
  assert.equal(M.lerKm("278"), 278);
  assert.equal(M.lerKm("278,5"), 278.5);
  assert.equal(M.lerKm("1.234 km"), 1234);
  assert.equal(M.lerKm("1.234,56"), 1234.6);
  assert.equal(M.lerKm(87.66), 87.7);
  assert.ok(Number.isNaN(M.lerKm("longe")));

  const ok = M.conferirMob({ nome: "x", origem: " Mossoró,  RN ", destino: "Natal, RN", km: "278", kmAuto: true });
  assert.deepEqual(ok.erros, {});
  assert.equal(ok.limpo.origem, "Mossoró, RN");
  assert.equal(ok.limpo.km, 278);
  assert.equal(ok.limpo.kmAuto, true);
  assert.equal(M.conferirMob({ nome: "x", km: "", kmAuto: true }).limpo.kmAuto, false, "sem KM não é calculado");
  assert.ok(M.conferirMob({ nome: "x", km: "muito" }).erros.km);
  assert.ok(M.conferirMob({ nome: "x", km: "-5" }).erros.km);

  // as datas do deslocamento são de cada frota, em ordem
  const desloc = M.conferirFrota({ frota: "1", deslocInicio: "2026-11-27", deslocFim: "2026-11-29" });
  assert.deepEqual(desloc.erros, {});
  assert.equal(desloc.limpo.deslocFim, "2026-11-29");
  assert.match(M.conferirFrota({ frota: "1", deslocInicio: "2026-11-27", deslocFim: "2026-11-26" }).erros.deslocFim, /fim do deslocamento/);
  assert.equal(M.conferirMob({ nome: "x", deslocInicio: "2026-11-27" }).limpo.deslocInicio, undefined, "a mobilização não tem mais");

  // mudar a rota fica no histórico
  D.apagarTudo();
  const m = mob();
  M.editarMob(m.id, M.conferirMob({ ...m, origem: "Mossoró, RN", destino: "Natal, RN", km: 278, kmAuto: true }).limpo);
  assert.equal(m.historico.at(-1).texto, "Editada: origem, destino, KM");
  const f = frota(m, { frota: "617" });
  M.editarFrota(m.id, f.id, M.conferirFrota({ ...f, deslocInicio: "2026-11-27", deslocFim: "2026-11-28" }).limpo);
  assert.equal(m.historico.at(-1).texto, "F-617 editada: início do deslocamento, fim previsto do deslocamento");
  assert.ok(M.casaBusca(m, "natal"));
});

test("conferir a frota: frota, carga, tipo e as datas que cada situação pede", () => {
  D.apagarTudo();
  const m = mob();
  const ok = M.conferirFrota({ frota: " 617 ", carga: "  Transformador   40t ", tipo: "Prancha 04 eixos", motorista: " Zé  Carlos " }, m);
  assert.deepEqual(ok.erros, {});
  assert.equal(ok.limpo.frota, "F-617");
  assert.equal(ok.limpo.carga, "Transformador 40t");
  assert.equal(ok.limpo.motorista, "Zé Carlos");
  assert.equal(ok.limpo.situacao, "aguardando");
  assert.deepEqual(M.conferirFrota({ frota: "1", carga: 'ab12 / tubos de 6"' }).erros, {}, "carga é texto livre");
  assert.equal(M.conferirFrota({ frota: "1", carga: 'ab12 / tubos de 6"' }).limpo.carga, 'ab12 / tubos de 6"', "do jeito que foi escrita");
  assert.equal(M.conferirFrota({ frota: "1", placa: "ABC1D23" }).limpo.carga, "ABC1D23", "backup antigo: a placa vira carga");
  assert.equal(M.conferirFrota({ frota: "1", tipo: " Carreta " }).limpo.tipo, "Carreta", "tipo que saiu da lista continua");
  assert.ok(!M.TIPOS.includes("Carreta") && M.TIPOS.includes("Linha de eixo"));
  assert.ok(M.conferirFrota({ frota: "" }).erros.frota);
  assert.ok(M.conferirFrota({ frota: "1", situacao: "mobilizada" }).erros.dataMobilizacao);
  const desm = M.conferirFrota({ frota: "1", situacao: "desmobilizada", dataMobilizacao: "2026-10-20" }).erros;
  assert.ok(desm.dataDesmobilizacao && !desm.dataMobilizacao);
  assert.ok(M.conferirFrota({ frota: "1", dataMobilizacao: "2026-10-20", dataDesmobilizacao: "2026-10-19" }).erros.dataDesmobilizacao);
});

test("a mesma frota não entra duas vezes na mesma mobilização", () => {
  D.apagarTudo();
  const m = mob();
  const f = frota(m);
  assert.match(M.conferirFrota({ frota: "F-617" }, m).erros.frota, /já está nesta mobilização/);
  assert.deepEqual(M.conferirFrota({ frota: "F-617" }, m, f.id).erros, {}, "editando ela mesma vale");
});

test("situação da mobilização sai das frotas", () => {
  D.apagarTudo();
  const m = mob();
  assert.equal(M.situacaoMob(m), "vazia");
  const a = frota(m, { frota: "617" });
  const b = frota(m, { frota: "620" });
  assert.equal(M.situacaoMob(m), "planejada");
  M.editarFrota(m.id, a.id, M.conferirFrota({ ...a, situacao: "mobilizando" }).limpo);
  assert.equal(M.situacaoMob(m), "mobilizando");
  M.editarFrota(m.id, a.id, M.conferirFrota({ ...a, situacao: "mobilizada", dataMobilizacao: "2026-10-21" }).limpo);
  assert.equal(M.situacaoMob(m), "ativa");
  assert.deepEqual(M.contas(m), { mobilizada: 1, aguardando: 1 });
  for (const f of [a, b]) {
    M.editarFrota(m.id, f.id, M.conferirFrota({ ...f, situacao: "desmobilizada", dataMobilizacao: "2026-10-21", dataDesmobilizacao: "2026-11-30" }).limpo);
  }
  assert.equal(M.situacaoMob(m), "encerrada");
});

test("atrasada: passou do dia previsto e não chegou", () => {
  const f = { situacao: "aguardando", dataMobilizacao: "2026-10-20" };
  assert.ok(!M.atrasada(f, "2026-10-20"));
  assert.ok(M.atrasada(f, "2026-10-21"));
  assert.ok(M.atrasada({ ...f, situacao: "mobilizando" }, "2026-10-21"));
  assert.ok(!M.atrasada({ ...f, situacao: "mobilizada" }, "2026-10-21"));
  assert.ok(!M.atrasada({ situacao: "aguardando", dataMobilizacao: "" }, "2026-10-21"), "sem data, sem atraso");
});

test("histórico: adicionar, trocar de situação, editar e remover", () => {
  D.apagarTudo();
  const m = mob();
  const f = frota(m, { carga: "Tubos" });
  M.editarFrota(m.id, f.id, M.conferirFrota({ ...f, situacao: "mobilizada", dataMobilizacao: "2026-10-22" }).limpo);
  M.editarFrota(m.id, f.id, M.conferirFrota({ ...f, motorista: "Zé" }).limpo);
  const guardada = M.removerFrota(m.id, f.id);
  assert.equal(m.frotas.length, 0);
  M.devolverFrota(guardada);
  assert.equal(m.frotas[0].id, f.id);
  assert.deepEqual(m.historico.map(h => h.texto), [
    "Mobilização criada",
    "F-617 adicionada — aguardando",
    "F-617: aguardando → mobilizada em 22/10",
    "F-617 editada: motorista",
    "F-617 removida",
    "F-617 voltou (remoção desfeita)",
  ]);
});

test("frota em outra mobilização e o tipo já conhecido", () => {
  D.apagarTudo();
  const a = mob({ nome: "Contrato A" });
  const b = mob({ nome: "Contrato B" });
  const f = frota(a, { carga: "Tubos", tipo: "Cavalo mecânico" });
  assert.equal(M.emOutra("F-617", b.id).m.id, a.id);
  assert.equal(M.emOutra("F-617", a.id), null, "na própria não conta");
  assert.deepEqual(M.conhecida("F-617"), { tipo: "Cavalo mecânico" });
  M.editarFrota(a.id, f.id, M.conferirFrota({ ...f, situacao: "desmobilizada", dataMobilizacao: "2026-10-20", dataDesmobilizacao: "2026-10-25" }).limpo);
  assert.equal(M.emOutra("F-617", b.id), null, "desmobilizada está livre");
});

test("excluir a mobilização e desfazer", () => {
  D.apagarTudo();
  const a = mob({ nome: "A" }), b = mob({ nome: "B" });
  frota(a);
  const guardada = M.excluirMob(a.id);
  assert.deepEqual(M.todas().map(m => m.nome), ["B"]);
  M.devolverMob(guardada);
  assert.deepEqual(M.todas().map(m => m.nome), ["A", "B"]);
  assert.equal(M.porId(a.id).frotas.length, 1);
  assert.ok(b);
});

test("backup leva as mobilizações; backup antigo não mexe nelas", () => {
  D.apagarTudo();
  const m = mob();
  frota(m, { carga: "Transformador" });
  const copia = D.backup();

  D.apagarTudo();
  const r = D.restaurarBackup(copia);
  assert.equal(r.mobNovas, 1);
  assert.equal(M.todas()[0].frotas[0].carga, "Transformador");
  assert.equal(M.todas()[0].historico.length, 2);
  assert.equal(D.restaurarBackup(copia).mobAtualizadas, 1);

  // um backup de antes das mobilizações, mesmo substituindo, deixa elas como estão
  D.restaurarBackup(JSON.stringify({ itens: [] }), true);
  assert.equal(M.todas().length, 1);

  // o que não passa na conferência fica de fora
  const ruim = JSON.stringify({ itens: [], mobilizacoes: [{ nome: "" }, { nome: "Boa", frotas: [{ frota: "" }, { frota: "9", dataMobilizacao: "ontem" }, { frota: "10" }] }] });
  const r2 = D.restaurarBackup(ruim, true);
  assert.equal(r2.mobIgnoradas, 1);
  assert.equal(M.todas().length, 1);
  assert.deepEqual(M.todas()[0].frotas.map(f => f.frota), ["F-10"]);
});

test("a frota guardada com placa passa a ter carga", () => {
  const m = M.atualizar({ id: "a", nome: "x", frotas: [{ frota: "F-1", placa: "ABC1D23" }, { frota: "F-2", carga: "Tubos" }] });
  assert.deepEqual(m.frotas, [{ frota: "F-1", carga: "ABC1D23" }, { frota: "F-2", carga: "Tubos" }]);
});

test("carregar ignora mobilização ilegível", () => {
  assert.ok(M.legivel({ id: "a", nome: "x", frotas: [] }));
  assert.ok(!M.legivel({ id: "a", nome: "x" }));
  assert.ok(!M.legivel(null));
});

test("planilha das mobilizações: uma linha por frota", () => {
  D.apagarTudo();
  const m = mob({ nome: "Contrato; com ponto e vírgula", tipoMob: "Transferência", projeto: "CapEx", origem: "Mossoró, RN", destino: "Alto do Rodrigues, RN", km: "87,5" });
  frota(m, { frota: "617", carga: "Transformador 40t", tipo: "Prancha 06 eixos com dolly", motorista: "Zé", dataMobilizacao: "2026-10-20",
    deslocInicio: "2026-10-19", deslocFim: "2026-10-20" });
  frota(m, { frota: "620", origem: "Natal, RN", km: "300" });
  mob({ nome: "Vazia" });
  const linhas = M.planilha(M.todas(), "2026-10-25").split("\r\n");
  assert.ok(linhas[0].startsWith("﻿Mobilização;Tipo de mobilização;Projeto;Local;Origem;Destino;KM;Início da mobilização;Fim previsto da mobilização;Situação da mobilização;Frota;Carga;Tipo;Motorista;Situação da frota;Início do deslocamento;Fim previsto do deslocamento;Origem do deslocamento;Destino do deslocamento;KM do deslocamento;Mobilização da frota;"));
  assert.equal(linhas.length, 4);
  assert.equal(linhas[1], '"Contrato; com ponto e vírgula";Transferência;CapEx;Alto do Rodrigues;Mossoró, RN;Alto do Rodrigues, RN;87,5;20/10/2026;;Planejada;F-617;Transformador 40t;Prancha 06 eixos com dolly;Zé;Aguardando;19/10/2026;20/10/2026;Mossoró, RN;Alto do Rodrigues, RN;87,5;20/10/2026;;Sim');
  assert.ok(linhas[2].includes(";Natal, RN;Alto do Rodrigues, RN;300;"), "a frota com origem própria");
  assert.equal(linhas[3], "Vazia;;;Alto do Rodrigues;;;;20/10/2026;;Sem frotas;;;;;;;;;;;;;");
});

test("o mês de cada mobilização: qualquer data dela conta", () => {
  D.apagarTudo();
  const nov = mob({ nome: "Só novembro", inicio: "2026-11-05" });
  const atravessa = mob({ nome: "Nov a jan", inicio: "2026-11-27" });
  frota(atravessa, { frota: "617", situacao: "desmobilizada", deslocInicio: "2026-11-30", deslocFim: "2026-12-02",
    dataMobilizacao: "2026-12-01", dataDesmobilizacao: "2027-01-10" });
  const semData = M.criarMob(M.conferirMob({ nome: "Sem data" }).limpo);
  semData.criadaEm = "2026-10-15T12:00:00Z";

  assert.deepEqual(M.periodoTotal(atravessa), ["2026-11-27", "2027-01-10"]);
  assert.deepEqual(M.periodoTotal(semData), ["2026-10-15", "2026-10-15"], "sem data: o dia em que foi criada");
  assert.ok(M.noMes(nov, "2026-11") && !M.noMes(nov, "2026-12"));
  assert.ok(M.noMes(atravessa, "2026-11") && M.noMes(atravessa, "2026-12") && M.noMes(atravessa, "2027-01"));
  assert.ok(!M.noMes(atravessa, "2027-02"));
  assert.deepEqual(M.meses(M.todas()), [["2027-01", 1], ["2026-12", 1], ["2026-11", 2], ["2026-10", 1]]);
});

test("as datas do deslocamento que eram da mobilização passam para as frotas", () => {
  const guardada = { id: "m", nome: "CapEx", deslocInicio: "2026-11-23", deslocFim: "2026-12-09", frotas: [
    { id: "a", frota: "623/485" },
    { id: "b", frota: "F-1137", deslocInicio: "2026-11-25", deslocFim: "2026-11-30" },
  ] };
  const m = M.atualizar(guardada);
  assert.equal(m.deslocInicio, undefined);
  assert.deepEqual([m.frotas[0].deslocInicio, m.frotas[0].deslocFim], ["2026-11-23", "2026-12-09"]);
  assert.deepEqual([m.frotas[1].deslocInicio, m.frotas[1].deslocFim], ["2026-11-25", "2026-11-30"], "a que já tinha as suas fica com elas");

  // num backup antigo, o mesmo
  D.apagarTudo();
  const r = D.restaurarBackup(JSON.stringify({ itens: [], mobilizacoes: [{ id: "x", nome: "Antiga", deslocInicio: "2026-11-23",
    deslocFim: "2026-12-09", frotas: [{ id: "f", frota: "617" }] }] }));
  assert.equal(r.mobNovas, 1);
  const volta = M.porId("x");
  assert.equal(volta.deslocInicio, undefined);
  assert.deepEqual([volta.frotas[0].deslocInicio, volta.frotas[0].deslocFim], ["2026-11-23", "2026-12-09"]);
});

test("projeto: texto livre, na busca, no histórico e nas sugestões", () => {
  D.apagarTudo();
  const a = mob({ nome: "Frota 384", projeto: "  Ampliação   da subestação " });
  assert.equal(a.projeto, "Ampliação da subestação");
  mob({ nome: "Frota 1137", projeto: "CapEx" });
  mob({ nome: "Frota 700", projeto: "CapEx" });
  assert.deepEqual(M.projetos(), ["CapEx", "Ampliação da subestação"], "os mais usados primeiro");
  assert.ok(M.casaBusca(a, "subestacao"));
  M.editarMob(a.id, M.conferirMob({ ...a, projeto: "CapEx" }).limpo);
  assert.equal(a.historico.at(-1).texto, "Editada: projeto");
});

test("tipo de mobilização: texto livre, sugestões, busca e histórico", () => {
  D.apagarTudo();
  const a = mob({ nome: "Frota 384", tipoMob: " Transferência " });
  mob({ nome: "Frota 700", tipoMob: "Mobilização" });
  mob({ nome: "Frota 701", tipoMob: "Mobilização" });
  assert.equal(a.tipoMob, "Transferência");
  assert.deepEqual(M.tiposMob(), ["Mobilização", "Transferência"]);
  assert.ok(M.casaBusca(a, "transferencia"));
  M.editarMob(a.id, M.conferirMob({ ...a, tipoMob: "Desmobilização" }).limpo);
  assert.equal(a.historico.at(-1).texto, "Editada: tipo de mobilização");
});

test("a rota da frota: a dela ou a da mobilização, e a soma do KM", () => {
  D.apagarTudo();
  const m = mob({ nome: "Frota 365 - 09.12", origem: "João Câmara/RN", destino: "São Miguel do Gostoso/RN", km: 75 });
  assert.equal(M.kmTotal(m), 75, "sem frotas, o KM da mobilização");
  const a = frota(m, { frota: "326/696" });
  const b = frota(m, { frota: "614/691" });
  assert.deepEqual(M.rotaDaFrota(m, a), { origem: "João Câmara/RN", destino: "São Miguel do Gostoso/RN", km: 75, propria: false });
  assert.equal(M.kmTotal(m), 150, "duas frotas na rota da mobilização");
  // uma frota que sai de outra base, com o KM dela
  M.editarFrota(m.id, b.id, M.conferirFrota({ ...b, origem: "Mossoró/RN", km: 280, kmAuto: true }).limpo);
  assert.deepEqual(M.rotaDaFrota(m, b), { origem: "Mossoró/RN", destino: "São Miguel do Gostoso/RN", km: 280, propria: true });
  assert.equal(M.kmTotal(m), 355);
  assert.equal(m.historico.at(-1).texto, "614/691 editada: origem do deslocamento, KM do deslocamento");
  // origem própria sem KM: não herda o da mobilização (é outro caminho)
  M.editarFrota(m.id, b.id, M.conferirFrota({ ...b, km: "" }).limpo);
  assert.equal(M.rotaDaFrota(m, b).km, null);
  assert.equal(M.kmTotal(m), 75);
  // o KM digitado na frota, mesmo na rota da mobilização, vale
  M.editarFrota(m.id, a.id, M.conferirFrota({ ...a, km: "80" }).limpo);
  assert.equal(M.rotaDaFrota(m, a).km, 80);
  assert.ok(M.conferirFrota({ frota: "1", km: "longe" }).erros.km);
  assert.ok(M.casaBusca(m, "mossoro"), "a origem da frota entra na busca");
});
