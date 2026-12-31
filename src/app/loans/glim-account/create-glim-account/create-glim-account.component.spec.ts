/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

jest.mock('jspdf', () => ({ jsPDF: class {} }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: (): void => undefined }));

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { QueryList } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { I18nService } from 'app/core/i18n/i18n.service';
import { AlertService } from 'app/core/alert/alert.service';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from '../../loans.service';
import { CreateGlimAccountComponent } from './create-glim-account.component';
import { LoanProductBasicDetails } from '../../models/loan-product.model';

/** GET /loanproducts/basic-details: term loan products and a Working Capital product. */
const PRODUCTS: LoanProductBasicDetails[] = [
  { id: 6, productType: 'loan', name: 'Group Loan', shortName: 'GL', description: '', currency: undefined },
  {
    id: 2,
    productType: 'working-capital',
    name: 'Working Capital',
    shortName: 'WC',
    description: '',
    currency: undefined
  },
  { id: 1, productType: 'loan', name: 'Individual Loan', shortName: 'IL', description: '', currency: undefined }
];

describe('CreateGlimAccountComponent', () => {
  function create(loanProductsBasicDetails: any) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountTemplate: { group: { id: 1, name: 'Group' } },
              loanProductsBasicDetails,
              groupsData: { activeClientMembers: [
                  { id: 4 },
                  { id: 5 }
                ] }
            })
          }
        },
        { provide: Router, useValue: {} },
        { provide: LoansService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: I18nService, useValue: {} }
      ]
    });
    return TestBed.runInInjectionContext(() => new CreateGlimAccountComponent());
  }

  it('keeps only the term loan products from the route', () => {
    const component = create(PRODUCTS);
    expect(component.loanProductsBasicDetails.map((product) => product.id)).toEqual([
      6,
      1
    ]);
  });

  it('offers no products instead of failing when the route has none', () => {
    expect(create(undefined).loanProductsBasicDetails).toEqual([]);
  });
});

describe('CreateGlimAccountComponent batch request', () => {
  /** Builds the /batches body for a GLIM application with the given member principals and data table steps. */
  function batchFor(
    principals: number[],
    datatableEntries?: any[],
    choices: { members?: any[]; details?: any; terms?: any } = {}
  ): any[] {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ loansAccountTemplate: { group: { id: 1 } }, groupsData: { activeClientMembers: [] } })
          }
        },
        { provide: Router, useValue: {} },
        { provide: LoansService, useValue: {} },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: { formatDate: (): string => '15 October 2026' } },
        { provide: I18nService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateGlimAccountComponent());
    const members = principals.map((principal, index) => ({
      id: index + 4,
      principal,
      selected: true,
      ...choices.members?.[index]
    }));
    component.loansActiveClientMembers = { selectedClientMembers: { selectedMembers: members } } as any;
    // submit() takes the selection from the members step before building the batch
    component.selectedMembers = component.loansActiveClientMembers.selectedClientMembers;
    component.loansAccountDetailsStep = { loansAccountDetails: { productId: 6, ...choices.details } } as any;
    component.loansAccountTermsStep = {
      loansAccountTerms: { ...choices.terms },
      loanCollateral: {},
      disbursementData: {}
    } as any;
    component.loansAccountChargesStep = { loansAccountCharges: { charges: [] } } as any;
    if (datatableEntries) {
      const datatables = new QueryList<any>();
      datatables.reset(datatableEntries.map((payload) => ({ payload })));
      component.loanDatatables = datatables;
    }
    return component.buildRequestData().map((request) => JSON.parse(request.body));
  }

  it('creates one GLIM account: only the first loan is the parent and the last one closes the application', () => {
    const bodies = batchFor([
      500,
      600,
      700
    ]);
    expect(bodies.map((body) => body.isParentAccount)).toEqual([
      true,
      undefined,
      undefined
    ]);
    expect(bodies.map((body) => body.lastApplication)).toEqual([
      undefined,
      undefined,
      true
    ]);
    expect(new Set(bodies.map((body) => body.applicationId)).size).toBe(1);
    expect(bodies[0].applicationId).toBeGreaterThan(0);
    expect(bodies.map((body) => body.totalLoan)).toEqual([
      1800,
      1800,
      1800
    ]);
  });

  it('marks a single-member application as both parent and last', () => {
    const [body] = batchFor([500]);
    expect(body.isParentAccount).toBe(true);
    expect(body.lastApplication).toBe(true);
  });

  it('sends the data table steps the officer filled in with every member loan', () => {
    const visit = { registeredTableName: 'loan_visit', data: { locale: 'en', visit_note: 'visited 20 Dec' } };
    const purpose = { registeredTableName: 'loan_purpose', data: { locale: 'en', purpose: 'Seeds' } };
    const bodies = batchFor(
      [
        400,
        600
      ],
      [
        visit,
        purpose
      ]
    );
    expect(bodies.map((body) => body.datatables)).toEqual([
      [
        visit,
        purpose
      ],
      [
        visit,
        purpose
      ]
    ]);
  });

  it('sends the purpose picked for each member, or the one of the Details step', () => {
    const bodies = batchFor(
      [
        400,
        600
      ],
      undefined,
      { members: [{ loanPurposeId: 12 }], details: { loanPurposeId: 11 } }
    );
    expect(bodies.map((body) => body.loanPurposeId)).toEqual([
      12,
      11
    ]);
  });

  it('sends the amortization type of the Terms step', () => {
    const [body] = batchFor([500], undefined, { terms: { amortizationType: 0 } });
    expect(body.amortizationType).toBe(0);
  });

  it('sends no datatables when the product has no data table step', () => {
    const [body] = batchFor([500], []);
    expect(body.datatables).toBeUndefined();
  });

  it('uses a new application id for every application', () => {
    const first = batchFor([500])[0].applicationId;
    TestBed.resetTestingModule();
    expect(batchFor([500])[0].applicationId).not.toBe(first);
  });
});

