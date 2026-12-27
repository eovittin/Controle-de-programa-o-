// O que a tela está mostrando agora (vista, mês, dia escolhido, filtros), e
// o jeito de pedir para ela se redesenhar. Fica num lugar só para as telas e
// as caixas não precisarem se conhecer.

import { hoje, inicioDaSemana } from "./util.js";

const h = hoje();
export const ui = {
  vista: "agenda",
  mes: h.slice(0, 7),         // o mês da Agenda
  dia: h,                     // o dia tocado na Agenda
  semana: inicioDaSemana(h),  // a segunda-feira da Semana
  busca: "",
  categoria: "",
  periodo: "mes",             // Lista
  filtro: "todas",            // Agenda, Semana e Lista: a situação (comum.js: SITUACOES)
  filtroMob: "abertas",       // Mobilizações
  mesMob: "",                 // Mobilizações: "2026-11", ou "" para todos os meses
  buscaKm: "",                // Controle de KM vazio
  kmFrota: "",                // Controle de KM vazio: o filtro de frota ("F-617")
  kmMes: "",                  // Controle de KM vazio: o filtro de mês ("2026-11")
  kmTipo: "",                 // Controle de KM vazio: o filtro do tipo do conjunto
  kmLimite: 300,              // Controle de KM vazio: quantas linhas aparecem
  kmAba: "controle",          // Controle de KM vazio: controle, calculadora ou precos
  calc: {},                   // a Calculadora de KM: origem, destino, km, dias, tipo
  plano: "",                  // Plano de mobilização: o id do plano na tela
  buscaPlano: "",             // Plano de mobilização: a busca nas carretas
  rotaPlano: "",              // Plano de mobilização: a rota (a chave; vazio, todas)
  filtroPlano: "todas",       // Plano de mobilização: a situação (planos.js: FILTROS)
  mesBens: h.slice(0, 7),     // Programação mensal: o mês
  buscaBens: "",              // Programação mensal: a busca
  filtroBens: "todos",        // Programação mensal: todos, ocupados, livres ou sem motorista
  abaFrotas: 0,               // Relação de frotas: a aba da planilha na tela
  buscaFrotas: "",            // Relação de frotas: a busca
  filtroFrotas: "todos",      // Relação de frotas: o filtro (frotas.js: filtros)
  editarFrotas: false,        // Relação de frotas: a tabela em edição (cada célula vira campo)
  dispTudo: false,            // Relação de frotas: os disponíveis, a lista inteira (senão, os primeiros)
  horasAba: "lancar",         // Controle de horas extras: lancar, resumo ou exportar
  horasMes: h.slice(0, 7),    // Controle de horas extras: o mês
  horasMotorista: "",         // Controle de horas extras: o motorista (vazio, todos)
  horasBusca: "",             // Controle de horas extras: a busca (motorista, programação, operação)
};

let tudo = () => {}, corpo = () => {};
export function aoRedesenhar(fnTudo, fnCorpo) { tudo = fnTudo; corpo = fnCorpo; }
/** A tela inteira (troca de mês, de vista…). */
export const redesenhar = () => tudo();
/** Só o conteúdo, sem a barra de filtros — para a busca não perder o foco. */
export const redesenharCorpo = () => corpo();
