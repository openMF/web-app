/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ViewChargeComponent } from './view-charge.component';

describe('Savings ViewChargeComponent', () => {
  /** A specified due date fee as GET /savingsaccounts/{id}/charges/{chargeId} returns it. */
  const charge = { id: 1, accountId: 12, amount: 15, amountOutstanding: 15 };

  function createComponent(dialogResult: any) {
    const savingsService = { executeSavingsAccountChargesCommand: jest.fn().mockReturnValue(of({})) };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ savingsAccountCharge: charge, savingsAccountData: { status: { value: 'Active' } } }) }
        },
        {
          provide: Router,
          useValue: {
            navigateByUrl: jest.fn().mockResolvedValue(true),
            navigate: jest.fn(),
            url: '/clients/8/savings-accounts/12/charges/1'
          }
        },
        { provide: MatDialog, useValue: { open: jest.fn().mockReturnValue({ afterClosed: () => of(dialogResult) }) } },
        { provide: SavingsService, useValue: savingsService },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '20 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ViewChargeComponent());
    return { component, savingsService };
  }

  it('pays the charge with the paycharge command Fineract accepts', () => {
    const { component, savingsService } = createComponent({
      data: { value: { amount: 15, dueDate: new Date(2026, 9, 20) } }
    });

    component.payCharge();

    expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledWith(
      12,
      'paycharge',
      { amount: 15, dueDate: '20 October 2026', dateFormat: 'dd MMMM yyyy', locale: 'en' },
      1
    );
  });

  it('sends nothing when the pay dialog is cancelled', () => {
    const { component, savingsService } = createComponent(undefined);

    component.payCharge();

    expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
  });
});

describe('Savings ViewChargeComponent template', () => {
  /**
   * Renders the charge details with the UI language set to Spanish.
   * @param penalty Whether the savings account charge is a penalty.
   */
  async function renderInSpanish(penalty: boolean): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              savingsAccountCharge: {
                id: 1,
                name: 'Monthly Maintenance',
                penalty,
                currency: { displayLabel: 'US Dollar ($)' },
                chargeTimeType: { value: 'Specified due date' },
                chargeCalculationType: { value: 'Flat' }
              },
              savingsAccountData: { status: { value: 'Closed' } }
            })
          }
        }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', { labels: { catalogs: { Penalty: 'Penalización', Fee: 'Comisión' } } });
    translate.use('es');

    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  it('translates the fee type', async () => {
    const text = await renderInSpanish(false);

    expect(text).toContain('Comisión');
    expect(text).not.toContain('Fee');
  });

  it('translates the penalty type', async () => {
    const text = await renderInSpanish(true);

    expect(text).toContain('Penalización');
    expect(text).not.toContain('Penalty');
  });
});

describe('Savings ViewChargeComponent with maker-checker', () => {
  const held = { commandId: 9, rollbackTransaction: true };
  let handle: jest.Mock;
  let navigateByUrl: jest.Mock;
  let navigate: jest.Mock;

  /**
   * Builds the component with dialogs that are confirmed at once.
   * @param response What Fineract answers to every charge command.
   */
  function createComponent(response: any): ViewChargeComponent {
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    navigateByUrl = jest.fn().mockResolvedValue(true);
    navigate = jest.fn();
    const confirmed = { confirm: true, delete: true, data: { value: { amount: 5, dueDate: new Date(2026, 11, 29) } } };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountCharge: { id: 7, accountId: 3, amount: 5 }, savingsAccountData: { id: 3 } })
          }
        },
        {
          provide: Router,
          useValue: { url: '/clients/7/savings-accounts/3/charges/7', navigateByUrl, navigate }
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
    return TestBed.runInInjectionContext(() => new ViewChargeComponent());
  }

  const commands: [
    string,
    (component: ViewChargeComponent) => void
  ][] = [
    [
      'Pay',
      (component) => component.payCharge()
    ],
    [
      'Waive',
      (component) => component.waiveCharge()
    ],
    [
      'Inactivate',
      (component) => component.inactivateCharge()
    ],
    [
      'Edit',
      (component) => component.editCharge()
    ],
    [
      'Delete',
      (component) => component.deleteCharge()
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
    expect(navigateByUrl).toHaveBeenCalledWith('/clients/7/savings-accounts', { skipLocationChange: true });
    await navigateByUrl.mock.results[0].value;
    expect(navigate).toHaveBeenCalledWith(['/clients/7/savings-accounts/3/charges']);
  });
});
