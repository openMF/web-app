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
import { Component, EventEmitter, Input, Output, QueryList, forwardRef } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { I18nService } from 'app/core/i18n/i18n.service';
import { AlertService } from 'app/core/alert/alert.service';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from '../../loans.service';
import { LoansAccountChargesStepComponent } from '../../loans-account-stepper/loans-account-charges-step/loans-account-charges-step.component';
import { LoansAccountDatatableStepComponent } from '../../loans-account-stepper/loans-account-datatable-step/loans-account-datatable-step.component';
import { LoansAccountDetailsStepComponent } from '../../loans-account-stepper/loans-account-details-step/loans-account-details-step.component';
import { LoansAccountPreviewStepComponent } from '../../loans-account-stepper/loans-account-preview-step/loans-account-preview-step.component';
import { LoansAccountScheduleStepComponent } from '../../loans-account-stepper/loans-account-schedule-step/loans-account-schedule-step.component';
import { LoansAccountTermsStepComponent } from '../../loans-account-stepper/loans-account-terms-step/loans-account-terms-step.component';
import { LoansActiveClientMembersComponent } from '../../loans-account-stepper/loans-active-client-members/loans-active-client-members.component';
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

/** /batches answers 200 with the loan of every member, each carrying the id of the new GLIM account. */
const GLIM_CREATED = [
  { requestId: 0, statusCode: 200, body: JSON.stringify({ groupId: 2, clientId: 7, loanId: 12, glimId: 3 }) },
  { requestId: 1, statusCode: 200, body: JSON.stringify({ groupId: 2, clientId: 8, loanId: 14, glimId: 3 }) }
];

/** /batches answers 200 and returns only the refused request, here the second member's loan. */
const GLIM_REFUSED = [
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

const GLIM_MEMBERS = [
  { id: 7, displayName: 'First Member', principal: 500, selected: true },
  { id: 8, displayName: 'Second Member', principal: 700, selected: true }
];

describe('CreateGlimAccountComponent submit', () => {
  let batchAnswer: Subject<any[]>;
  let loansService: { createGlimAccount: jest.Mock };
  let router: { navigate: jest.Mock };

  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  function createComponent(): CreateGlimAccountComponent {
    batchAnswer = new Subject<any[]>();
    loansService = { createGlimAccount: jest.fn(() => batchAnswer) };
    router = { navigate: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountTemplate: { group: { id: 2 } },
              groupsData: { activeClientMembers: [
                  { id: 7 },
                  { id: 8 }
                ] }
            })
          }
        },
        { provide: Router, useValue: router },
        { provide: LoansService, useValue: loansService },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: { formatDate: (): string => '01 January 2027' } },
        { provide: I18nService, useValue: {} },
        { provide: AlertService, useValue: { alert: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateGlimAccountComponent());
    component.loansActiveClientMembers = { selectedClientMembers: { selectedMembers: GLIM_MEMBERS } } as any;
    component.loansAccountDetailsStep = { loansAccountDetails: { productId: 1 } } as any;
    component.loansAccountTermsStep = { loansAccountTerms: {}, loanCollateral: {}, disbursementData: {} } as any;
    component.loansAccountChargesStep = { loansAccountCharges: { charges: [] } } as any;
    return component;
  }

  it('sends one GLIM application when Submit is clicked again before Fineract answers', () => {
    const component = createComponent();

    component.submit();
    component.submit();

    expect(loansService.createGlimAccount).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting()).toBe(true);

    batchAnswer.next(GLIM_CREATED);
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        3
      ],
      expect.anything()
    );
  });

  it('sends nothing more after the GLIM account was created, while the page is still open', () => {
    const component = createComponent();

    component.submit();
    batchAnswer.next(GLIM_CREATED);
    component.submit();

    expect(loansService.createGlimAccount).toHaveBeenCalledTimes(1);
  });

  it('lets the officer send the application again after Fineract refuses a member loan', () => {
    const component = createComponent();

    component.submit();
    batchAnswer.next(GLIM_REFUSED);

    expect(component.isSubmitting()).toBe(false);
    component.submit();
    expect(loansService.createGlimAccount).toHaveBeenCalledTimes(2);
    const sentMembers = loansService.createGlimAccount.mock.calls.map(([batch]) =>
      batch.map((request: any) => JSON.parse(request.body).clientId)
    );
    expect(sentMembers[1]).toEqual(sentMembers[0]);
  });

  it('lets the officer send the application again after the request fails', () => {
    const component = createComponent();

    component.submit();
    batchAnswer.error({ status: 500 });

    expect(component.isSubmitting()).toBe(false);
    component.submit();
    expect(loansService.createGlimAccount).toHaveBeenCalledTimes(2);
  });
});

/** Stands in for the Details step, with a product picked and a valid form. */
@Component({
  selector: 'mifosx-loans-account-details-step',
  template: '',
  providers: [{ provide: LoansAccountDetailsStepComponent, useExisting: forwardRef(() => DetailsStepStub) }]
})
class DetailsStepStub {
  @Input() loansAccountTemplate: any;
  @Input() loanProductsBasicDetails: any;
  @Output() loansAccountProductTemplate = new EventEmitter<any>();
  loansAccountDetailsForm = new FormGroup({});
  productSelected = { id: 1 };
  loansAccountDetails = { productId: 1 };
}

