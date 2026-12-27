// O controle de horas extras, sem navegador: node --test testes/
// Os motoristas e as frotas daqui são inventados.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../js/horas.js";
import * as D from "../js/dados.js";
import * as F from "../js/frotas.js";
import { banco } from "../js/armazem.js";
import { gerarXlsx, lerArquivo } from "../js/excel.js";

// 21/12/2026 é segunda; 26, sábado; 27, domingo; 25, Natal (sexta)
const dia = (data, entrada, saida, extra = {}) => ({ data, motorista: "MOTORISTA UM", frota: "900", entrada, saida, intervalo: "01:00", ...extra });

test("horas: ler e escrever", () => {
  assert.equal(H.minutos("07:30"), 450);
  assert.equal(H.minutos("7h30"), 450);
  assert.equal(H.minutos("7"), 420);
  assert.equal(H.minutos("24:00"), null);
  assert.equal(H.minutos("7:5"), null);
  assert.equal(H.minutos(""), null);
  assert.equal(H.hhmm(150), "2:30");
  assert.equal(H.hhmm(0), "0:00");
  assert.equal(H.hhmm(-75), "-1:15");
  assert.equal(H.campoHora(450), "07:30");
  assert.equal(H.decimal(150), 2.5);
  assert.equal(H.decimal(20), 0.33);
});

test("feriados nacionais, com a Sexta-feira Santa", () => {
  const f26 = H.nacionais(2026);
  assert.equal(f26["2026-12-25"], "Natal");
  assert.equal(f26["2026-04-03"], "Sexta-feira Santa", "Páscoa de 2026: 5 de abril");
  assert.equal(H.nacionais(2025)["2025-04-18"], "Sexta-feira Santa", "Páscoa de 2025: 20 de abril");
  assert.equal(f26["2026-11-20"], "Dia da Consciência Negra");
});

test("a conta: trabalhado, jornada, extras e percentual", () => {
  H.apagar();
  const seg = H.calcular(dia("2026-12-21", "07:00", "18:00"));
  assert.deepEqual([seg.trabalhado, seg.jornada, seg.extras, seg.percentual], [600, 480, 120, 50]);
  const sab = H.calcular(dia("2026-12-26", "07:00", "13:00", { intervalo: "" }));
  assert.deepEqual([sab.trabalhado, sab.jornada, sab.extras, sab.percentual], [360, 240, 120, 50], "sábado: 4h de jornada");
  const dom = H.calcular(dia("2026-12-27", "08:00", "12:00", { intervalo: "" }));
  assert.deepEqual([dom.jornada, dom.extras, dom.percentual, dom.domingo], [0, 240, 100, true], "domingo: tudo extra, a 100%");
  const natal = H.calcular(dia("2026-12-25", "08:00", "14:00"));
  assert.deepEqual([natal.jornada, natal.extras, natal.percentual, natal.feriado], [0, 300, 100, "Natal"]);
  const noite = H.calcular(dia("2026-12-21", "22:00", "06:00"));
  assert.deepEqual([noite.trabalhado, noite.extras, noite.abaixo], [420, 0, 60], "passa da meia-noite; faltou 1h");
  assert.equal(H.calcular(dia("2026-12-21", "07:00", "18:00", { tipo: "100" })).percentual, 100, "o lançamento pode dizer 100%");
  assert.equal(H.calcular(dia("2026-12-27", "07:00", "18:00", { tipo: "50" })).percentual, 50);
  assert.equal(H.calcular(dia("2026-12-21", "07:00", "18:00", { jornada: "06:00" })).extras, 240, "jornada do dia diferente");

  // a configuração: sábado sem jornada e um feriado da cidade
  H.mudarConfig({ jornada: [480, 480, 480, 480, 480, 0, 0], feriados: [{ data: "2026-12-22", nome: "Feriado municipal" }, { data: "x" }] });
  assert.equal(H.calcular(dia("2026-12-26", "07:00", "13:00", { intervalo: "" })).extras, 360);
  assert.equal(H.feriado("2026-12-22"), "Feriado municipal");
  assert.deepEqual(H.config().feriados, [{ data: "2026-12-22", nome: "Feriado municipal" }], "data inválida não entra");
  assert.equal(H.calcular(dia("2026-12-22", "07:00", "12:00", { intervalo: "" })).percentual, 100);
  H.apagar();
});

test("conferir o lançamento", () => {
  assert.deepEqual(Object.keys(H.conferir({}).erros).sort(), ["data", "entrada", "motorista", "saida"]);
  assert.match(H.conferir(dia("2026-12-21", "25:00", "18:00")).erros.entrada, /inválida/);
  assert.match(H.conferir(dia("2026-12-21", "07:00", "07:00")).erros.saida, /mesma hora/);
  assert.match(H.conferir(dia("2026-12-21", "07:00", "07:30")).erros.intervalo, /maior/);
  assert.match(H.conferir(dia("2026-12-21", "07:00", "18:00", { intervalo: "uma hora" })).erros.intervalo, /intervalo/);
  const { limpo, erros } = H.conferir(dia("2026-12-21", "7:00", "18h", { motorista: "  MOTORISTA   UM ", tipo: "70" }));
  assert.deepEqual(erros, {});
  assert.equal(limpo.entrada, "07:00");
  assert.equal(limpo.saida, "18:00");
  assert.equal(limpo.motorista, "MOTORISTA UM");
  assert.equal(limpo.tipo, "auto", "tipo desconhecido vira automático");
});

