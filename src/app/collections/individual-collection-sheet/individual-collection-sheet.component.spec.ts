/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck, faSearch } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { DataReloadService } from 'app/core/services/data-reload.service';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { UnsavedChangesDialogComponent } from 'app/shared/unsaved-changes/unsaved-changes-dialog/unsaved-changes-dialog.component';
import { CollectionsService } from '../collections.service';
import { IndividualCollectionSheetComponent } from './individual-collection-sheet.component';

describe('IndividualCollectionSheetComponent', () => {
  /** Shape of POST /collectionsheet?command=generateCollectionSheet: dues are split by component. */
  const collectionSheetResponse = {
    dueDate: '2026-10-13',
    paymentTypeOptions: [{ id: 1, name: 'Cash' }],
    clients: [
      {
        clientId: 2,
        clientName: 'Ada Lovelace',
        loans: [{ loanId: 3, accountId: '000000003', principalDue: 594.05, interestDue: 48.87, feeDue: 0 }],
        savings: [{ savingsId: 5, depositAccountType: 'Recurring Deposit', dueAmount: 25 }]
      }
    ]
  };

  let collectionsServiceStub: { retrieveCollectionSheetData: jest.Mock; executeSaveCollectionSheet: jest.Mock };
  let dialogStub: { open: jest.Mock };
  let cdrStub: { markForCheck: jest.Mock };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** The form dialog closes with `{ data: form }`. */
  function dialogClosingWith(value: any) {
    return { afterClosed: () => of({ data: { value } }) };
  }

  /** The unsaved changes dialog closes with true when the user chooses to discard. */
  function discardDialogAnswering(discard: boolean) {
    return { afterClosed: () => of(discard), getState: () => MatDialogState.CLOSED };
  }

  /** Adds a payment to the first row of the loans or savings table. */
  function addPayment(component: IndividualCollectionSheetComponent, type: 'loans' | 'savings', value: any) {
    dialogStub.open.mockReturnValue(dialogClosingWith(value));
    component.showAndStorePaymentDetails(type, type === 'loans' ? component.loansData[0] : component.savingsData[0], 0);
  }

  /** The payments sent by the last save. */
  function submittedPayments() {
    return (collectionsServiceStub.executeSaveCollectionSheet.mock.lastCall[0] as any).bulkDisbursementTransactions;
  }

  function createComponent(): IndividualCollectionSheetComponent {
    collectionsServiceStub = {
      retrieveCollectionSheetData: jest.fn(() => of(collectionSheetResponse)),
      executeSaveCollectionSheet: jest.fn(() => of({}))
    };
    dialogStub = { open: jest.fn() };
    cdrStub = { markForCheck: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ officesData: [] }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: CollectionsService, useValue: collectionsServiceStub },
        { provide: OrganizationService, useValue: { getStaffs: jest.fn(() => of([])) } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '13 October 2026') } },
        { provide: MatDialog, useValue: dialogStub },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 9, 13) }
        },
        {
          provide: DataReloadService,
          useValue: {
            getReloadObservable: jest.fn(() => new Subject<void>()),
            triggerReload: jest.fn(),
            cleanup: jest.fn()
          }
        },
        { provide: ChangeDetectorRef, useValue: cdrStub }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new IndividualCollectionSheetComponent());
    component.ngOnInit();
    component.collectionSheetForm.patchValue({ officeId: 1 });
    return component;
  }

  it('starts on the business date, the latest date the form accepts', () => {
    const component = createComponent();
    expect(component.collectionSheetForm.value.transactionDate).toEqual(new Date(2026, 9, 13));
    expect(component.maxDate).toEqual(new Date(2026, 9, 13));
  });

  it('drops the previous office’s staff filter before the new staff list arrives', () => {
    const component = createComponent();
    const staff = new Subject<any[]>();
    jest.spyOn(TestBed.inject(OrganizationService), 'getStaffs').mockReturnValue(staff);
    component.loanOfficerData = [{ id: 11 }];
    component.collectionSheetForm.patchValue({ staffId: 11 });

    component.collectionSheetForm.patchValue({ officeId: 2 });
    expect(component.loanOfficerData).toEqual([]);
    component.previewCollectionSheet();
    const request = collectionsServiceStub.retrieveCollectionSheetData.mock.calls[0][0];
    expect(request.officeId).toBe(2);
    expect(request).not.toHaveProperty('staffId');

    staff.next([{ id: 21 }]);
    expect(component.loanOfficerData).toEqual([{ id: 21 }]);
    component.collectionSheetForm.patchValue({ staffId: 21 });
    component.previewCollectionSheet();
    expect(collectionsServiceStub.retrieveCollectionSheetData).toHaveBeenLastCalledWith(
      expect.objectContaining({ officeId: 2, staffId: 21 })
    );
  });

  it('shows the collection sheet once the response arrives', () => {
    const component = createComponent();
    const response$ = new Subject<any>();
    collectionsServiceStub.retrieveCollectionSheetData.mockReturnValue(response$);
    cdrStub.markForCheck.mockClear();

    component.previewCollectionSheet();
    expect(cdrStub.markForCheck).not.toHaveBeenCalled();

    response$.next(collectionSheetResponse);

    expect(component.isCollapsed).toBe(true);
    expect(cdrStub.markForCheck).toHaveBeenCalled();
  });

  it('computes the total due of each loan from its principal and interest due', () => {
    const component = createComponent();

    component.previewCollectionSheet();

    expect(component.loansData[0].totalDue).toBe(642.92);
  });

  it('stores a loan payment as a repayment of the total due', () => {
    const component = createComponent();
    component.previewCollectionSheet();
    dialogStub.open.mockReturnValue(dialogClosingWith({ paymentTypeId: 1, accountNumber: 'A-1' }));

    component.showAndStorePaymentDetails('loans', component.loansData[0], 0);
    component.submit();

    const payload = collectionsServiceStub.executeSaveCollectionSheet.mock.calls[0][0] as any;
    expect(payload.bulkDisbursementTransactions.bulkRepaymentTransactions).toEqual([
      expect.objectContaining({ loanId: 3, transactionAmount: 642.92, paymentTypeId: 1, accountNumber: 'A-1' })
    ]);
    expect(payload.bulkDisbursementTransactions.bulkSavingsDueTransactions).toEqual([]);
  });

  it('asks for the account, cheque, receipt and bank numbers as text, so leading zeros are kept', () => {
    const component = createComponent();
    component.previewCollectionSheet();
    dialogStub.open.mockReturnValue(dialogClosingWith({ paymentTypeId: 1 }));

    component.showAndStorePaymentDetails('loans', component.loansData[0], 0);

    const formfields: any[] = dialogStub.open.mock.calls[0][1].data.formfields;
    const types = Object.fromEntries(
      formfields.map((field) => [
        field.controlName,
        field.type
      ])
    );
    expect(types).toMatchObject({
      accountNumber: 'text',
      checkNumber: 'text',
      receiptNumber: 'text',
      bankNumber: 'text'
    });
  });

  it('rounds the loan payment to the nearest cent', () => {
    const component = createComponent();

    // 100.18 + 0.2 is 100.38000000000001 in floating point; rounding up would charge 100.39.
    expect(component.getLoanTotalDueAmount({ totalDue: 100.18, chargesDue: 0.2 })).toBe(100.38);
  });

  it.each([
    { code: 'KWD', decimalPlaces: 3, principalDue: 10.125, interestDue: 1.002, expected: 11.127 },
    { code: 'JPY', decimalPlaces: 0, principalDue: 1000.4, interestDue: 50.3, expected: 1051 }
  ])(
    'records a $code loan payment with $decimalPlaces decimals',
    ({ expected, principalDue, interestDue, ...currency }) => {
      const component = createComponent();
      const loan = { loanId: 3, currency, principalDue, interestDue, feeDue: 0 };
      collectionsServiceStub.retrieveCollectionSheetData.mockReturnValue(
        of({ ...collectionSheetResponse, clients: [{ clientId: 2, clientName: 'Ada Lovelace', loans: [loan] }] })
      );
      component.previewCollectionSheet();
      addPayment(component, 'loans', { paymentTypeId: 1 });

      component.submit();

      const payload = collectionsServiceStub.executeSaveCollectionSheet.mock.calls[0][0] as any;
      expect(payload.bulkDisbursementTransactions.bulkRepaymentTransactions[0].transactionAmount).toBe(expected);
    }
  );

  it('keeps the payment details of a savings payment', () => {
    const component = createComponent();
    component.previewCollectionSheet();
    dialogStub.open.mockReturnValue(dialogClosingWith({ paymentTypeId: 1, receiptNumber: 'R-9' }));

    component.showAndStorePaymentDetails('savings', component.savingsData[0], 0);
    component.submit();

    const payload = collectionsServiceStub.executeSaveCollectionSheet.mock.calls[0][0] as any;
    expect(payload.bulkDisbursementTransactions.bulkSavingsDueTransactions).toEqual([
      expect.objectContaining({ savingsId: 5, transactionAmount: 25, paymentTypeId: 1, receiptNumber: 'R-9' })
    ]);
  });

  describe('payment details dialog', () => {
    it.each([
      [
        'loans',
        undefined
      ],
      [
        'loans',
        null
      ],
      [
        'loans',
        ''
      ],
      [
        'loans',
        {}
      ],
      [
        'savings',
        undefined
      ],
      [
        'savings',
        null
      ],
      [
        'savings',
        ''
      ],
      [
        'savings',
        {}
      ]
    ] as const)(
      'does not throw or modify payments when the %s payment dialog is dismissed with %p',
      (type, dismissedResult) => {
        jest.useFakeTimers();
        try {
          const component = createComponent();
          component.previewCollectionSheet();
          const row = type === 'loans' ? component.loansData[0] : component.savingsData[0];
          dialogStub.open.mockReturnValue({ afterClosed: () => of(dismissedResult) });
          cdrStub.markForCheck.mockClear();

          expect(() => {
            component.showAndStorePaymentDetails(type, row, 0);
            jest.runAllTimers();
          }).not.toThrow();
          expect(component.bulkRepaymentTransactions).toEqual([]);
          expect(component.bulkSavingsDueTransactions).toEqual([]);
          expect(cdrStub.markForCheck).not.toHaveBeenCalled();
        } finally {
          jest.useRealTimers();
        }
      }
    );

    it.each([
      'loans',
      'savings'
    ] as const)('preserves an existing %s payment when the dialog is dismissed with undefined', (type) => {
      jest.useFakeTimers();
      try {
        const component = createComponent();
        component.previewCollectionSheet();
        const row = type === 'loans' ? component.loansData[0] : component.savingsData[0];
        addPayment(component, type, { paymentTypeId: 1, receiptNumber: 'KEEP-1' });
        dialogStub.open.mockReturnValue({ afterClosed: () => of(undefined) });
        cdrStub.markForCheck.mockClear();

        expect(() => {
          component.showAndStorePaymentDetails(type, row, 0);
          jest.runAllTimers();
        }).not.toThrow();
        expect(component.getPayment(type, row)).toEqual(expect.objectContaining({ receiptNumber: 'KEEP-1' }));
        expect(cdrStub.markForCheck).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it.each([
      [
        'loans',
        'bulkRepaymentTransactions',
        { loanId: 3, transactionAmount: 642.92, paymentTypeId: 1, receiptNumber: 'R-42' }
      ],
      [
        'savings',
        'bulkSavingsDueTransactions',
        { savingsId: 5, transactionAmount: 25, paymentTypeId: 1, receiptNumber: 'R-42' }
      ]
    ] as const)(
      'stores the %s payment and marks view for check when the dialog is submitted',
      (type, transactionsKey, expectedPayment) => {
        const component = createComponent();
        component.previewCollectionSheet();
        const row = type === 'loans' ? component.loansData[0] : component.savingsData[0];
        dialogStub.open.mockReturnValue(dialogClosingWith({ paymentTypeId: 1, receiptNumber: 'R-42' }));
        cdrStub.markForCheck.mockClear();

        component.showAndStorePaymentDetails(type, row, 0);

        expect(component[transactionsKey]).toEqual([expect.objectContaining(expectedPayment)]);
        expect(cdrStub.markForCheck).toHaveBeenCalledTimes(1);
      }
    );
  });

  describe('one payment per account', () => {
    it.each([
      [
        'loans',
        'bulkRepaymentTransactions',
        { loanId: 3, transactionAmount: 642.92, receiptNumber: '2' }
      ],
      [
        'savings',
        'bulkSavingsDueTransactions',
        { savingsId: 5, transactionAmount: 25, receiptNumber: '2' }
      ]
    ] as const)('sends only the last payment entered for a row of the %s table', (type, key, expected) => {
      const component = createComponent();
      component.previewCollectionSheet();

      addPayment(component, type, { paymentTypeId: 1, receiptNumber: '1' });
      addPayment(component, type, { paymentTypeId: 1, receiptNumber: '2' });
      component.submit();

      expect(submittedPayments()[key]).toEqual([expect.objectContaining(expected)]);
    });

    it('keeps the payments of other accounts', () => {
      const component = createComponent();
      collectionsServiceStub.retrieveCollectionSheetData.mockReturnValue(
        of({
          ...collectionSheetResponse,
          clients: [
            {
              clientId: 2,
              clientName: 'Ada Lovelace',
              loans: [
                { loanId: 3, principalDue: 10 },
                { loanId: 4, principalDue: 20 }
              ]
            }
          ]
        })
      );
      component.previewCollectionSheet();
      dialogStub.open.mockReturnValue(dialogClosingWith({ paymentTypeId: '' }));

      component.showAndStorePaymentDetails('loans', component.loansData[0], 0);
      component.showAndStorePaymentDetails('loans', component.loansData[1], 1);
      component.showAndStorePaymentDetails('loans', component.loansData[0], 0);
      component.submit();

      expect(submittedPayments().bulkRepaymentTransactions.map((payment: any) => payment.loanId)).toEqual([
        4,
        3
      ]);
    });

    it('opens the dialog with the payment already entered', () => {
      const component = createComponent();
      component.previewCollectionSheet();
      addPayment(component, 'loans', { paymentTypeId: 1, receiptNumber: '1001' });
      addPayment(component, 'loans', { paymentTypeId: 1, receiptNumber: '1002' });

      const values = (call: number) =>
        Object.fromEntries(
          (dialogStub.open.mock.calls[call][1] as any).data.formfields.map((field: any) => [
            field.controlName,
            field.value
          ])
        );
      expect(values(0)).toEqual(expect.objectContaining({ paymentTypeId: '', receiptNumber: '' }));
      expect(values(1)).toEqual(expect.objectContaining({ paymentTypeId: 1, receiptNumber: '1001' }));
    });

    it('does not send the payments again while they are being saved', () => {
      const component = createComponent();
      component.previewCollectionSheet();
      const save$ = new Subject<any>();
      collectionsServiceStub.executeSaveCollectionSheet.mockReturnValue(save$);

      component.submit();
      component.submit();
      expect(collectionsServiceStub.executeSaveCollectionSheet).toHaveBeenCalledTimes(1);

      save$.next({});
      save$.complete();
      expect(component.isSubmitting).toBe(false);
    });

    it('keeps the payments and sends them again on another try when the save fails', () => {
      // RxJS reports an error nobody handles on a timer; fake timers keep it inside this test.
      jest.useFakeTimers();
      try {
        const component = createComponent();
        component.previewCollectionSheet();
        addPayment(component, 'loans', { paymentTypeId: 1 });
        collectionsServiceStub.executeSaveCollectionSheet.mockReturnValueOnce(throwError(() => new Error('rejected')));

        component.submit();
        expect(() => jest.runAllTimers()).toThrow('rejected');
        expect(component.isSubmitting).toBe(false);

        component.submit();
        expect(collectionsServiceStub.executeSaveCollectionSheet).toHaveBeenCalledTimes(2);
        expect(submittedPayments().bulkRepaymentTransactions).toEqual([expect.objectContaining({ loanId: 3 })]);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('removing a payment', () => {
    it.each([
      [
        'loans',
        'bulkRepaymentTransactions',
        'bulkSavingsDueTransactions'
      ],
      [
        'savings',
        'bulkSavingsDueTransactions',
        'bulkRepaymentTransactions'
      ]
    ] as const)('does not send the removed payment of a row of the %s table', (type, removedKey, keptKey) => {
      const component = createComponent();
      component.previewCollectionSheet();
      addPayment(component, 'loans', { paymentTypeId: 1 });
      addPayment(component, 'savings', { paymentTypeId: 1 });
      const row = type === 'loans' ? component.loansData[0] : component.savingsData[0];

      component.removePayment(type, row);
      component.submit();

      expect(component.getPayment(type, row)).toBeUndefined();
      expect(submittedPayments()[removedKey]).toEqual([]);
      expect(submittedPayments()[keptKey]).toHaveLength(1);
    });

    it('keeps the payments of other loans', () => {
      const component = createComponent();
      component.previewCollectionSheet();
      component.bulkRepaymentTransactions = [
        { loanId: 3 },
        { loanId: 4 }
      ];

      component.removePayment('loans', { loanId: 3 });

      expect(component.bulkRepaymentTransactions).toEqual([{ loanId: 4 }]);
    });

    it('loads another sheet without asking once the only payment is removed', () => {
      const component = createComponent();
      component.previewCollectionSheet();
      addPayment(component, 'loans', { paymentTypeId: 1 });
      dialogStub.open.mockClear();

      component.removePayment('loans', component.loansData[0]);
      component.previewCollectionSheet();

      expect(dialogStub.open).not.toHaveBeenCalled();
      expect(collectionsServiceStub.retrieveCollectionSheetData).toHaveBeenCalledTimes(2);
    });
  });

  describe('loading another sheet', () => {
    const otherSheet = {
      ...collectionSheetResponse,
      clients: [{ clientId: 7, clientName: 'Grace Hopper', loans: [{ loanId: 8, principalDue: 50 }] }]
    };

    it('replaces the rows without asking when no payment was entered', () => {
      const component = createComponent();
      component.previewCollectionSheet();
      collectionsServiceStub.retrieveCollectionSheetData.mockReturnValue(of(otherSheet));

      component.previewCollectionSheet();

      expect(dialogStub.open).not.toHaveBeenCalled();
      expect(component.loansData.map((loan: any) => loan.loanId)).toEqual([8]);
      // The new sheet has no savings, so the savings table of the first one goes away.
      expect(component.savingsData).toEqual([]);
      expect(component.savingsDataSource).toBeNull();
    });

    it('drops the payments of the previous sheet once the user agrees', () => {
      const component = createComponent();
      component.previewCollectionSheet();
      addPayment(component, 'loans', { paymentTypeId: 1 });
      addPayment(component, 'savings', { paymentTypeId: 1 });
      dialogStub.open.mockReturnValue(discardDialogAnswering(true));

      component.previewCollectionSheet();
      component.submit();

      expect(dialogStub.open).toHaveBeenLastCalledWith(UnsavedChangesDialogComponent, expect.anything());
      expect(submittedPayments()).toEqual({ bulkRepaymentTransactions: [], bulkSavingsDueTransactions: [] });
    });

    it('restores the original staff, payments and date when the user stays', () => {
      const component = createComponent();
      component.collectionSheetForm.patchValue({ staffId: 11 });
      component.previewCollectionSheet();
      addPayment(component, 'loans', { paymentTypeId: 1 });
      dialogStub.open.mockReturnValue(discardDialogAnswering(false));
      component.isCollapsed = false;
      component.collectionSheetForm.patchValue({ officeId: 2, transactionDate: new Date(2026, 9, 1) });

      component.previewCollectionSheet();

      expect(component.isCollapsed).toBe(true);
      expect(component.collectionSheetForm.value).toEqual(
        expect.objectContaining({ officeId: 1, staffId: 11, transactionDate: new Date(2026, 9, 13) })
      );

      expect(collectionsServiceStub.retrieveCollectionSheetData).toHaveBeenCalledTimes(1);
      expect(component.bulkRepaymentTransactions).toHaveLength(1);
    });
  });

  describe('while a sheet is loading', () => {
    it('submits payments for the date used to load the displayed sheet', () => {
      const component = createComponent();
      const response$ = new Subject<any>();
      collectionsServiceStub.retrieveCollectionSheetData.mockReturnValue(response$);
      jest
        .spyOn(TestBed.inject(Dates), 'formatDate')
        .mockImplementation((date: Date) => `${date.getDate()} October 2026`);

      component.previewCollectionSheet();
      component.collectionSheetForm.patchValue({ transactionDate: new Date(2026, 9, 12) });
      response$.next(collectionSheetResponse);
      response$.complete();
      addPayment(component, 'loans', { paymentTypeId: 1 });
      component.submit();

      expect(collectionsServiceStub.retrieveCollectionSheetData).toHaveBeenCalledWith(
        expect.objectContaining({ transactionDate: '13 October 2026' })
      );
      expect(collectionsServiceStub.executeSaveCollectionSheet).toHaveBeenCalledWith(
        expect.objectContaining({
          transactionDate: '13 October 2026',
          actualDisbursementDate: '13 October 2026'
        })
      );
    });

    it('locks the parameters and prevents another request while the sheet is loading', () => {
      const component = createComponent();
      const response$ = new Subject<any>();
      collectionsServiceStub.retrieveCollectionSheetData.mockReturnValue(response$);

      component.previewCollectionSheet();
      component.previewCollectionSheet();
      expect(component.isLoading).toBe(true);
      expect(component.collectionSheetForm.disabled).toBe(true);
      expect(collectionsServiceStub.retrieveCollectionSheetData).toHaveBeenCalledTimes(1);

      response$.next(collectionSheetResponse);
      response$.complete();
      expect(component.isLoading).toBe(false);
      expect(component.collectionSheetForm.enabled).toBe(true);
    });

    it('allows another try when loading fails', () => {
      jest.useFakeTimers();
      try {
        const component = createComponent();
        collectionsServiceStub.retrieveCollectionSheetData.mockReturnValueOnce(
          throwError(() => new Error('unavailable'))
        );

        component.previewCollectionSheet();
        expect(() => jest.runAllTimers()).toThrow('unavailable');
        expect(component.isLoading).toBe(false);
        expect(component.collectionSheetForm.enabled).toBe(true);

        component.previewCollectionSheet();
        expect(component.loansData).toHaveLength(1);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('rendered', () => {
    it('shows the loans and their total due once the collection sheet arrives', async () => {
      await TestBed.configureTestingModule({
        imports: [
          IndividualCollectionSheetComponent,
          TranslateModule.forRoot()
        ],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          provideNativeDateAdapter(),
          { provide: ActivatedRoute, useValue: { data: of({ officesData: [{ id: 1, name: 'Head Office' }] }) } },
          { provide: CollectionsService, useValue: { retrieveCollectionSheetData: () => of(collectionSheetResponse) } },
          { provide: OrganizationService, useValue: { getStaffs: () => of([]) } },
          { provide: Dates, useValue: { formatDate: () => '13 October 2026' } },
          {
            provide: SettingsService,
            useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 9, 13) }
          }
        ]
      }).compileComponents();
      TestBed.inject(FaIconLibrary).addIcons(faSearch, faCheck);

      const fixture = TestBed.createComponent(IndividualCollectionSheetComponent);
      fixture.detectChanges();
      fixture.componentInstance.collectionSheetForm.patchValue({ officeId: 1 });
      // Render the staff list first, so the next check only shows what the collection sheet response marked.
      fixture.detectChanges();

      fixture.componentInstance.previewCollectionSheet();
      fixture.detectChanges();

      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('000000003');
      expect(text).toContain('642.92');
      expect(text).not.toContain('labels.buttons.Edit Payment');

      fixture.componentInstance.bulkRepaymentTransactions = [{ loanId: 3 }];
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();

      // Only the loan has a payment, so the savings row still offers to add one.
      const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('td button') as NodeListOf<HTMLElement>);
      const labels = () => buttons().map((button) => button.textContent.trim());
      expect(labels()).toEqual([
        'labels.buttons.Edit Payment',
        'labels.buttons.Remove',
        'labels.buttons.Add Payment'
      ]);

      buttons()[1].click();
      fixture.detectChanges();

      expect(labels()).toEqual([
        'labels.buttons.Add Payment',
        'labels.buttons.Add Payment'
      ]);
    });
  });
});