/** Stands in for the Terms step, with a valid form. */
@Component({
  selector: 'mifosx-loans-account-terms-step',
  template: '',
  providers: [{ provide: LoansAccountTermsStepComponent, useExisting: forwardRef(() => TermsStepStub) }]
})
class TermsStepStub {
  @Input() loansAccountProductTemplate: any;
  @Input() loansAccountTemplate: any;
  @Input() collateralOptions: any;
  @Input() loansAccountFormValid: boolean;
  @Input() loanPrincipal: any;
  loansAccountTermsForm = new FormGroup({
    principal: new FormControl(1200),
    enableDownPayment: new FormControl(false)
  });
  loansAccountTerms = {};
  loanCollateral = {};
  disbursementData = {};
  selectedRates: any[] = [];
}

/** Stands in for the Charges step, with no charges. */
@Component({
  selector: 'mifosx-loans-account-charges-step',
  template: '',
  providers: [{ provide: LoansAccountChargesStepComponent, useExisting: forwardRef(() => ChargesStepStub) }]
})
class ChargesStepStub {
  @Input() loansAccountProductTemplate: any;
  @Input() loansAccountTemplate: any;
  @Input() loansAccountFormValid: boolean;
  @Input() loanEnableDownPayment: boolean;
  loansAccountCharges = { charges: [] as any[] };
}

/** Stands in for the members step, with both members picked. */
@Component({
  selector: 'mifosx-loans-active-client-members',
  template: '',
  providers: [{ provide: LoansActiveClientMembersComponent, useExisting: forwardRef(() => MembersStepStub) }]
})
class MembersStepStub {
  @Input() activeClientMembers: any;
  @Input() loansAccountFormValid: boolean;
  @Input() loanPurposeOptions: any;
  isValid = true;
  selectedClientMembers = { selectedMembers: GLIM_MEMBERS };
}

@Component({ selector: 'mifosx-loans-account-schedule-step', template: '' })
class ScheduleStepStub {
  @Input() loansAccountTemplate: any;
  @Input() loansAccountProductTemplate: any;
  @Input() loansAccount: any;
  @Input() currencyCode: string;
}

@Component({ selector: 'mifosx-loans-account-datatable-step', template: '' })
class DatatableStepStub {
  @Input() datatableData: any;
}

/** Stands in for the Preview step: like the real one, its Submit is disabled while `submitting` is set. */
@Component({
  selector: 'mifosx-loans-account-preview-step',
  template: '<button type="button" [disabled]="submitting" (click)="submitEvent.emit()">Submit</button>'
})
class PreviewStepStub {
  @Input() loansAccountTemplate: any;
  @Input() loanProductsBasicDetails: any;
  @Input() loansAccountProductTemplate: any;
  @Input() loansAccount: any;
  @Input() loanRates: any;
  @Input() activeClientMembers: any;
  @Input() submitting = false;
  @Output() submitEvent = new EventEmitter<void>();
}

describe('CreateGlimAccountComponent Submit on the Preview step', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('turns Submit off while the application is sent, and on again after Fineract refuses it', () => {
    const batchAnswer = new Subject<any[]>();
    const loansService = { createGlimAccount: jest.fn(() => batchAnswer) };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountTemplate: { group: { id: 2 } },
              loanProductsBasicDetails: [],
              groupsData: { activeClientMembers: [
                  { id: 7 },
                  { id: 8 }
                ] }
            })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansService },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: { formatDate: (): string => '01 January 2027' } },
        { provide: I18nService, useValue: {} },
        { provide: AlertService, useValue: { alert: jest.fn() } }
      ]
    });
    TestBed.overrideComponent(CreateGlimAccountComponent, {
      remove: {
        imports: [
          LoansAccountDetailsStepComponent,
          LoansAccountTermsStepComponent,
          LoansAccountChargesStepComponent,
          LoansActiveClientMembersComponent,
          LoansAccountScheduleStepComponent,
          LoansAccountDatatableStepComponent,
          LoansAccountPreviewStepComponent
        ]
      },
      add: {
        imports: [
          DetailsStepStub,
          TermsStepStub,
          ChargesStepStub,
          MembersStepStub,
          ScheduleStepStub,
          DatatableStepStub,
          PreviewStepStub
        ]
      }
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const fixture = TestBed.createComponent(CreateGlimAccountComponent);
    // the Preview step is only offered once the template of the picked product has arrived
    fixture.componentInstance.loansAccountProductTemplate = { product: { id: 1 }, currency: { code: 'USD' } };
    fixture.detectChanges();
    const submit = (): HTMLButtonElement =>
      fixture.debugElement.query(By.directive(PreviewStepStub)).nativeElement.querySelector('button');

    expect(submit().disabled).toBe(false);
    submit().click();
    fixture.detectChanges();
    expect(submit().disabled).toBe(true);
    expect(loansService.createGlimAccount).toHaveBeenCalledTimes(1);

    batchAnswer.next(GLIM_REFUSED);
    fixture.detectChanges();
    expect(submit().disabled).toBe(false);
  });
});
