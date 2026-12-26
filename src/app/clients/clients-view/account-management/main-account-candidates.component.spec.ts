/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { Subject, of, throwError } from 'rxjs';
import { AccountManagementAccess } from './account-management-access.service';
import { MainAccountCandidate, MainAccountCandidates } from './account-management.model';
import { AccountRelationshipsService } from './account-relationships.service';
import { MAIN_ACCOUNT_REASONS, MainAccountCandidatesComponent } from './main-account-candidates.component';

const eligible: MainAccountCandidate = {
  savingsAccountId: 18,
  accountNo: 'A18',
  savingsProductId: 4,
  productName: 'Synthetic savings',
  currencyCode: 'MXN',
  status: 'ACTIVE',
  accountBalance: '1000.000000',
  availableBalance: '900.500000',
  linked: false,
  linkable: true,
  requiresAdoption: false,
  linkBlockers: [],
  fundingBlockers: []
};
const refused = (id: number, ...linkBlockers: string[]): MainAccountCandidate => ({
  ...eligible,
  savingsAccountId: id,
  accountNo: 'A' + id,
  linkable: false,
  linkBlockers
});

describe('MainAccountCandidatesComponent', () => {
  let answer: MainAccountCandidates;
  let denied: Set<string>;
  let api: { candidates: jest.Mock; bind: jest.Mock };
  let closed: Subject<{ confirm?: boolean } | undefined>;
  let dialog: { open: jest.Mock };
  let dialogRef: { afterClosed: () => Subject<unknown>; close: jest.Mock };
  let fixture: ComponentFixture<MainAccountCandidatesComponent>;
  let linked: jest.Mock;
  let leave: jest.Mock;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent!.replace(/\s+/g, ' ');
  const linkButtons = () =>
    Array.from(element().querySelectorAll('button')).filter((button) =>
      button.getAttribute('aria-label')?.startsWith('Link account')
    );
  const link = (label: string) =>
    Array.from(element().querySelectorAll('a')).find((entry) => entry.textContent!.trim() === label);

  function start(accounts: MainAccountCandidate[], overrides: Partial<MainAccountCandidates> = {}) {
    answer = { clientId: 7, linkingPermitted: true, balancesPermitted: true, accounts, ...overrides };
    fixture = TestBed.createComponent(MainAccountCandidatesComponent);
    fixture.componentRef.setInput('clientId', 7);
    fixture.componentInstance.linked.subscribe(linked);
    fixture.componentInstance.leave.subscribe(leave);
    fixture.detectChanges();
  }
  function decide(confirm: boolean) {
    closed.next(confirm ? { confirm } : undefined);
    closed.complete();
    fixture.detectChanges();
  }

  beforeEach(() => {
    denied = new Set();
    linked = jest.fn();
    leave = jest.fn();
    closed = new Subject();
    dialogRef = { afterClosed: () => closed, close: jest.fn() };
    dialog = { open: jest.fn(() => dialogRef) };
    api = { candidates: jest.fn(() => of(answer)), bind: jest.fn(() => of({})) };
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: AccountManagementAccess, useValue: { has: (permission: string) => !denied.has(permission) } },
        { provide: AccountRelationshipsService, useValue: api },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', JSON.parse(readFileSync('src/assets/translations/en-US.json', 'utf8')));
    translate.use('en-US');
  });

  it('shows the facts of an eligible account and never links it without an explicit choice', () => {
    start([eligible]);
    for (const fact of [
      'A18',
      'Synthetic savings',
      'MXN',
      'Active',
      '1,000.00',
      '900.50'
    ]) expect(text()).toContain(fact);
    expect(linkButtons()).toHaveLength(1);
    expect(dialog.open).not.toHaveBeenCalled();
    expect(api.bind).not.toHaveBeenCalled();
  });

  it('names what still keeps an account from funding an investment before it is linked', () => {
    start([{ ...eligible, fundingBlockers: ['ACCOUNT_BLOCKED'] }]);
    expect(linkButtons()).toHaveLength(1);
    expect(element().querySelector('.accounts .notice')!.textContent).toContain('The account is blocked.');
  });

  it('lists every eligible account without choosing between them', () => {
    start([
      eligible,
      { ...eligible, savingsAccountId: 19, accountNo: 'A19' }
    ]);
    expect(linkButtons().map((button) => button.getAttribute('aria-label'))).toEqual([
      'Link account A18 as Main Account',
      'Link account A19 as Main Account'
    ]);
    expect(api.bind).not.toHaveBeenCalled();
  });

  it('links only after the confirmation, once, and reads the relationship again', () => {
    start([eligible]);
    linkButtons()[0].click();
    fixture.componentInstance.link(eligible);
    expect(dialog.open).toHaveBeenCalledTimes(1);
    const { dialogContext } = dialog.open.mock.calls[0][1].data;
    expect(dialogContext).toBe('Link account A18 (Synthetic savings, MXN) as the Main Account of customer 7');
    expect(api.bind).not.toHaveBeenCalled();

    answer = { ...answer, mainAccountId: 18, accounts: [{ ...eligible, linked: true, linkable: false }] };
    decide(true);
    expect(api.bind).toHaveBeenCalledTimes(1);
    expect(api.bind).toHaveBeenCalledWith(7, 18, false);
    expect(linked).toHaveBeenCalledWith(18);
    expect(text()).toContain('The Main Account was linked.');
    expect(linkButtons()).toHaveLength(0);
  });

  it('changes nothing when the confirmation is dismissed', () => {
    start([eligible]);
    linkButtons()[0].click();
    decide(false);
    expect(api.bind).not.toHaveBeenCalled();
    expect(linked).not.toHaveBeenCalled();
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('confirms that an older account will follow the rules of its product', () => {
    start([{ ...eligible, requiresAdoption: true }]);
    linkButtons()[0].click();
    expect(dialog.open.mock.calls[0][1].data.dialogContext).toContain('will follow them from now on');
    decide(true);
    expect(api.bind).toHaveBeenCalledWith(7, 18, true);
  });

  it('explains a refused link and shows the current assessment instead of retrying', () => {
    api.bind.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    start([eligible]);
    linkButtons()[0].click();
    answer = { ...answer, accounts: [refused(18, 'ACCOUNT_CLOSED')] };
    decide(true);
    expect(api.bind).toHaveBeenCalledTimes(1);
    expect(linked).not.toHaveBeenCalled();
    expect(element().querySelector('[role="alert"]')).not.toBeNull();
    expect(text()).toContain('The account is closed or was never opened.');
  });

  it.each([
    { name: 'the requested account', mainAccountId: 18, confirmed: true },
    { name: 'an account that someone else linked', mainAccountId: 19, confirmed: false }
  ])('tells the host after a lost answer that $name is linked', ({ mainAccountId, confirmed }) => {
    api.bind.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    start([eligible]);
    linkButtons()[0].click();
    answer = {
      ...answer,
      mainAccountId,
      accounts: [{ ...eligible, savingsAccountId: mainAccountId, linked: true, linkable: false }]
    };
    decide(true);
    expect(api.bind).toHaveBeenCalledTimes(1);
    expect(linked.mock.calls).toEqual([[mainAccountId]]);
    expect(text().includes('The Main Account was linked.')).toBe(confirmed);
    expect(!!element().querySelector('[role="alert"]')).toBe(!confirmed);
  });

  it('does not report a link while the relationship cannot be read again', () => {
    api.bind.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    start([eligible]);
    linkButtons()[0].click();
    api.candidates.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    decide(true);
    expect(linked).not.toHaveBeenCalled();
    expect(text()).not.toContain('The Main Account was linked.');
    expect(element().querySelector('[role="alert"]')).not.toBeNull();
  });

  it('shows eligible accounts without an action when the user may not link', () => {
    start([eligible], { linkingPermitted: false, balancesPermitted: false });
    expect(text()).toContain('You do not have permission to link a Main Account');
    expect(text()).not.toContain('900.50');
    expect(linkButtons()).toHaveLength(0);
    fixture.componentInstance.link(eligible);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('guides the user when the customer has no eligible account', () => {
    start([]);
    expect(text()).toContain('No account can be linked as Main Account');
    expect(link('Open Savings Account')!.getAttribute('href')).toBe('/clients/7/savings-accounts/create');
    link('Open Savings Account')!.click();
    expect(leave).toHaveBeenCalled();

    answer = { ...answer, accounts: [eligible] };
    Array.from(element().querySelectorAll('button'))
      .find((button) => button.textContent!.trim() === 'Check Again')!
      .click();
    fixture.detectChanges();
    expect(linkButtons()).toHaveLength(1);
  });

  it('tells a user who cannot open accounts whom to ask', () => {
    denied.add('CREATE_SAVINGSACCOUNT');
    start([]);
    expect(link('Open Savings Account')).toBeUndefined();
    expect(text()).toContain('You do not have permission to open savings accounts');
  });

  it('names the reason of every account that cannot be linked and links to its product settings', () => {
    start([
      refused(20, 'ACCOUNT_CLOSED'),
      refused(21, 'PRODUCT_NOT_CONFIGURED'),
      refused(22, 'NEW_BACKEND_REASON')
    ]);
    expect(linkButtons()).toHaveLength(0);
    expect(text()).toContain('The account is closed or was never opened.');
    expect(text()).toContain('Its product has no account rules.');
    expect(text()).toContain('The backend reported another restriction.');
    const products = Array.from(element().querySelectorAll('a')).filter((entry) =>
      entry.textContent!.includes('Review Savings Product')
    );
    expect(products.map((entry) => entry.getAttribute('href'))).toEqual(['/products/saving-products/4']);
  });

  it('explains why a linked Main Account cannot fund an investment', () => {
    start([{ ...eligible, linked: true, linkable: false, fundingBlockers: ['DEBITS_BLOCKED'] }]);
    expect(text()).toContain('Main Account A18 cannot fund an investment now');
    expect(text()).toContain('Withdrawals from the account are blocked.');
    expect(linkButtons()).toHaveLength(0);
  });

  it('does not present a failed lookup as a missing account', () => {
    api.candidates.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    start([]);
    expect(element().querySelector('[role="alert"]')).not.toBeNull();
    expect(text()).not.toContain('No account can be linked');
  });

  it('dismisses the confirmation and its write when the customer changes', () => {
    start([eligible]);
    linkButtons()[0].click();
    answer = { ...answer, clientId: 8, accounts: [] };
    fixture.componentRef.setInput('clientId', 8);
    fixture.detectChanges();
    expect(dialogRef.close).toHaveBeenCalled();
    decide(true);
    expect(api.bind).not.toHaveBeenCalled();
  });

  it('has a translated message for every reason in every language', () => {
    for (const locale of [
      'en-US',
      'es-MX',
      'es-CL',
      'ko-KO'
    ]) {
      const { AccountManagement } = JSON.parse(readFileSync(`src/assets/translations/${locale}.json`, 'utf8'));
      for (const code of [
        ...MAIN_ACCOUNT_REASONS,
        'OTHER'
      ]) expect(AccountManagement['MainReason_' + code]).toBeTruthy();
    }
  });
});
