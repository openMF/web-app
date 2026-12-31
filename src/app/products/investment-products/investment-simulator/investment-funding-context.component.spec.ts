/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { InvestmentFundingContextComponent, maskAccountNumber } from './investment-funding-context.component';
import { fundingAssessment } from './investment-simulator-validation';
import { FundingState } from './investment-simulator.models';

const english = require('../../../../assets/translations/en-US.json');
const available = (summary: Record<string, string>, status = 300): FundingState => ({
  kind: 'AVAILABLE',
  relationship: {
    clientId: 7,
    savingsAccountId: 18,
    savingsProductId: 4,
    policyVersion: 1,
    nativeStatus: status,
    active: true
  },
  account: {
    id: 18,
    clientId: 7,
    accountNo: '000000018',
    savingsProductId: 4,
    savingsProductName: 'Main',
    currency: { code: 'USD', decimalPlaces: 2 },
    status: { id: status },
    summary
  }
});

describe('InvestmentFundingContextComponent', () => {
  let fixture: ComponentFixture<InvestmentFundingContextComponent>;
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });
  function render(state: FundingState, amount: string | null = null, compact = false) {
    fixture = TestBed.createComponent(InvestmentFundingContextComponent);
    fixture.componentRef.setInput('state', state);
    fixture.componentRef.setInput('assessment', fundingAssessment(state, amount, 'USD'));
    fixture.componentRef.setInput('amount', amount);
    fixture.componentRef.setInput('currencyCode', 'USD');
    fixture.componentRef.setInput('compact', compact);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows a masked account, exact balances and the native balance semantics', () => {
    const element = render(available({ accountBalance: '9000.50', availableBalance: '8000.25' }));
    expect(element.textContent).toContain('•••• 0018');
    expect(element.textContent).not.toContain('000000018');
    expect(element.textContent).toContain('Available Balance (net of holds)');
    expect(element.textContent).toContain('8,000.25 USD');
    expect(element.textContent).toContain('9,000.50 USD');
    expect(element.textContent).toContain('It is not a verified amount available to invest.');
    expect(element.textContent).toContain('Retrieved; customer ownership verified');
    expect(element.textContent).not.toContain('Available to Invest');
  });

  it('shows the product, and the full number only where the account will be debited', () => {
    const element = render(available({ accountBalance: '9000.50' }));
    expect(element.querySelector('.funding-facts')!.textContent).toContain('Main');
    fixture.componentRef.setInput('showAccountNumber', true);
    fixture.detectChanges();
    expect(element.textContent).toContain('000000018');
    expect(element.textContent).not.toContain('••••');
  });

  it('labels a plain account balance without implying availability', () => {
    const element = render(available({ accountBalance: '9000.50' }));
    expect(element.textContent).not.toContain('Available Balance (net of holds)');
    expect(element.textContent).toContain('Account Balance');
    expect(element.textContent).toContain('Holds and restrictions are not reflected.');
  });

  it('warns about insufficient funds while keeping the quote available', () => {
    const element = render(available({ accountBalance: '5000.00' }), '10000.00');
    const assessment = element.querySelector('.funding-assessment')!;
    expect(assessment.getAttribute('role')).toBe('alert');
    expect(assessment.getAttribute('data-assessment')).toBe('INSUFFICIENT_FUNDS');
    expect(assessment.textContent).toContain('Insufficient Funds');
    expect(assessment.textContent).toContain(
      'The selected account balance is lower than the proposed investment amount.'
    );
    expect(assessment.textContent).toContain('Simulation is available without sufficient funds.');
    expect(assessment.textContent).toContain('10,000.00 USD');
    expect(assessment.textContent).toContain('5,000.00 USD');
  });

  it('distinguishes no Main Account, permission denial and retrieval failure', () => {
    expect(render({ kind: 'NO_MAIN_ACCOUNT' }).textContent).toContain('No Main Account is linked to this customer.');
    const forbidden = render({ kind: 'BALANCE_FORBIDDEN' }, '10.00');
    expect(forbidden.textContent).toContain("You do not have permission to view this customer's Main Account balance.");
    expect(forbidden.textContent).not.toContain('USD');
    const failed = render({ kind: 'UNAVAILABLE', error: 'AccountManagement.BackendError' });
    expect(failed.querySelector('[role="alert"]')!.textContent).toContain('Account balance could not be verified.');
    const retry = jest.fn();
    fixture.componentInstance.retry.subscribe(retry);
    (failed.querySelector('button') as HTMLButtonElement).click();
    expect(retry).toHaveBeenCalled();
  });

  it('flags an inactive Main Account', () => {
    const element = render(available({ accountBalance: '100000.00' }, 600), '10.00');
    expect(element.querySelector('.funding-assessment')!.textContent).toContain('The Main Account is not active.');
  });

  it('shows only the assessment in compact mode', () => {
    const element = render(available({ accountBalance: '5000.00' }), '10.00', true);
    expect(element.querySelector('h4')!.textContent).toContain('Customer Funding Context');
    expect(element.querySelector('.funding-facts')).toBeNull();
    expect(element.textContent).toContain('funding eligibility is not verified');
  });

  it('masks all but the last four characters', () => {
    expect(maskAccountNumber('000000018')).toBe('•••• 0018');
    expect(maskAccountNumber('')).toBe('');
  });
});
