/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

jest.mock('jspdf', () => ({ jsPDF: class {} }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: (): void => undefined }));

import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeES from '@angular/common/locales/es';
import localeFR from '@angular/common/locales/fr';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  QueryList,
  forwardRef
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoansAccountChargesStepComponent } from '../../loans-account-stepper/loans-account-charges-step/loans-account-charges-step.component';
import { LoansAccountDatatableStepComponent } from '../../loans-account-stepper/loans-account-datatable-step/loans-account-datatable-step.component';
import { LoansAccountDetailsStepComponent } from '../../loans-account-stepper/loans-account-details-step/loans-account-details-step.component';
import { LoansAccountPreviewStepComponent } from '../../loans-account-stepper/loans-account-preview-step/loans-account-preview-step.component';
import { LoansAccountScheduleStepComponent } from '../../loans-account-stepper/loans-account-schedule-step/loans-account-schedule-step.component';
import { LoansAccountTermsStepComponent } from '../../loans-account-stepper/loans-account-terms-step/loans-account-terms-step.component';
import { LoansService } from '../../loans.service';
import { BulkJlgMembersComponent } from '../bulk-jlg-members/bulk-jlg-members.component';
import { JlgBatchResponse, JlgMember, JlgMemberLoan } from '../bulk-jlg-loans.model';
import { CreateBulkJlgLoansComponent } from './create-bulk-jlg-loans.component';

registerLocaleData(localeES);
registerLocaleData(localeFR);

const ASHA = { id: 4, displayName: 'Asha Rao' };
const BELA = { id: 5, displayName: 'Bela Nair' };

function loan(overrides: Partial<JlgMemberLoan>): JlgMemberLoan {
  return {
    member: ASHA,
    loanPurposeId: null,
    principal: 1000,
    numberOfRepayments: 12,
    interestRatePerPeriod: 2,
    externalId: null,
    linkAccountId: null,
    ...overrides
  };
}

