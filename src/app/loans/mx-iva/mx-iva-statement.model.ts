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
}

/** One line of the statement: a label under `mxIva.statement` and an amount, date or count. */
export interface MxIvaStatementLine {
  label: string;
  type: 'amount' | 'date' | 'count';
  value: string | number | null;
  isTotal?: boolean;
}

/** The statement grouped as the source system shows it. */
export interface MxIvaStatementView {
  general: MxIvaStatementLine[];
  balances: MxIvaStatementLine[];
  current: MxIvaStatementLine[];
  overdue: MxIvaStatementLine[];
}

/** Groups the statement in the order of the source system. */
export function statementView(s: MxIvaStatement): MxIvaStatementView {
  return {
    general: [
      { label: 'loanAmount', type: 'amount', value: s.importeCredito },
      { label: 'disbursedOn', type: 'date', value: s.fechaAlta ?? null },
      { label: 'maturityDate', type: 'date', value: s.fechaVencimiento ?? null },
      { label: 'nextInstallment', type: 'date', value: s.proximaAmortizacion ?? null },
      { label: 'nextInterest', type: 'date', value: s.proximosIntereses ?? null },
      { label: 'installmentNumber', type: 'count', value: s.numeroAmortizacion ?? null },
      { label: 'overdueInstallments', type: 'count', value: s.numPagosVencidos }
    ],
    balances: [
      { label: 'availableToDisburse', type: 'amount', value: s.montoPorDisponer },
      { label: 'outstandingPrincipal', type: 'amount', value: s.saldoInsoluto },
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
