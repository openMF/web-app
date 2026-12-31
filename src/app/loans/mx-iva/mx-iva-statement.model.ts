/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Loan statement on a date from the MX IVA plugin
 * (`GET /v1/iva/calculation/loans/{loanId}/estado-cuenta?fecha=yyyy-MM-dd`), with the layout of the
 * statement of the source system: outstanding principal, the current installment and the overdue
 * balances. Money values are decimal strings in the loan currency scale; dates are ISO strings.
 */
export interface MxIvaStatement {
  loanId: number;
  accountNo?: string | null;
  externalId?: string | null;
  currencyCode: string;
  currencyDigits: number;
  fecha: string;
  fechaNegocio?: string | null;
  /** The date is after the business date: no payments after the ones recorded. */
  proyeccion: boolean;
  importeCredito: string;
  montoPorDisponer: string;
  fechaAlta?: string | null;
  fechaVencimiento?: string | null;
  proximaAmortizacion?: string | null;
  proximosIntereses?: string | null;
  numeroAmortizacion?: number | null;
  numPagosVencidos: number;
  saldoInsoluto: string;
  saldoInteresComisionesHoy: string;
  vigente: {
    pagoCapital: string;
    intereses: string;
    ivaIntereses: string;
    seguro: string;
    inicioPeriodo?: string | null;
    diasDevengados: number;
  };
  vencido: {
    saldoVencido: string;
    interesVencido: string;
    ivaInteresesVencidos: string;
    interesMoratorio: string;
    ivaMoratorios: string;
    ivaComisiones: string;
    moratorioCargado: string;
    moratorioProyectado: string;
    interesSaldoVencidoProyectado: string;
  };
  /** FECHA_FUTURA, MORATORIO_PROYECTADO, MORATORIO_SIN_PARAMETROS, IVA_NO_CONFIGURADO, PRESTAMO_LIQUIDADO. */
  avisos: string[];
  /** Header fields of the source system (plugin ADR-014b). Older plugins do not send it. */
  general?: MxIvaStatementGeneral | null;
}

/**
 * Header of the statement of the source system. `tipoConsulta`, `estatus` and `descuentoPagoOportuno` are
 * codes (NORMAL; VIGENTE, LIQUIDADO…; SI or NO); the other values are shown as they come.
 */
export interface MxIvaStatementGeneral {
  credito?: string | null;
  tipoConsulta?: string | null;
  sucursal?: string | null;
  cliente?: string | null;
  estatus?: string | null;
  tipoCredito?: string | null;
  empresa?: string | null;
  moneda?: string | null;
  modalidad?: string | null;
  descuentoPagoOportuno?: string | null;
  solicitadoAl?: string | null;
  /** No equivalent in Mifos: always empty for now. */
  fechaUsgaap?: string | null;
  saldoBanco?: string | null;
  saldoFondo?: string | null;
  fondo?: string | null;
}

/**
 * One line of the statement: a label under `mxIva.statement` and an amount, date, count, text or code. A
 * code is translated under `mxIva.statement.codes`.
 */
export interface MxIvaStatementLine {
  label: string;
  type: 'amount' | 'date' | 'count' | 'text' | 'code';
  value: string | number | null;
  isTotal?: boolean;
}

/** The statement grouped as the source system shows it. */
export interface MxIvaStatementView {
  /** Left column of the general information of the source system. */
  general: MxIvaStatementLine[];
  /** Right column of the general information: the dates and the overdue installments. */
  generalDates: MxIvaStatementLine[];
  balances: MxIvaStatementLine[];
  current: MxIvaStatementLine[];
  overdue: MxIvaStatementLine[];
}

/** Groups the statement in the order of the source system. */
export function statementView(s: MxIvaStatement): MxIvaStatementView {
  const g: MxIvaStatementGeneral = s.general ?? {};
  return {
    general: [
      { label: 'credit', type: 'text', value: g.credito ?? s.externalId ?? s.accountNo ?? null },
      { label: 'queryType', type: 'code', value: g.tipoConsulta ?? null },
      { label: 'branch', type: 'text', value: g.sucursal ?? null },
      { label: 'client', type: 'text', value: g.cliente ?? null },
      { label: 'status', type: 'code', value: g.estatus ?? null },
      { label: 'loanAmount', type: 'amount', value: s.importeCredito },
      { label: 'loanType', type: 'text', value: g.tipoCredito ?? null },
      { label: 'installmentNumber', type: 'count', value: s.numeroAmortizacion ?? null },
      { label: 'company', type: 'text', value: g.empresa ?? null },
      { label: 'currency', type: 'text', value: g.moneda ?? null },
      { label: 'modality', type: 'text', value: g.modalidad ?? null },
      { label: 'onTimePaymentDiscount', type: 'code', value: g.descuentoPagoOportuno ?? null }
    ],
    generalDates: [
      { label: 'date', type: 'date', value: s.fecha },
      { label: 'requestedAsOf', type: 'date', value: g.solicitadoAl ?? null },
      { label: 'disbursedOn', type: 'date', value: s.fechaAlta ?? null },
      { label: 'maturityDate', type: 'date', value: s.fechaVencimiento ?? null },
      { label: 'nextInstallment', type: 'date', value: s.proximaAmortizacion ?? null },
      { label: 'nextInterest', type: 'date', value: s.proximosIntereses ?? null },
      { label: 'usgaapDate', type: 'date', value: g.fechaUsgaap ?? null },
      { label: 'overdueInstallments', type: 'count', value: s.numPagosVencidos }
    ],
    balances: [
      { label: 'availableToDisburse', type: 'amount', value: s.montoPorDisponer },
      { label: 'outstandingPrincipal', type: 'amount', value: s.saldoInsoluto },
      { label: 'bankBalance', type: 'amount', value: g.saldoBanco ?? null },
      { label: 'fundBalance', type: 'amount', value: g.saldoFondo ?? null },
      { label: 'interestAndCharges', type: 'amount', value: s.saldoInteresComisionesHoy, isTotal: true }
    ],
    current: [
      { label: 'principalPayment', type: 'amount', value: s.vigente.pagoCapital },
      { label: 'interest', type: 'amount', value: s.vigente.intereses },
      { label: 'interestVat', type: 'amount', value: s.vigente.ivaIntereses },
      { label: 'insurance', type: 'amount', value: s.vigente.seguro }
    ],
    overdue: [
      { label: 'overduePrincipal', type: 'amount', value: s.vencido.saldoVencido },
      { label: 'overdueInterest', type: 'amount', value: s.vencido.interesVencido },
      { label: 'overdueInterestVat', type: 'amount', value: s.vencido.ivaInteresesVencidos },
      { label: 'lateInterest', type: 'amount', value: s.vencido.interesMoratorio },
      { label: 'lateInterestVat', type: 'amount', value: s.vencido.ivaMoratorios },
      { label: 'chargesVat', type: 'amount', value: s.vencido.ivaComisiones }
    ]
  };
}