describe('CreateGlimAccountComponent dates and refusals', () => {
  const alert = jest.fn();
  /** /batches answers 200 and returns only the refused request, here the second member's loan. */
  const principalRefusal = [
    {
      requestId: 1,
      statusCode: 400,
      body: JSON.stringify({
        defaultUserMessage: 'Validation errors exist.',
        errors: [
          { defaultUserMessage: 'The parameter `principal` amount 200000.0 must be between 100.00 and 100000.00 .' }
        ]
      })
    }
  ];
  const twoErrors = [
    {
      requestId: 0,
      statusCode: 400,
      body: JSON.stringify({
        defaultUserMessage: 'Validation errors exist.',
        errors: [
          { defaultUserMessage: 'The parameter `loanTermFrequency` is mandatory.' },
          { defaultUserMessage: 'The parameter `numberOfRepayments` is mandatory.' }
        ]
      })
    }
  ];

  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  function createComponent(terms: any = {}, batchAnswer: any[] = principalRefusal): CreateGlimAccountComponent {
    alert.mockClear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountTemplate: { group: { id: 4 } },
              groupsData: { activeClientMembers: [
                  { id: 13 },
                  { id: 14 }
                ] }
            })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: { createGlimAccount: jest.fn(() => of(batchAnswer)) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ClientsService, useValue: {} },
        {
          provide: Dates,
          useValue: { formatDate: (value: any, format: string) => new DatePipe('en').transform(value, format) }
        },
        { provide: I18nService, useValue: {} },
        { provide: AlertService, useValue: { alert } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateGlimAccountComponent());
    const members = [
      { id: 13, displayName: 'QA22C One', principal: 400, selected: true },
      { id: 14, displayName: 'QA22C Two', principal: 600, selected: true }
    ];
    component.loansActiveClientMembers = { selectedClientMembers: { selectedMembers: members } } as any;
    component.selectedMembers = component.loansActiveClientMembers.selectedClientMembers;
    component.loansAccountDetailsStep = {
      loansAccountDetails: { productId: 2, submittedOnDate: new Date(2026, 11, 22) }
    } as any;
    component.loansAccountTermsStep = { loansAccountTerms: terms, loanCollateral: {}, disbursementData: {} } as any;
    component.loansAccountChargesStep = { loansAccountCharges: { charges: [] } } as any;
    return component;
  }

  it('sends First repayment on and Interest charged from in the request date format', () => {
    const component = createComponent({
      repaymentsStartingFromDate: new Date(2027, 0, 4),
      interestChargedFromDate: new Date(2026, 11, 28)
    });

    const bodies = component.buildRequestData().map((request) => JSON.parse(request.body));

    expect(bodies.map((body) => body.repaymentsStartingFromDate)).toEqual([
      '04 January 2027',
      '04 January 2027'
    ]);
    expect(bodies.map((body) => body.interestChargedFromDate)).toEqual([
      '28 December 2026',
      '28 December 2026'
    ]);
  });

  it('sends null for the dates left empty', () => {
    const component = createComponent({ repaymentsStartingFromDate: '', interestChargedFromDate: '' });

    const [body] = component.buildRequestData().map((request) => JSON.parse(request.body));

    expect(body.repaymentsStartingFromDate).toBeNull();
    expect(body.interestChargedFromDate).toBeNull();
  });

  it('shows the reason and the member when Fineract refuses one member loan inside the batch', () => {
    const component = createComponent();

    component.submit();

    expect(alert).toHaveBeenCalledWith({
      type: 'error',
      message: 'QA22C Two: The parameter `principal` amount 200000.0 must be between 100.00 and 100000.00 .'
    });
  });

  it('shows every error of the refusal, one per line', () => {
    const component = createComponent({}, twoErrors);

    component.submit();

    expect(alert).toHaveBeenCalledWith({
      type: 'error',
      message:
        'QA22C One: The parameter `loanTermFrequency` is mandatory.\nThe parameter `numberOfRepayments` is mandatory.'
    });
  });
});
