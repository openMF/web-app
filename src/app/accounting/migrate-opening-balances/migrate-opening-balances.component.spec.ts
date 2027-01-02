/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { AccountingService } from '../accounting.service';
import { MigrateOpeningBalancesComponent } from './migrate-opening-balances.component';

describe('MigrateOpeningBalancesComponent', () => {
  const postingDate = new Date(2026, 0, 1);
  let fixture: ComponentFixture<MigrateOpeningBalancesComponent>;
  let component: MigrateOpeningBalancesComponent;
  let answer: Subject<any>;
  let accountingService: { retrieveOpeningBalances: jest.Mock; defineOpeningBalances: jest.Mock };

  beforeEach(async () => {
    accountingService = {
      retrieveOpeningBalances: jest.fn(() => (answer = new Subject())),
      defineOpeningBalances: jest.fn(() => new Subject())
    };
    await TestBed.configureTestingModule({
      imports: [
        MigrateOpeningBalancesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              offices: [
                { id: 3, name: 'North Branch' },
                { id: 4, name: 'South Branch' }
              ],
              currencies: { selectedCurrencyOptions: [{ code: 'USD', displayLabel: 'US Dollar ($)' }] }
            })
          }
        },
        { provide: AccountingService, useValue: accountingService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: SettingsService,
          useValue: { businessDate: postingDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '01 January 2026' } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: {} },
        { provide: AlertService, useValue: { alert: jest.fn() } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(MigrateOpeningBalancesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const clickRetrieve = () => {
    fixture.nativeElement.querySelector('form button').click();
    fixture.detectChanges();
  };

  const fineractAnswers = () => {
    answer.next({
      assetAccountOpeningBalances: [{ glAccountId: 1, glAccountName: 'Cash', glAccountType: { value: 'ASSET' } }],
      liabityAccountOpeningBalances: [
        { glAccountId: 2, glAccountName: 'Deposits', glAccountType: { value: 'LIABILITY' } }
      ],
      equityAccountOpeningBalances: [],
      incomeAccountOpeningBalances: [],
      expenseAccountOpeningBalances: []
    });
    fixture.detectChanges();
  };

  const debitInputs = () => fixture.nativeElement.querySelectorAll('input[formcontrolname="debit"]');

  it('shows the accounts as soon as Fineract answers', () => {
    component.openingBalancesForm.patchValue({ officeId: 3 });
    clickRetrieve();
    fineractAnswers();

    expect(debitInputs()).toHaveLength(2);
    expect(fixture.nativeElement.textContent).toContain('Deposits');
  });

  it('does not post the typed balances when another office is retrieved', () => {
    component.openingBalancesForm.patchValue({ officeId: 3 });
    clickRetrieve();
    fineractAnswers();
    component.openingBalancesForm.patchValue({ currencyCode: 'USD', transactionDate: postingDate });
    component.glAccountEntries.at(0).patchValue({ debit: 1000 });
    component.glAccountEntries.at(1).patchValue({ credit: 1000 });

    component.openingBalancesForm.patchValue({ officeId: 4 });
    clickRetrieve();

    expect(accountingService.retrieveOpeningBalances).toHaveBeenLastCalledWith(4);
    expect(accountingService.defineOpeningBalances).not.toHaveBeenCalled();
  });

  it('starts with empty rows again for the next office', () => {
    component.openingBalancesForm.patchValue({ officeId: 3 });
    clickRetrieve();
    fineractAnswers();
    component.glAccountEntries.at(0).patchValue({ debit: 1000 });
    expect(component.debitsSum).toBe(1000);

    component.openingBalancesForm.patchValue({ officeId: 4 });
    clickRetrieve();
    fineractAnswers();

    expect(debitInputs()).toHaveLength(2);
    expect(component.glAccountEntries.value).toEqual([
      { glAccountId: 1, debit: null, credit: null },
      { glAccountId: 2, debit: null, credit: null }
    ]);
    expect(component.debitsSum).toBe(0);
  });

  it('has nothing to submit while the next office is loading or after its request failed', () => {
    const submitButton = () => fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');
    component.openingBalancesForm.patchValue({ officeId: 3 });
    clickRetrieve();
    fineractAnswers();
    component.openingBalancesForm.patchValue({ currencyCode: 'USD', transactionDate: postingDate });
    component.glAccountEntries.at(0).patchValue({ debit: 1000 });
    component.glAccountEntries.at(1).patchValue({ credit: 1000 });
    expect(submitButton()).not.toBeNull();

    component.openingBalancesForm.patchValue({ officeId: 4 });
    clickRetrieve();
    expect(debitInputs()).toHaveLength(0);
    expect(submitButton()).toBeNull();

    answer.error(new Error('Fineract is down'));
    fixture.detectChanges();
    component.submit();
    expect(submitButton()).toBeNull();
    expect(accountingService.defineOpeningBalances).not.toHaveBeenCalled();
  });

  it('ignores a late answer for the office that was picked before', () => {
    component.openingBalancesForm.patchValue({ officeId: 3 });
    clickRetrieve();
    const firstAnswer = answer;
    component.openingBalancesForm.patchValue({ officeId: 4 });
    clickRetrieve();

    expect(firstAnswer.observed).toBe(false);
    fineractAnswers();
    expect(debitInputs()).toHaveLength(2);
  });

  it('asks for the office before sending the request', () => {
    clickRetrieve();

    expect(accountingService.retrieveOpeningBalances).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();
  });

  it('goes to the journal entries and says the balances wait for approval when maker-checker holds them', () => {
    const posted = new Subject<any>();
    accountingService.defineOpeningBalances.mockReturnValue(posted);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.openingBalancesForm.patchValue({ officeId: 3 });
    clickRetrieve();
    fineractAnswers();
    component.openingBalancesForm.patchValue({ currencyCode: 'USD', transactionDate: postingDate });
    component.glAccountEntries.at(0).patchValue({ debit: 1000 });
    component.glAccountEntries.at(1).patchValue({ credit: 1000 });

    component.submit();
    posted.next({ commandId: 12, rollbackTransaction: true });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/accounting/journal-entries'], undefined);
    expect(TestBed.inject(AlertService).alert).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'Pending Approval' })
    );
  });

  describe('a second submit', () => {
    const submitButton = () => fixture.nativeElement.querySelector("mat-card-actions button[color='primary']");

    beforeEach(() => {
      jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.openingBalancesForm.patchValue({ officeId: 3 });
      clickRetrieve();
      fineractAnswers();
      component.openingBalancesForm.patchValue({ currencyCode: 'USD', transactionDate: postingDate });
      component.glAccountEntries.at(0).patchValue({ debit: 1000 });
      component.glAccountEntries.at(1).patchValue({ credit: 1000 });
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    });

    it('is ignored until the first one fails', () => {
      const posted = new Subject<any>();
      accountingService.defineOpeningBalances.mockReturnValue(posted);

      submitButton().click();
      submitButton().click();
      fixture.detectChanges();
      expect(submitButton().disabled).toBe(true);

      posted.next({ transactionId: 'abc123' });
      fixture.detectChanges();
      submitButton().click();

      expect(accountingService.defineOpeningBalances).toHaveBeenCalledTimes(1);
    });

    it('sends the same balances again after a refused request', () => {
      const posted = new Subject<any>();
      accountingService.defineOpeningBalances.mockReturnValue(posted);

      submitButton().click();
      fixture.detectChanges();
      posted.error(new Error('Refused'));
      fixture.detectChanges();
      submitButton().click();

      const balances = expect.objectContaining({
        debits: [{ glAccountId: 1, amount: 1000 }],
        credits: [{ glAccountId: 2, amount: 1000 }]
      });
      expect(accountingService.defineOpeningBalances.mock.calls).toEqual([
        [balances],
        [balances]
      ]);
    });
  });

  describe('decimal opening balances', () => {
    const threeAccountsAnswer = () => {
      answer.next({
        assetAccountOpeningBalances: [
          { glAccountId: 1, glAccountName: 'Cash', glAccountType: { value: 'ASSET' } },
          { glAccountId: 2, glAccountName: 'Bank', glAccountType: { value: 'ASSET' } }
        ],
        liabityAccountOpeningBalances: [
          { glAccountId: 3, glAccountName: 'Deposits', glAccountType: { value: 'LIABILITY' } }
        ],
        equityAccountOpeningBalances: [],
        incomeAccountOpeningBalances: [],
        expenseAccountOpeningBalances: []
      });
      fixture.detectChanges();
    };

    beforeEach(() => {
      jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      component.openingBalancesForm.patchValue({ officeId: 3 });
      clickRetrieve();
      threeAccountsAnswer();
      component.openingBalancesForm.patchValue({ currencyCode: 'USD', transactionDate: postingDate });
    });

    it('accepts and submits balanced decimal entries that drift under IEEE-754 addition', () => {
      const posted = new Subject<any>();
      accountingService.defineOpeningBalances.mockReturnValue(posted);

      component.glAccountEntries.at(0).patchValue({ debit: 100.1 });
      component.glAccountEntries.at(1).patchValue({ debit: 200.2 });
      component.glAccountEntries.at(2).patchValue({ credit: 300.3 });

      expect(component.debitsSum).toBe(300.3);
      expect(component.creditsSum).toBe(300.3);
      expect(component.amountsAreOK()).toBe(true);

      component.submit();

      expect(accountingService.defineOpeningBalances).toHaveBeenCalledTimes(1);
    });

    it('rejects entries that are genuinely unbalanced by a fraction of a cent', () => {
      component.glAccountEntries.at(0).patchValue({ debit: 100.0001 });
      component.glAccountEntries.at(1).patchValue({ debit: 0 });
      component.glAccountEntries.at(2).patchValue({ credit: 100 });

      expect(component.amountsAreOK()).toBe(false);

      component.submit();

      expect(accountingService.defineOpeningBalances).not.toHaveBeenCalled();
    });

    it('handles high-precision currencies with more than two decimal places', () => {
      const posted = new Subject<any>();
      accountingService.defineOpeningBalances.mockReturnValue(posted);

      component.glAccountEntries.at(0).patchValue({ debit: 0.125 });
      component.glAccountEntries.at(1).patchValue({ debit: 0.2 });
      component.glAccountEntries.at(2).patchValue({ credit: 0.325 });

      expect(component.debitsSum).toBe(0.325);
      expect(component.creditsSum).toBe(0.325);
      expect(component.amountsAreOK()).toBe(true);

      component.submit();

      expect(accountingService.defineOpeningBalances).toHaveBeenCalledTimes(1);
    });

    it('accepts balanced entries whose scaled total exceeds Number.MAX_SAFE_INTEGER', () => {
      const posted = new Subject<any>();
      accountingService.defineOpeningBalances.mockReturnValue(posted);

      component.glAccountEntries.at(0).patchValue({ debit: 100000000 });
      component.glAccountEntries.at(1).patchValue({ debit: 0.00000001 });
      component.glAccountEntries.at(2).patchValue({ credit: 100000000.00000001 });

      expect(component.amountsAreOK()).toBe(true);

      component.submit();

      expect(accountingService.defineOpeningBalances).toHaveBeenCalledWith(
        expect.objectContaining({
          debits: [
            { glAccountId: 1, amount: 100000000 },
            { glAccountId: 2, amount: 0.00000001 }
          ],
          credits: [{ glAccountId: 3, amount: 100000000.00000001 }]
        })
      );
    });

    it('rejects imbalanced entries whose scaled total exceeds Number.MAX_SAFE_INTEGER', () => {
      component.glAccountEntries.at(0).patchValue({ debit: 100000000 });
      component.glAccountEntries.at(1).patchValue({ debit: 0.00000001 });
      component.glAccountEntries.at(2).patchValue({ credit: 100000000 });

      expect(component.amountsAreOK()).toBe(false);

      component.submit();

      expect(accountingService.defineOpeningBalances).not.toHaveBeenCalled();
    });
  });
});
