/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ChargesTabComponent } from './charges-tab.component';

describe('Savings ChargesTabComponent template', () => {
  /**
   * Renders the charges table in Spanish and returns the Charge Type cell text.
   * @param penalty Whether the savings account charge is a penalty.
   */
  async function renderInSpanish(penalty: boolean): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                savingsAccountData: {
                  status: { value: 'Closed' },
                  charges: [
                    {
                      id: 1,
                      name: 'Withdrawal Fee',
                      penalty,
                      isActive: true,
                      currency: { code: 'USD' },
                      chargeTimeType: { value: 'Withdrawal Fee' },
                      chargeCalculationType: { value: 'Flat' }
                    }
                  ]
                }
              })
            }
          }
        }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', { labels: { catalogs: { Penalty: 'Penalización', Fee: 'Comisión' } } });
    translate.use('es');

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('td.mat-column-feeOrPenalty').textContent.trim();
  }

  it('translates the fee type', async () => {
    expect(await renderInSpanish(false)).toBe('Comisión');
  });

  it('translates the penalty type', async () => {
    expect(await renderInSpanish(true)).toBe('Penalización');
  });
});

describe('Savings ChargesTabComponent repeats on cell', () => {
  const weeklyFee = {
    id: 2,
    name: 'Weekly Fee',
    penalty: false,
    isActive: true,
    amount: 10,
    amountOutstanding: 10,
    currency: { code: 'USD' },
    chargeTimeType: { value: 'Weekly Fee' },
    chargeCalculationType: { value: 'Flat' }
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * Renders the charges table and returns one row per charge, as the text of its cells.
   * @param charges Charges on the savings account.
   */
  async function renderCharges(charges: any[]): Promise<ComponentFixture<ChargesTabComponent>> {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                savingsAccountData: { status: { value: 'Active' }, charges }
              })
            }
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    return fixture;
  }

  /**
   * Returns one row per charge, as the text of its cells.
   * @param fixture Rendered charges tab.
   */
  function cellsOf(fixture: ComponentFixture<ChargesTabComponent>): string[][] {
    const rows = fixture.nativeElement.querySelectorAll('table tbody tr');
    return Array.from(rows as NodeListOf<HTMLElement>).map((row) =>
      Array.from(row.querySelectorAll('td') as NodeListOf<HTMLElement>).map((cell) => cell.textContent.trim())
    );
  }

  /**
   * Builds an annual fee charge with the given repeats on value.
   * @param feeOnMonthDay Value the server sent for the repeats on date.
   */
  function annualFee(feeOnMonthDay: any) {
    return {
      id: 1,
      name: 'Annual Fee',
      penalty: false,
      isActive: true,
      amount: 20,
      amountOutstanding: 20,
      feeOnMonthDay,
      currency: { code: 'USD' },
      chargeTimeType: { value: 'Annual Fee' },
      chargeCalculationType: { value: 'Flat' }
    };
  }

  it('shows the repeats on date that the savings account endpoint sends as text', async () => {
    const rows = cellsOf(await renderCharges([annualFee('--04-01')]));

    expect(rows[0][4]).toBe('4/1');
  });

  it('shows the repeats on date that is sent as a month and day pair', async () => {
    const rows = cellsOf(
      await renderCharges([
        annualFee([
          4,
          1
        ])
      ])
    );

    expect(rows[0][4]).toBe('4/1');
  });

  it('leaves the repeats on cell empty for a charge that does not repeat', async () => {
    const rows = cellsOf(await renderCharges([weeklyFee]));

    expect(rows[0][4]).toBe('');
  });

  it('draws the whole annual fee row and the rows under it', async () => {
    const rows = cellsOf(
      await renderCharges([
        annualFee('--04-01'),
        weeklyFee
      ])
    );

    expect(rows).toHaveLength(2);
    expect(rows[0][5]).toBe('labels.catalogs.Flat');
    expect(rows[0][6]).toBe('$20.00');
    expect(rows[1][0]).toBe('Weekly Fee');
    expect(rows[1][6]).toBe('$10.00');
  });

  it('keeps the action buttons on charges that still have an amount outstanding', async () => {
    const fixture = await renderCharges([
      annualFee('--04-01'),
      weeklyFee
    ]);
    const actionCells = fixture.nativeElement.querySelectorAll('td.mat-column-actions');

    expect(actionCells).toHaveLength(2);
    Array.from(actionCells as NodeListOf<HTMLElement>).forEach((cell) => {
      expect(cell.querySelectorAll('button').length).toBeGreaterThan(0);
    });
  });
});

describe('Savings ChargesTabComponent with maker-checker', () => {
  const held = { commandId: 9, rollbackTransaction: true };
  let handle: jest.Mock;
  let navigateByUrl: jest.Mock;
  let navigate: jest.Mock;

  /**
   * Builds the component with dialogs that are confirmed at once.
   * @param response What Fineract answers to every charge command.
   */
  function createComponent(response: any): ChargesTabComponent {
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    navigateByUrl = jest.fn().mockResolvedValue(true);
    navigate = jest.fn();
    const confirmed = { confirm: true, delete: true, data: { value: { amount: 5, dueDate: new Date(2026, 11, 29) } } };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { parent: { data: of({ savingsAccountData: { id: 3, charges: [] } }) } } },
        {
          provide: Router,
          useValue: { url: '/clients/1/savings-accounts/3/charges', navigateByUrl, navigate }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(confirmed) }) } },
        {
          provide: SavingsService,
          useValue: {
            executeSavingsAccountChargesCommand: () => of(response),
            editSavingsAccountCharge: () => of(response),
            deleteSavingsAccountCharge: () => of(response)
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '29 December 2026' } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    return TestBed.runInInjectionContext(() => new ChargesTabComponent());
  }

  const commands: [
    string,
    (component: ChargesTabComponent) => void
  ][] = [
    [
      'Pay',
      (component) => component.payCharge(7)
    ],
    [
      'Waive',
      (component) => component.waiveCharge(7)
    ],
    [
      'Inactivate',
      (component) => component.inactivateCharge(7)
    ],
    [
      'Edit',
      (component) => component.editCharge({ id: 7, amount: 5 })
    ],
    [
      'Delete',
      (component) => component.deleteCharge(7)
    ]
  ];

  it.each(commands)('says that %s waits for approval and does not reload', (_name, run) => {
    run(createComponent(held));

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it.each(commands)('reloads after %s went through', async (_name, run) => {
    run(createComponent({ resourceId: 7 }));

    expect(navigateByUrl).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/clients/1/savings-accounts', { skipLocationChange: true });
    await navigateByUrl.mock.results[0].value;
    expect(navigate).toHaveBeenCalledWith(['/clients/1/savings-accounts/3/charges']);
  });
});