describe('CreateBulkJlgLoansComponent', () => {
  let answer: Subject<JlgBatchResponse[]>;
  let http: { post: jest.Mock };
  let router: { navigate: jest.Mock };
  let alertService: { alert: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  let loanProductService: { initialize: jest.Mock };

  function create(
    loans: JlgMemberLoan[],
    choices: { details?: any; terms?: any; tranches?: any[]; template?: any; datatables?: any[] } = {}
  ) {
    answer = new Subject();
    http = { post: jest.fn(() => answer) };
    router = { navigate: jest.fn() };
    alertService = { alert: jest.fn() };
    pendingApproval = { handle: jest.fn(() => true) };
    loanProductService = { initialize: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountTemplate: { group: { id: 7, name: 'Lotus', clientMembers: [
                    ASHA,
                    BELA
                  ] } },
              loanProductsBasicDetails: [
                { id: 1, productType: 'loan', name: 'JLG' },
                { id: 2, productType: 'working-capital', name: 'WC' }
              ]
            })
          }
        },
        { provide: Router, useValue: router },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: LoanProductService, useValue: loanProductService },
        { provide: HttpClient, useValue: http },
        { provide: Dates, useValue: { formatDate: (date: unknown) => date && '15 January 2027' } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        LoansService
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateBulkJlgLoansComponent());
    component.setTemplate({
      product: { id: 1 },
      currency: { code: 'USD', decimalPlaces: 2 },
      calendarOptions: [{ id: 70 }],
      loanPurposeOptions: [{ id: 9, name: 'Seeds' }],
      ...choices.template
    });
    component.detailsStep = {
      productSelected: { id: 1 },
      loansAccountDetailsForm: { valid: true },
      loansAccountDetails: {
        productId: 1,
        loanPurposeId: 3,
        externalId: '',
        linkAccountId: '',
        submittedOnDate: new Date(2027, 0, 1),
        expectedDisbursementDate: new Date(2027, 0, 15),
        ...choices.details
      }
    } as any;
    const terms = {
      principalAmount: 1000,
      numberOfRepayments: 12,
      repaymentEvery: 2,
      loanTermFrequency: 24,
      repaymentFrequencyType: 1,
      interestRatePerPeriod: 2,
      ...choices.terms
    };
    component.termsStep = {
      isFloatingRate: false,
      selectedRates: [],
      loansAccountTermsForm: { valid: true, getRawValue: () => terms },
      loansAccountTerms: terms,
      disbursementData: { disbursementData: choices.tranches ?? [] }
    } as any;
    component.chargesStep = { loansAccountCharges: { charges: [{ chargeId: 6, amount: 5 }] } } as any;
    component.membersStep = { loans, isValid: loans.length > 0 } as any;
    if (choices.datatables) {
      const datatables = new QueryList<any>();
      datatables.reset(choices.datatables.map((payload) => ({ payload })));
      component.loanDatatables = datatables;
    }
    return component;
  }

  const bodies = (component: CreateBulkJlgLoansComponent) =>
    component.buildRequests().map((request: any) => JSON.parse(request.body));

  const created = (requestId: number): JlgBatchResponse => ({
    requestId,
    statusCode: 200,
    body: JSON.stringify({ loanId: 100 + requestId, resourceId: 100 + requestId })
  });

  it('offers the active members and only the term loan products', () => {
    const component = create([]);
    expect(component.members).toEqual([
      ASHA,
      BELA
    ]);
    expect(component.loanProductsBasicDetails.map((product) => product.id)).toEqual([1]);
  });

  it('uses the forms of a term loan, also after a working capital loan was viewed', () => {
    create([]);
    expect(loanProductService.initialize).toHaveBeenCalledWith('loan');
  });

  it('sends one JLG loan per picked member, each with its own terms', () => {
    const [
      asha,
      bela
    ] = bodies(
      create([
        loan({}),
        loan({
          member: BELA,
          principal: 800,
          numberOfRepayments: 18,
          interestRatePerPeriod: 1.5,
          loanPurposeId: 9,
          externalId: 'jlg-5',
          linkAccountId: 32
        })
      ])
    );
    expect(asha).toMatchObject({
      loanType: 'jlg',
      clientId: 4,
      groupId: 7,
      productId: 1,
      principal: 1000,
      numberOfRepayments: 12,
      loanTermFrequency: 24,
      interestRatePerPeriod: 2,
      loanPurposeId: 3,
      charges: [{ chargeId: 6, amount: 5 }]
    });
    expect(bela).toMatchObject({
      loanType: 'jlg',
      clientId: 5,
      groupId: 7,
      principal: 800,
      numberOfRepayments: 18,
      // The term follows the repayments of this loan: 18 repayments, one every 2 periods.
      loanTermFrequency: 36,
      interestRatePerPeriod: 1.5,
      loanPurposeId: 9,
      externalId: 'jlg-5',
      linkAccountId: 32
    });
  });

  it('links every loan to the meeting of the group when the user asked for it', () => {
    const loans = [
      loan({}),
      loan({ member: BELA })
    ];
    expect(
      bodies(create(loans, { terms: { syncRepaymentsWithMeeting: true } })).map((body) => body.calendarId)
    ).toEqual([
      70,
      70
    ]);
  });

  it('does not link the loans to the meeting unless asked', () => {
    expect(bodies(create([loan({})]))[0]).not.toHaveProperty('calendarId');
  });

  it('asks for a standing instruction only where the member has a linked account', () => {
    const component = create(
      [
        loan({ linkAccountId: 31 }),
        loan({ member: BELA })
      ],
      { details: { createStandingInstructionAtDisbursement: true } }
    );
    expect(bodies(component).map((body) => body.createStandingInstructionAtDisbursement)).toEqual([
      true,
      false
    ]);
  });

  it('keeps the shared rate when a loan has none of its own', () => {
    const rates = { rates: [{ id: 1 }], interestRatePerPeriod: 4 };
    expect(bodies(create([loan({ interestRatePerPeriod: null })], { terms: rates }))[0]).toMatchObject(rates);
  });

  it('sends the data table steps with every loan', () => {
    const payload = { registeredTableName: 'dt_loan', data: { a: 1 } };
    const component = create(
      [
        loan({}),
        loan({ member: BELA })
      ],
      { datatables: [payload] }
    );
    expect(bodies(component).map((body) => body.datatables)).toEqual([
      [payload],
      [payload]
    ]);
  });

  it('creates the loans in one transaction, sends them once and opens the group', () => {
    const component = create([
      loan({}),
      loan({ member: BELA })
    ]);
    component.submit();
    component.submit();
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post.mock.calls[0][0]).toBe('/batches?enclosingTransaction=true');
    expect(component.isCommandRunning()).toBe(true);
    answer.next([
      created(1),
      created(2)
    ]);
    expect(component.isCommandRunning()).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith([
      '/groups',
      7,
      'general'
    ]);
  });

  it('does not send the applications again while the group page is loading', () => {
    const component = create([loan({})]);
    component.submit();
    answer.next([created(1)]);
    component.submit();
    expect(http.post).toHaveBeenCalledTimes(1);
    // The page may be left: nothing is running any more.
    expect(component.isCommandRunning()).toBe(false);
  });

  it('names the member Fineract refused, stays on the page and can be sent again', () => {
    const component = create([
      loan({}),
      loan({ member: BELA })
    ]);
    component.submit();
    const reason = 'The principal is too high.';
    answer.next([
      {
        requestId: 2,
        statusCode: 400,
        body: JSON.stringify({
          defaultUserMessage: 'Validation errors exist.',
          errors: [{ defaultUserMessage: reason }]
        })
      }
    ]);
    expect(alertService.alert).toHaveBeenCalledWith({ type: 'error', message: `Bela Nair: ${reason}` });
    expect(router.navigate).not.toHaveBeenCalled();
    component.submit();
    expect(http.post).toHaveBeenCalledTimes(2);
  });

  it('shows a refusal without a readable body', () => {
    const component = create([loan({})]);
    component.submit();
    answer.next([{ requestId: 1, statusCode: 500, body: '<html>' }]);
    expect(alertService.alert).toHaveBeenCalledWith({ type: 'error', message: 'Asha Rao: 500' });
  });

  it('tells when the applications wait for a checker', () => {
    const component = create([loan({})]);
    component.submit();
    const pending = { commandId: 12, rollbackTransaction: true };
    answer.next([{ requestId: 1, statusCode: 200, body: JSON.stringify(pending) }]);
    expect(pendingApproval.handle).toHaveBeenCalledWith(pending, [
      '/groups',
      7,
      'general'
    ]);
    component.submit();
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      0,
      true
    ],
    [
      502,
      true
    ],
    [
      400,
      false
    ],
    [
      403,
      false
    ]
  ])('after an error %s, treats the outcome as unknown: %s', (status, unknown) => {
    const component = create([loan({})]);
    component.submit();
    answer.error(new HttpErrorResponse({ status }));
    expect(component.outcomeUnknown()).toBe(unknown);
    component.submit();
    // Sending again after an unknown outcome could create every loan twice.
    expect(http.post).toHaveBeenCalledTimes(unknown ? 1 : 2);
  });

  it('does not claim success when an answer is missing', () => {
    const component = create([
      loan({}),
      loan({ member: BELA })
    ]);
    component.submit();
    answer.next([created(1)]);
    expect(component.outcomeUnknown()).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('does not send the terms of the previous product while the new template loads', () => {
    const component = create([loan({})]);
    (component.detailsStep as any).productSelected = { id: 2 };
    component.submit();
    expect(component.applicationValid).toBe(false);
    expect(http.post).not.toHaveBeenCalled();
  });

  it('can be sent again after the requests could not be built', () => {
    const component = create([loan({})]);
    const build = jest.spyOn(TestBed.inject(LoansService), 'buildLoanRequestPayload');
    build.mockImplementationOnce(() => {
      throw new Error('Unable to convert "15/11/2027" into a date');
    });
    expect(() => component.submit()).toThrow('Unable to convert');
    expect(component.isCommandRunning()).toBe(false);
    expect(http.post).not.toHaveBeenCalled();
    component.submit();
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it('offers charges paid by account transfer only when every loan has a linked account', () => {
    expect(
      create([
        loan({ linkAccountId: 31 }),
        loan({ member: BELA })
      ]).everyLoanLinked
    ).toBe(false);
    TestBed.resetTestingModule();
    expect(create([loan({ linkAccountId: 31 })]).everyLoanLinked).toBe(true);
  });

  it('has no rate per loan when the rate floats or adds up chosen rates', () => {
    const component = create([loan({})]);
    expect(component.sharedInterestRate).toBe(2);
    (component.termsStep as any).selectedRates = [{ id: 1 }];
    expect(component.sharedInterestRate).toBeNull();
    (component.termsStep as any).selectedRates = [];
    (component.termsStep as any).isFloatingRate = true;
    expect(component.sharedInterestRate).toBeNull();
  });

  it('adds up the principals without float noise', () => {
    const component = create([
      loan({ principal: 0.1 }),
      loan({ member: BELA, principal: 0.2 })
    ]);
    expect(component.totalPrincipal).toBe(0.3);
  });

  it('shows the first loan until another member is chosen', () => {
    const component = create([
      loan({}),
      loan({ member: BELA })
    ]);
    expect(component.previewLoan?.member).toBe(ASHA);
    component.previewMemberId = 5;
    expect(component.previewLoan?.member).toBe(BELA);
  });
});

@Component({
  selector: 'mifosx-loans-account-details-step',
  template: '',
  providers: [{ provide: LoansAccountDetailsStepComponent, useExisting: forwardRef(() => DetailsStubComponent) }]
})
class DetailsStubComponent {
  @Input() loansAccountTemplate: unknown;
  @Input() loanProductsBasicDetails: unknown;
  @Input() loanPerMember: unknown;
  @Output() loansAccountProductTemplate = new EventEmitter<unknown>();
  productSelected = { id: 1 };
  loansAccountDetailsForm = new FormGroup({});
  loansAccountDetails = { productId: 1, submittedOnDate: '2027-01-01', expectedDisbursementDate: '2027-01-15' };
}

@Component({
  selector: 'mifosx-loans-account-terms-step',
  template: '',
  providers: [{ provide: LoansAccountTermsStepComponent, useExisting: forwardRef(() => TermsStubComponent) }]
})
class TermsStubComponent {
  @Input() loansAccountProductTemplate: unknown;
  @Input() loansAccountTemplate: unknown;
  @Input() allowMeetingSync: unknown;
  @Input() loanPerMember: unknown;
  isFloatingRate = false;
  selectedRates: unknown[] = [];
  disbursementData = { disbursementData: [] as unknown[] };
  loansAccountTermsForm = new FormGroup({ repaymentEvery: new FormControl(1) });
  get loansAccountTerms() {
    return this.loansAccountTermsForm.getRawValue();
  }
}

@Component({
  selector: 'mifosx-bulk-jlg-members',
  template: '',
  providers: [{ provide: BulkJlgMembersComponent, useExisting: forwardRef(() => MembersStubComponent) }]
})
class MembersStubComponent {
  @Input() members: JlgMember[];
  @Input() productTemplate: unknown;
  @Input() principal: unknown;
  @Input() numberOfRepayments: unknown;
  @Input() interestRatePerPeriod: unknown;
  @Input() principalFromTranches: unknown;
  isValid = true;
  loans: JlgMemberLoan[] = [];
}

@Component({
  selector: 'mifosx-loans-account-preview-step',
  template: '<button data-testid="submit" [disabled]="submitting" (click)="submitEvent.emit()"></button>'
})
class PreviewStubComponent {
  @Input() loansAccountTemplate: unknown;
  @Input() loansAccountProductTemplate: unknown;
  @Input() loansAccount: unknown;
  @Input() loanRates: unknown;
  @Input() loanProductsBasicDetails: unknown;
  @Input() submitting: boolean;
  @Input() cancelLink: unknown;
  @Output() submitEvent = new EventEmitter<void>();
}

describe('CreateBulkJlgLoansComponent on screen', () => {
  let fixture: ComponentFixture<CreateBulkJlgLoansComponent>;
  let wizard: CreateBulkJlgLoansComponent;
  let posts: { url: string; body: any; answer: Subject<any> }[];
  let settings: { language: { code: string }; dateFormat: string; decimals: number };
  let dialogAnswer: { data: { value: { date: Date } } } | null;
  // setup-jest.ts replaces localStorage with jest.fn() mocks, so the stored UI language is stubbed on getItem.
  const getItem = localStorage.getItem as jest.Mock;

  afterEach(() => getItem.mockReset());

  beforeEach(() => {
    posts = [];
    settings = { language: { code: 'en' }, dateFormat: 'yyyy-MM-dd', decimals: 2 };
    TestBed.configureTestingModule({
      imports: [
        CreateBulkJlgLoansComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: {} },
            data: of({
              loansAccountTemplate: { group: { id: 7, name: 'Lotus' }, calendarOptions: [{ id: 70 }] },
              loanProductsBasicDetails: []
            })
          }
        },
        // The group page never finishes loading in these tests.
        { provide: Router, useValue: { navigate: () => new Promise<boolean>(() => undefined) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogAnswer) }) } },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: LoanProductService, useValue: { initialize: jest.fn() } },
        {
          provide: HttpClient,
          useValue: {
            post: (url: string, body: unknown) => {
              const answer = new Subject<any>();
              posts.push({ url, body, answer });
              return answer;
            }
          }
        },
        { provide: SettingsService, useValue: settings },
        LoansService
      ]
    });
    TestBed.overrideComponent(CreateBulkJlgLoansComponent, {
      remove: {
        imports: [
          FaIconComponent,
          LoansAccountDetailsStepComponent,
          LoansAccountTermsStepComponent,
          LoansAccountDatatableStepComponent,
          LoansAccountPreviewStepComponent,
          BulkJlgMembersComponent
        ]
      },
      add: {
        imports: [
          DetailsStubComponent,
          TermsStubComponent,
          MembersStubComponent,
          PreviewStubComponent
        ],
        schemas: [NO_ERRORS_SCHEMA]
      }
    });
    TestBed.overrideComponent(LoansAccountChargesStepComponent, { set: { template: '', imports: [] } });
    TestBed.overrideComponent(LoansAccountScheduleStepComponent, {
      set: {
        template: `<button data-testid="generate" (click)="showRepaymentInfo()"></button>
          <p data-testid="schedule">{{ $any(repaymentScheduleDetails)?.totalPrincipalExpected }}</p>`,
        imports: []
      }
    });
    fixture = TestBed.createComponent(CreateBulkJlgLoansComponent);
    wizard = fixture.componentInstance;
    fixture.detectChanges();
    setLoans(loan({}), loan({ member: BELA, principal: 500 }));
    chooseProduct(1, []);
  });

  function refresh(): void {
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
  }

  function chooseProduct(id: number, charges: { id: number; amount: number }[]): void {
    (wizard.detailsStep as unknown as DetailsStubComponent).productSelected = { id };
    wizard.setTemplate({
      product: { id },
      currency: { code: 'USD', decimalPlaces: 2 },
      chargeOptions: [],
      charges
    });
    refresh();
  }

  /** Charges in the request for the schedule of the member shown. */
  function requestedCharges(): { chargeId: number; amount: number }[] {
    click('generate');
    return posts[posts.length - 1].body.charges;
  }

  function setLoans(...loans: JlgMemberLoan[]): void {
    (wizard.membersStep as unknown as MembersStubComponent).loans = loans;
    refresh();
  }

  const element = <T extends HTMLElement>(id: string): T =>
    fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const shown = () => element('schedule').textContent?.trim();

  function click(id: string): void {
    element<HTMLButtonElement>(id).click();
    fixture.detectChanges();
  }

  function respond(index: number, body: unknown): void {
    posts[index].answer.next(body);
    fixture.detectChanges();
  }

  it('drops the schedule when the principal of the member changes', () => {
    click('generate');
    respond(0, { totalPrincipalExpected: 1000 });
    expect(shown()).toBe('1000');

    setLoans(loan({ principal: 800 }), loan({ member: BELA, principal: 500 }));
    expect(shown()).toBe('');

    click('generate');
    expect(posts[1].body.principal).toBe(800);
    respond(1, { totalPrincipalExpected: 800 });
    expect(shown()).toBe('800');
  });

  it('drops the schedule when a term of all loans changes', () => {
    click('generate');
    respond(0, { totalPrincipalExpected: 1000 });
    (wizard.termsStep as unknown as TermsStubComponent).loansAccountTermsForm.setValue({ repaymentEvery: 2 });
    refresh();
    expect(shown()).toBe('');
  });

  it('ignores a calculation that was still running when the terms changed', () => {
    click('generate');
    setLoans(loan({ principal: 800 }));
    respond(0, { totalPrincipalExpected: 1000 });
    expect(shown()).toBe('');
    expect(posts[0].answer.observed).toBe(false);
  });

  it('keeps the schedule while the terms of the shown member stay the same', () => {
    click('generate');
    respond(0, { totalPrincipalExpected: 1000 });
    setLoans(loan({ externalId: 'jlg-4' }), loan({ member: BELA, principal: 700 }));
    expect(shown()).toBe('1000');
  });

  it('never shows the schedule of one member for another with the same terms', () => {
    setLoans(loan({}), loan({ member: BELA }));
    click('generate');
    respond(0, { totalPrincipalExpected: 1000 });
    wizard.previewMemberId = BELA.id;
    refresh();
    expect(shown()).toBe('');
  });

  it('replaces the charges of the previous product with those of the new one', () => {
    chooseProduct(2, [{ id: 6, amount: 5 }]);
    expect(requestedCharges()).toMatchObject([{ chargeId: 6, amount: 5 }]);
    chooseProduct(3, [{ id: 9, amount: 7 }]);
    expect(requestedCharges()).toMatchObject([{ chargeId: 9, amount: 7 }]);
  });

  it('has no charges after a change to a product without any', () => {
    chooseProduct(2, [{ id: 6, amount: 5 }]);
    chooseProduct(3, []);
    expect(requestedCharges()).toEqual([]);
  });

  it('keeps an edited charge while the product stays the same', () => {
    chooseProduct(2, [{ id: 6, amount: 5 }]);
    wizard.chargesStep.chargesDataSource = [{ chargeId: 6, amount: 8 }];
    setLoans(loan({ principal: 800, linkAccountId: 31 }));
    chooseProduct(2, [{ id: 6, amount: 5 }]);
    expect(requestedCharges()).toMatchObject([{ chargeId: 6, amount: 8 }]);
  });

  it.each([
    { language: 'en', dateFormat: 'yyyy-MM-dd', month: 11, day: 5, sent: '2027-11-05' },
    { language: 'en', dateFormat: 'dd/MM/yyyy', month: 11, day: 15, sent: '15/11/2027' },
    { language: 'en', dateFormat: 'dd/MM/yyyy', month: 11, day: 5, sent: '05/11/2027' },
    { language: 'fr', dateFormat: 'dd MMMM yyyy', month: 2, day: 15, sent: '15 février 2027' },
    { language: 'es', dateFormat: 'dd MMMM yyyy', month: 11, day: 5, sent: '05 noviembre 2027' }
  ])('sends the due date picked for a charge as $sent ($language, $dateFormat)', (example) => {
    const { language, dateFormat, month, day, sent } = example;
    getItem.mockImplementation((key: string) => (key === 'mifosXLanguage' ? JSON.stringify({ code: language }) : null));
    settings.language = { code: language };
    settings.dateFormat = dateFormat;
    chooseProduct(2, [{ id: 6, amount: 5 }]);
    const fee = { chargeId: 6, amount: 5, chargeTimeType: { value: 'Specified due date' } };
    wizard.chargesStep.chargesDataSource = [fee];
    dialogAnswer = { data: { value: { date: new Date(2027, month - 1, day) } } };
    wizard.chargesStep.editChargeDate(fee);
    refresh();

    expect(requestedCharges()).toEqual([{ chargeId: 6, amount: 5, dueDate: sent }]);
    click('submit');
    const batch = posts[posts.length - 1].body;
    expect(batch.map((request: any) => JSON.parse(request.body).charges[0].dueDate)).toEqual([
      sent,
      sent
    ]);
  });

  it('keeps Submit disabled after the loans were created, while the group page is loading', () => {
    click('submit');
    expect(element<HTMLButtonElement>('submit').disabled).toBe(true);
    respond(0, [
      { requestId: 1, statusCode: 200, body: '{"loanId":101}' },
      { requestId: 2, statusCode: 200, body: '{"loanId":102}' }
    ]);
    expect(element<HTMLButtonElement>('submit').disabled).toBe(true);
    click('submit');
    expect(posts.length).toBe(1);
  });

  it('enables Submit again after a refusal', () => {
    click('submit');
    respond(0, [{ requestId: 1, statusCode: 400, body: '{}' }]);
    expect(element<HTMLButtonElement>('submit').disabled).toBe(false);
    click('submit');
    expect(posts.length).toBe(2);
  });
});
