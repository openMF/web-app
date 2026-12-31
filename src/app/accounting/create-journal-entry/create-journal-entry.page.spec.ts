/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { AccountingService } from '../accounting.service';
import { CreateJournalEntryComponent } from './create-journal-entry.component';
import { emptyLine } from './journal-lines';

const ACCOUNTS = [
  { id: 2, name: 'Deposits', glCode: '20100', type: { id: 2, value: 'LIABILITY' } },
  { id: 1, name: 'Cash', glCode: '10100', type: { id: 1, value: 'ASSET' } },
  { id: 5, name: 'Salaries', glCode: '50100', type: { id: 5, value: 'EXPENSE' } }
];
const RULES = [
  { id: 9, name: 'Salary Payment', officeId: 3, debitAccounts: [ACCOUNTS[2]], creditAccounts: [ACCOUNTS[1]] },
  { id: 10, name: 'Any', debitAccounts: ACCOUNTS, creditAccounts: [ACCOUNTS[1]] }
];

describe('Create Journal Entry page', () => {
  let fixture: ComponentFixture<CreateJournalEntryComponent>;
  let accountingService: { [method: string]: jest.Mock<(...args: any[]) => any> };
  let dialog: { open: jest.Mock<(...args: any[]) => any> };
  let permissions: string[];

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    accountingService = {
      getAccountingRules: jest.fn(() => of(RULES)),
      getAccountingClosures: jest.fn(() => of([{ officeId: 3, closingDate: '2026-11-30' }])),
      createJournalEntry: jest.fn(() => of({ transactionId: 'abc' }))
    };
    dialog = { open: jest.fn() };
  });

  function render() {
    TestBed.configureTestingModule({
      imports: [
        CreateJournalEntryComponent,
        MatNativeDateModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              offices: [
                { id: 1, name: 'Head Office' },
                { id: 3, name: 'Branch' }
              ],
              currencies: { selectedCurrencyOptions: [{ code: 'USD', displayLabel: 'US Dollar', decimalPlaces: 2 }] },
              paymentTypes: [{ id: 4, name: 'Cash' }],
              glAccounts: ACCOUNTS,
              globalConfig: { enabled: false }
            })
          }
        },
        { provide: AccountingService, useValue: accountingService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: MatDialog, useValue: dialog },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: PopoverService, useValue: {} },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 29),
            dateFormat: 'dd MMMM yyyy',
            decimals: '2',
            language: { name: 'en-US', code: 'en' }
          }
        },
        {
          provide: Dates,
          useValue: {
            angularToMomentFormat: () => 'YYYY-MM-DD',
            getMomentLocale: () => 'en',
            formatDate: () => '15 December 2026',
            parseDate: (value: string) => new Date(`${value}T00:00:00`)
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(CreateJournalEntryComponent);
    fixture.detectChanges();
    fixture.detectChanges();
  }

  const all = <T extends HTMLElement>(selector: string): T[] =>
    Array.from(fixture.nativeElement.querySelectorAll(selector));
  const one = <T extends HTMLElement>(selector: string): T => fixture.nativeElement.querySelector(selector);
  const button = (label: string): HTMLButtonElement | undefined =>
    all<HTMLButtonElement>('button').find((element) => element.textContent?.includes(label));
  const submitButton = () => one<HTMLButtonElement>('.journal-actions button:not([type=button])');

  function type(selector: string, value: string) {
    const input = one<HTMLInputElement>(selector);
    input.dispatchEvent(new Event('focus'));
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function fillHeader(officeId = 1) {
    const form = fixture.componentInstance.journalEntryForm;
    form.patchValue({ officeId, currencyCode: 'USD', transactionDate: new Date(2026, 11, 15) });
    fixture.detectChanges();
  }

  it('posts what was typed on the sheet as debits and credits', () => {
    render();
    fillHeader();
    type('#journal-account-0', '10100');
    type('#journal-debit-0', '150.5');
    expect(submitButton().disabled).toBe(true);
    type('#journal-account-1', 'Deposits');
    type('#journal-credit-1', '150.5');
    expect(submitButton().disabled).toBe(false);

    // The browser used for the tests has no crypto.randomUUID.
    fixture.componentInstance.submitIdempotencyKey = 'journal-entry-key';
    submitButton().click();

    expect(accountingService['createJournalEntry']).toHaveBeenCalledWith(
      {
        officeId: 1,
        currencyCode: 'USD',
        debits: [{ glAccountId: 1, amount: 150.5 }],
        credits: [{ glAccountId: 2, amount: 150.5 }],
        referenceNumber: '',
        transactionDate: '15 December 2026',
        paymentTypeId: '',
        accountNumber: '',
        checkNumber: '',
        routingCode: '',
        receiptNumber: '',
        bankNumber: '',
        comments: '',
        locale: 'en',
        dateFormat: 'dd MMMM yyyy'
      },
      'journal-entry-key'
    );
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
      [
        '../transactions/view',
        'abc'
      ],
      expect.anything()
    );
  });

  it('always keeps a blank line to type on', () => {
    render();
    expect(all('.sheet-line')).toHaveLength(2);
    type('#journal-debit-1', '5');
    expect(all('.sheet-line')).toHaveLength(3);
  });

  it('moves an amount to the other side when it is typed there', () => {
    render();
    type('#journal-debit-0', '5');
    type('#journal-credit-0', '7');
    expect(one<HTMLInputElement>('#journal-debit-0').value).toBe('');
    expect(fixture.componentInstance.totals()).toMatchObject({ debit: 0, credit: 7 });
  });

  it('shows the difference and puts it on the side that is short', () => {
    render();
    type('#journal-account-0', '10100');
    type('#journal-debit-0', '80');
    type('#journal-account-1', '20100');
    expect(one('.sheet-status-short').textContent).toContain('80.00');

    button('Adjust by Difference')!.click();
    fixture.detectChanges();

    expect(one<HTMLInputElement>('#journal-credit-1').value).toBe('80');
    expect(one('.sheet-status-balanced')).not.toBeNull();
    expect(all('.t-account')).toHaveLength(2);
  });

  it('drops text that is not an account', () => {
    render();
    type('#journal-account-0', 'nothing like this');
    expect(one<HTMLInputElement>('#journal-account-0').value).toBe('');
    expect(fixture.componentInstance.lineForms.at(0).controls.glAccountId.value).toBeNull();
  });

  it('says what is missing only after the line was left', () => {
    render();
    type('#journal-debit-0', '5');
    expect(one('.sheet-error')).toBeNull();
    one('#journal-debit-0').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    fixture.detectChanges();
    expect(one('.sheet-error').textContent).toContain('labels.inputs.Account');
  });

  it('does not submit the form with Enter on the sheet', () => {
    render();
    for (const cell of [
      'account',
      'debit'
    ]) {
      const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      one(`#journal-${cell}-0`).dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it('starts an entry with the accounts of a rule', async () => {
    render();
    // An empty entry has nothing to preview, so the rules are shown.
    all<HTMLButtonElement>('.rules-item')[0].click();
    fixture.detectChanges();
    // The autocomplete writes the account into its field a moment later.
    await fixture.whenStable();

    expect(one<HTMLInputElement>('#journal-account-0').value).toBe('(50100) Salaries');
    expect(one<HTMLInputElement>('#journal-account-1').value).toBe('(10100) Cash');
    expect(fixture.componentInstance.journalEntryForm.value.officeId).toBe(3);
    expect(one('mifosx-journal-preview')).not.toBeNull();

    button('Undo')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.hasLines()).toBe(false);
  });

  it('keeps lines with an amount when a rule is picked', () => {
    render();
    type('#journal-account-0', '20100');
    type('#journal-debit-0', '5');
    type('#journal-account-1', '20100');
    fixture.componentInstance.applyRule(RULES[1]);
    fixture.detectChanges();
    const lines = fixture.componentInstance.lineForms.getRawValue();
    expect(
      lines.map((line) => [
        line.glAccountId,
        line.side
      ])
    ).toEqual([
      [
        2,
        null
      ],
      [
        null,
        'debit'
      ],
      [
        1,
        'credit'
      ],
      [
        null,
        null
      ]
    ]);
  });

  it('refuses a date on which the accounting of the office is closed', () => {
    render();
    fillHeader(3);
    expect(fixture.componentInstance.minDate()).toEqual(new Date(2026, 11, 1));
    const date = fixture.componentInstance.journalEntryForm.get('transactionDate')!;
    expect(date.valid).toBe(true);
    date.setValue(new Date(2026, 10, 30));
    expect(date.hasError('matDatepickerMin')).toBe(true);
  });

  it('adds the lines of the import dialog and of a paste on the sheet', () => {
    render();
    dialog.open.mockReturnValue({ afterClosed: () => of([{ ...emptyLine(), glAccountId: 1, debit: 5 }]) });
    button('labels.buttons.Import')!.click();
    fixture.componentInstance.pasteLines({ text: '20100\t\t2\n50100\t\t3', index: 1 });
    fixture.detectChanges();
    expect(fixture.componentInstance.totals().isBalanced).toBe(true);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
  });

  it('keeps a pasted row that cannot be read until it is corrected or removed', () => {
    render();
    fillHeader();
    fixture.componentInstance.pasteLines({ text: '10100\t5\t\n20100\t\t5\n777\tx\t', index: 0 });
    fixture.detectChanges();
    expect(fixture.componentInstance.totals().isBalanced).toBe(true);
    expect(submitButton().disabled).toBe(true);
    expect(all('.sheet-error').map((error) => error.textContent?.trim())).toContain('777 x');

    all<HTMLButtonElement>('.sheet-line button')[2].click();
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);
  });

  it('keeps a pasted row that cannot be read when a rule is picked', () => {
    render();
    fixture.componentInstance.pasteLines({ text: '777\tx\t', index: 0 });
    fixture.componentInstance.applyRule(RULES[0]);
    expect(fixture.componentInstance.lineForms.at(0).value.unreadText).toBe('777 x');
  });

  it('says that an amount has too many decimals', () => {
    render();
    type('#journal-debit-0', '1.0000009');
    expect(one('mat-error').textContent).toContain('Invalid amount format');
  });

  it('leaves Enter to the input method editor while it composes text', () => {
    render();
    const input = one<HTMLInputElement>('#journal-account-0');
    input.dispatchEvent(new Event('focus'));
    input.value = 'xyz';
    input.dispatchEvent(new Event('input'));
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, isComposing: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(input.value).toBe('xyz');
  });

  it('clears the lines and brings them back', () => {
    render();
    type('#journal-account-0', '10100');
    type('#journal-debit-0', '5');
    button('Clear All')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.totals().debit).toBe(0);
    button('Undo')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.totals().debit).toBe(5);
    expect(button('Undo')).toBeUndefined();
  });

  it('removes a line', () => {
    render();
    type('#journal-debit-0', '5');
    one<HTMLButtonElement>('.sheet-line button').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.totals().debit).toBe(0);
  });

  it('offers to load the rules again when that failed', () => {
    accountingService['getAccountingRules'].mockReturnValueOnce(throwError(() => new Error('down')));
    render();
    fixture.componentInstance.pickedPanel.set('rules');
    fixture.detectChanges();
    button('Retry')!.click();
    fixture.detectChanges();
    expect(all('.rules-item')).toHaveLength(2);
  });

  it('goes back to the preview when there turn out to be no rules', () => {
    accountingService['getAccountingRules']
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValueOnce(of([]));
    render();
    fixture.componentInstance.pickedPanel.set('rules');
    fixture.detectChanges();
    button('Retry')!.click();
    fixture.detectChanges();
    expect(one('mifosx-journal-rules')).toBeNull();
    expect(one('mifosx-journal-preview')).not.toBeNull();
  });

  it('asks only for what the user may read', () => {
    permissions = [
      'CREATE_JOURNALENTRY',
      'READ_GLCLOSURE'
    ];
    render();
    expect(accountingService['getAccountingRules']).not.toHaveBeenCalled();
    expect(accountingService['getAccountingClosures']).toHaveBeenCalled();
    expect(one('.journal-tabs')).toBeNull();
  });
});