test("lançar, filtrar, somar e o resumo por motorista", () => {
  H.apagar();
  const lanca = b => H.lancar(H.conferir(b).limpo);
  lanca(dia("2026-12-21", "07:00", "18:00"));
  lanca(dia("2026-12-27", "08:00", "12:00", { intervalo: "" }));
  lanca(dia("2026-12-22", "07:00", "17:00", { motorista: "MOTORISTA DOIS", frota: "901" }));
  const outro = lanca(dia("2026-11-30", "07:00", "20:00"));
  assert.equal(H.lancamentos()[0].data, "2026-11-30", "em ordem de data");
  assert.equal(H.filtrar({ mes: "2026-12" }).length, 3);
  assert.equal(H.filtrar({ mes: "2026-12", motorista: "MOTORISTA DOIS" }).length, 1);
  assert.equal(H.filtrar({ de: "2026-11-01", ate: "2026-12-21" }).length, 2);
  const t = H.totais(H.filtrar({ mes: "2026-12" }));
  assert.deepEqual([t.extras50, t.extras100, t.extras, t.motoristas], [120 + 60, 240, 420, 2]);
  const r = H.resumo(H.filtrar({ mes: "2026-12" }));
  assert.deepEqual(r.map(x => [x.motorista, x.dias, x.extras, x.frotas.join()]), [["MOTORISTA UM", 2, 360, "900"], ["MOTORISTA DOIS", 1, 60, "901"]]);

  H.editar(outro.id, { ...H.conferir(dia("2026-12-28", "07:00", "16:00")).limpo });
  assert.equal(H.lancamentos().at(-1).id, outro.id, "editar reordena");
  const saiu = H.excluir(outro.id);
  assert.equal(H.lancamentos().length, 3);
  H.devolver(saiu);
  assert.equal(H.lancamentos().length, 4);
  H.apagar();
});

test("Excel: lançamentos e resumo em duas abas, horas como duração", async () => {
  H.apagar();
  H.lancar(H.conferir(dia("2026-12-21", "07:00", "18:00", { obs: "viagem a Natal" })).limpo);
  H.lancar(H.conferir(dia("2026-12-25", "08:00", "14:00")).limpo);
  const lista = H.filtrar({ mes: "2026-12" });
  const lan = H.abaLancamentos(lista), res = H.abaResumo(lista);
  assert.equal(lan.linhas.length, 3, "dois dias e o total");
  assert.equal(lan.linhas[0][0], "21/12/2026");
  assert.equal(lan.linhas[0][1], "Seg");
  assert.deepEqual(lan.linhas[0][9], { minutos: 120 });
  assert.equal(lan.linhas[1][14], "Natal");
  assert.deepEqual(lan.linhas.at(-1).slice(0, 1), ["Total"]);
  assert.deepEqual(lan.linhas.at(-1)[9], { minutos: 420 });
  assert.equal(lan.linhas.at(-1)[13], 7);
  assert.deepEqual(res.linhas[0].slice(0, 3), ["MOTORISTA UM", "900", 2]);

  const bytes = await gerarXlsx({ abas: [lan, res] });
  const abas = await lerArquivo(bytes, "horas.xlsx");
  assert.deepEqual(abas.map(a => a.nome), ["Lançamentos", "Resumo por motorista"]);
  assert.equal(abas[0].linhas.length, 4, "o cabeçalho, dois dias e o total");
  assert.equal(abas[1].linhas[1][0], "MOTORISTA UM");
  H.apagar();
});

test("motoristas do homem × frota e backup das horas", () => {
  D.apagarTudo();
  F.guardar(F.daPlanilha([{ nome: "HOMEM x FROTA", linhas: [["NOME", "FUNÇÃO", "FROTA", "CARRETA 1"], ["MOTORISTA TRES", "MOTORISTA", "903", "150"]] }], "r.xlsx").relacao);
  H.lancar(H.conferir(dia("2026-12-21", "07:00", "18:00")).limpo);
  assert.deepEqual(H.motoristas(), ["MOTORISTA TRES", "MOTORISTA UM"]);
  assert.equal(H.frotaDe("motorista tres"), "903", "pelo homem × frota");
  assert.equal(H.frotaDe("MOTORISTA UM"), "900", "pelo último lançamento");

  H.mudarConfig({ feriados: [{ data: "2026-12-22", nome: "Feriado municipal" }] });
  const backup = D.backup();
  assert.equal(JSON.parse(backup).horas.lancamentos.length, 1);
  D.apagarTudo();
  assert.equal(H.lancamentos().length, 0, "apagar tudo leva as horas");
  const r = D.restaurarBackup(backup);
  assert.equal(r.horasNovas, 1);
  assert.equal(H.config().feriados[0].nome, "Feriado municipal");

  // juntar: o mesmo lançamento, mais novo no backup, atualiza
  const b = JSON.parse(backup);
  b.horas.lancamentos[0].saida = "19:00";
  b.horas.lancamentos[0].atualizadoEm = "2999-01-01T00:00:00.000Z";
  b.horas.lancamentos.push({ data: "2026-12-21", motorista: "", entrada: "07:00", saida: "18:00" });
  const r2 = D.restaurarBackup(JSON.stringify(b));
  assert.deepEqual([r2.horasNovas, r2.horasAtualizadas, r2.horasIgnoradas], [0, 1, 1]);
  assert.equal(H.lancamentos()[0].saida, "19:00");
  assert.equal(D.restaurarBackup(JSON.stringify({ itens: [], horas: { lancamentos: [] } }), true).horasNovas, 0);
  assert.equal(H.lancamentos().length, 0, "substituir troca tudo");
  assert.equal(banco.horas.config.jornada.length, 7);
  D.apagarTudo();
});
