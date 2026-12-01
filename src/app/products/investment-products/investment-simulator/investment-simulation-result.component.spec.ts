/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePipe } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { InvestmentSimulationResultComponent } from './investment-simulation-result.component';
import {
  blockedResultFixture,
  partialResultFixture,
  simulationRequestFixture,
  simulationResultFixture
} from './investment-simulator.fixtures';
import { SimulationResult } from './investment-simulator.models';

const english = require('../../../../assets/translations/en-US.json');
const spanish = require('../../../../assets/translations/es-MX.json');
const german = require('../../../../assets/translations/de-DE.json');

describe('InvestmentSimulationResultComponent', () => {
  let fixture: ComponentFixture<InvestmentSimulationResultComponent>;
  beforeEach(() => {
    (localStorage.getItem as jest.Mock).mockImplementation((key: string) =>
      key === 'mifosXLanguage' ? JSON.stringify({ code: 'en-US' }) : null
    );
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [DatePipe]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.setTranslation('es-MX', spanish);
    translate.use('en-US');
  });
  function render(result: SimulationResult, stored = false) {
    fixture = TestBed.createComponent(InvestmentSimulationResultComponent);
    fixture.componentRef.setInput('result', result);
    fixture.componentRef.setInput('stored', stored);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const figure = (element: HTMLElement, label: string) =>
    Array.from(element.querySelectorAll('.result-figures > div'))
      .find((item) => item.querySelector('dt')?.textContent?.includes(label))
      ?.querySelector('dd')
      ?.textContent?.trim();

  it('renders backend gross figures exactly as returned', () => {
    const element = render(simulationResultFixture(simulationRequestFixture({ investmentAmount: '999999999999.99' })));
    expect(figure(element, 'Investment Principal')).toBe('999,999,999,999.99 USD');
    expect(figure(element, 'Annual Interest Rate')).toBe('7.125 %');
    expect(figure(element, 'Investment Term')).toBe('90 days');
    expect(figure(element, 'Estimated Gross Interest')).toBe('175.68 USD');
    expect(figure(element, 'Projected Maturity Value')).toBe('10,175.68 USD');
    expect(figure(element, 'Projected Maturity Date')).not.toBe('Unavailable');
    expect(element.textContent).toContain('Complete gross projection');
    expect(element.textContent).toContain(simulationResultFixture().simulationId!);
    expect(element.textContent).toContain('BE03-native-periods-v1/fixture');
  });

  it('formats rates with their exact backend precision in the active locale', () => {
    const base = simulationResultFixture();
    const precise: SimulationResult = {
      ...base,
      cycles: base.cycles.map((cycle) => ({
        ...cycle,
        rateSelection: { ...cycle.rateSelection!, annualRatePercent: '7.125000' }
      }))
    };
    expect(figure(render(precise), 'Annual Interest Rate')).toBe('7.125000 %');
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de-DE', german);
    translate.use('de-DE');
    expect(render(precise).querySelector('.result-figures')!.textContent).toContain('7,125000 %');
  });

  it('formats projected amounts beyond the 13-digit request input limit exactly', () => {
    const result = simulationResultFixture(undefined, { projectedMaturityValue: '12345678901234567.89' });
    expect(figure(render(result), 'Projected Maturity Value')).toBe('12,345,678,901,234,567.89 USD');
  });

  it('hides the payment schedule of a cycle without payments while keeping its accruals', () => {
    const base = simulationResultFixture();
    const element = render({
      ...base,
      cycles: base.cycles.map((cycle) => ({
        ...cycle,
        paymentSchedule: [] as SimulationResult['cycles'][number]['paymentSchedule']
      }))
    });
    expect(element.textContent).not.toContain('Payment Schedule');
    expect(element.textContent).toContain('Interest Accrual Periods');
  });

  it('states the gross, tax-excluded and non-binding nature of every result', () => {
    const element = render(simulationResultFixture());
    const flags = Array.from(element.querySelectorAll('.estimate-flags li')).map((item) => item.textContent?.trim());
    expect(flags).toEqual([
      'Gross Estimate',
      'Taxes Not Included',
      'Non-Binding Estimate'
    ]);
    const note = element.querySelector('.disclaimer')!;
    expect(note.getAttribute('role')).toBe('note');
    expect(note.textContent).toContain(
      'This simulation is an estimate of gross returns only. Final taxes, fees, applicable rates, and contractual conditions may affect the amount received.'
    );
    expect(note.textContent).toContain('no funds are reserved or transferred');
    expect(element.textContent).not.toMatch(/Guaranteed Return|Approved Investment|Confirmed Deposit|Net Profit/i);
    expect(element.textContent).toContain('Funds not checked (quote only)');
  });

  it('shows missing values as unavailable, never as zero', () => {
    const element = render(blockedResultFixture(simulationRequestFixture()));
    expect(figure(element, 'Estimated Gross Interest')).toBe('Unavailable');
    expect(figure(element, 'Projected Maturity Value')).toBe('Unavailable');
    expect(figure(element, 'Projected Maturity Date')).toBe('Unavailable');
    expect(figure(element, 'Annual Interest Rate')).toBe('Unavailable');
    expect(element.textContent).toContain('Calculation blocked: no projected values are available.');
    expect(element.textContent).toContain('No rate is published for the requested date.');
  });

  it('renders the projected payment and accrual schedules returned by the backend', () => {
    const element = render(simulationResultFixture());
    const tables = element.querySelectorAll('table');
    expect(tables.length).toBe(2);
    const headers = Array.from(tables[0].querySelectorAll('th[scope="col"]')).map((cell) => cell.textContent?.trim());
    expect(headers).toEqual([
      'Payment',
      'Expected Payment Date',
      'Interest Payout',
      'Capitalized Interest',
      'Principal Returned',
      'Status'
    ]);
    expect(tables[0].querySelectorAll('tbody tr').length).toBe(1);
    expect(tables[0].textContent).toContain('Projected — no settlement');
    expect(tables[0].textContent).toContain('10,000.00 USD');
    expect(tables[1].querySelectorAll('tbody tr').length).toBe(2);
    expect(tables[1].textContent).toContain('152.26 USD');
    const region = element.querySelector('.investment-scroll')!;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('tabindex')).toBe('0');
  });

  it('shows partial reinvestment projections without inventing future rates or totals', () => {
    const request = simulationRequestFixture({ automaticReinvestment: true, requestedReinvestmentCount: 1 });
    const element = render(partialResultFixture(request));
    expect(element.textContent).toContain('Partial projection: some cycles could not be priced');
    expect(figure(element, 'Estimated Gross Interest')).toBe('Unavailable');
    const cycles = element.querySelector('table')!;
    const rows = cycles.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('7.125 %');
    expect(rows[1].textContent).toContain('Future rate unavailable');
    expect(rows[1].textContent).toContain('Calculation blocked');
    expect(rows[1].textContent).toContain('no rate is explicitly published for this renewal');
    expect(rows[1].textContent).not.toContain('10,175.68');
  });

  it('labels a stored quotation as shown exactly as calculated', () => {
    const element = render(simulationResultFixture(), true);
    expect(element.querySelector('h3')!.textContent?.trim()).toBe('Stored Quotation');
    expect(element.textContent).toContain('It is not recalculated with current rates.');
  });

  it('exposes a focusable heading for completion focus management', () => {
    const element = render(simulationResultFixture());
    const heading = element.querySelector('h3')!;
    expect(heading.getAttribute('tabindex')).toBe('-1');
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(heading);
    expect(element.querySelector('section')!.getAttribute('aria-labelledby')).toBe(heading.id);
  });

  it('renders translated labels for the active locale', () => {
    TestBed.inject(TranslateService).use('es-MX');
    const element = render(simulationResultFixture());
    expect(element.textContent).toContain('Interés bruto estimado');
    expect(element.textContent).toContain('Impuestos no incluidos');
    expect(element.textContent).toContain('Proyección bruta completa');
  });
});
