/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatSelectChange } from '@angular/material/select';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, of } from 'rxjs';
import { LogLevel, Logger } from 'app/core/logger/logger.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductBasicDetails } from 'app/loans/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { LoansService } from '../../loans.service';
import { LoansAccountDetailsStepComponent } from './loans-account-details-step.component';

describe('LoansAccountDetailsStepComponent', () => {
  const products = [
    { id: 1, name: 'Weekly Group Loan', shortName: 'WGL', productType: 'loan' },
    { id: 2, name: 'Merchant Advance', shortName: 'MA', productType: 'working-capital' }
  ] as LoanProductBasicDetails[];

  const loansService = {
    getLoansAccountTemplateResource: jest.fn(() => NEVER),
    getJlgBulkLoansAccountTemplateResource: jest.fn(() => NEVER)
  };

  beforeEach(() => jest.clearAllMocks());

  const setUp = (template: any, catalog: LoanProductBasicDetails[] = products): LoansAccountDetailsStepComponent => {
    TestBed.configureTestingModule({
      imports: [
        LoansAccountDetailsStepComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { params: {}, data: {} } } },
        { provide: LoansService, useValue: loansService },
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2030, 0, 1), dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: jest.fn() } },
        { provide: SystemService, useValue: { getConfigurationByName: () => of({ enabled: false }) } },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: true,
            isWorkingCapital: false,
            productType: { value: 'loan' },
            initialize: jest.fn()
          }
        }
      ]
    }).overrideTemplate(LoansAccountDetailsStepComponent, '');
    const component = TestBed.createComponent(LoansAccountDetailsStepComponent).componentInstance;
    component.loansAccountTemplate = { timeline: {}, ...template };
    component.loanProductsBasicDetails = [...catalog];
    component.ngOnInit();
    return component;
  };

  const offered = (template: any): string[] =>
    setUp(template).productList.map((product: LoanProductBasicDetails) => product.name);

  it('offers only term loan products for a JLG loan', () => {
    expect(offered({ clientId: 1, group: { id: 2 } })).toEqual(['Weekly Group Loan']);
  });

  it('picks the term loan product offered when a hidden working capital product shares its short name', () => {
    const component = setUp({ clientId: 1, group: { id: 2 } }, [
      { id: 9, name: 'Advance', shortName: 'GL', productType: 'working-capital' },
      { id: 1, name: 'Group Loan', shortName: 'GL', productType: 'loan' }
    ] as LoanProductBasicDetails[]);
    jest.spyOn(component, 'getProductTemplate').mockImplementation(() => undefined);

    component.productChange({ value: 'GL' } as MatSelectChange);

    expect(component.productSelected).toEqual(expect.objectContaining({ id: 1, productType: 'loan' }));
  });

  it.each([
    [
      true,
      'getJlgBulkLoansAccountTemplateResource',
      'getLoansAccountTemplateResource'
    ],
    [
      false,
      'getLoansAccountTemplateResource',
      'getJlgBulkLoansAccountTemplateResource'
    ]
  ] as const)('with one loan per member %s, reads the product terms with %s', (loanPerMember, used, unused) => {
    const component = setUp({ group: { id: 2 } });
    component.loanPerMember = loanPerMember;

    component.productChange({ value: 'WGL' } as MatSelectChange);

    expect(loansService[used]).toHaveBeenCalledTimes(1);
    expect((loansService[used].mock.calls[0] as unknown[])[0]).toBe(2);
    expect(loansService[unused]).not.toHaveBeenCalled();
  });

  it('keeps offering working capital products to a client', () => {
    expect(offered({ clientId: 1 })).toEqual([
      'Merchant Advance',
      'Weekly Group Loan'
    ]);
  });

  it('clears the linked savings account of the loan together with its standing instruction', () => {
    const component = setUp({
      clientId: 1,
      loanProductId: 1,
      linkedAccount: { id: 70 },
      createStandingInstructionAtDisbursement: true
    });
    const linkedAccount = component.loansAccountDetailsForm.get('linkAccountId')!;
    const standingInstruction = component.loansAccountDetailsForm.get('createStandingInstructionAtDisbursement')!;
    expect(linkedAccount.value).toBe(70);
    expect(standingInstruction.value).toBe(true);

    component.clearLinkedAccount(new Event('click'));

    expect(linkedAccount.value).toBe('');
    expect(standingInstruction.value).toBe(false);
    expect(component.loansAccountDetailsForm.dirty).toBe(true);
  });

  it('logs a warning via Logger when productType is not implemented', () => {
    const component = setUp({ clientId: 1 });
    const loanProductService = TestBed.inject(LoanProductService) as unknown as {
      isLoanProduct: boolean;
      isWorkingCapital: boolean;
    };
    loanProductService.isLoanProduct = false;
    loanProductService.isWorkingCapital = false;

    const output = jest.fn();
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    Logger.outputs.push(output);
    try {
      component.productSelected = {
        id: 99,
        name: 'Unsupported',
        shortName: 'UNS',
        productType: 'unsupported'
      } as unknown as LoanProductBasicDetails;

      component.getProductTemplate(false);

      expect(output).toHaveBeenCalledWith(
        'LoansAccountDetailsStepComponent',
        LogLevel.Warning,
        'unsupported not implemented'
      );
      expect(logSpy).not.toHaveBeenCalled();
    } finally {
      const idx = Logger.outputs.indexOf(output);
      if (idx !== -1) {
        Logger.outputs.splice(idx, 1);
      }
      warnSpy.mockRestore();
      logSpy.mockRestore();
    }
  });
});
