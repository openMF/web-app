/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { SimpleChange } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';

import { BulkJlgMembersComponent } from './bulk-jlg-members.component';

const MEMBERS = [
  { id: 4, displayName: 'Asha Rao', accountNo: '000000004' },
  { id: 5, displayName: 'Bela Nair', accountNo: '000000005' }
];

/** GET /loans/template?templateType=jlgbulk&productId=.. */
function template(overrides: any = {}) {
  return {
    currency: { code: 'USD', decimalPlaces: 2 },
    principal: 1000,
    numberOfRepayments: 12,
    interestRatePerPeriod: 2,
    product: { id: 1, minPrincipal: 100, maxPrincipal: 5000, minNumberOfRepayments: 6, maxNumberOfRepayments: 24 },
    accountLinkingOptions: [
      { id: 31, clientId: 4, accountNo: '000000031', productName: 'Savings' },
      { id: 32, clientId: 5, accountNo: '000000032', productName: 'Savings' }
    ],
    ...overrides
  };
}

/** Second loan of Bela, whose borrower cycle proposes other terms. */
const CYCLE = {
  product: { id: 1, useBorrowerCycle: true, minPrincipal: 100, maxPrincipal: 5000 },
  memberVariations: {
    4: { principal: 1000, numberOfRepayments: 12, interestRatePerPeriod: 2 },
    5: { principal: 8000, numberOfRepayments: 18, interestRatePerPeriod: 1.5 }
  }
};

describe('BulkJlgMembersComponent', () => {
  let fixture: ComponentFixture<BulkJlgMembersComponent>;
  let component: BulkJlgMembersComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        BulkJlgMembersComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: CdkStepper, useValue: { next: jest.fn(), previous: jest.fn() } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    fixture = TestBed.createComponent(BulkJlgMembersComponent);
    component = fixture.componentInstance;
  });

  /** Sets inputs the way the wizard does. */
  function set(inputs: Record<string, unknown>) {
    Object.entries(inputs).forEach(
      ([
        name,
        value
      ]) => fixture.componentRef.setInput(name, value)
    );
    fixture.detectChanges();
  }

  function start(productTemplate = template()) {
    set({ members: MEMBERS, productTemplate, principal: 1000, numberOfRepayments: 12, interestRatePerPeriod: 2 });
  }

  function select(...indexes: number[]) {
    indexes.forEach((index) => (component.rows[index].selected = true));
  }

  it('starts with nobody picked and asks for at least one member', () => {
    start();
    expect(component.loans).toEqual([]);
    expect(component.isValid).toBe(false);
    select(0);
    expect(component.isValid).toBe(true);
    expect(component.loans.map((loan) => loan.member.id)).toEqual([4]);
  });

  it('gives a member the terms of the Terms step, and follows them until the member has their own', () => {
    start();
    select(0, 1);
    const own = component.rows[1].form.controls.principal;
    own.setValue(700);
    own.markAsDirty();
    set({ principal: 2000, numberOfRepayments: 10 });
    expect(component.loans.map((loan) => loan.principal)).toEqual([
      2000,
      700
    ]);
    expect(component.loans.map((loan) => loan.numberOfRepayments)).toEqual([
      10,
      10
    ]);
  });

  it('proposes the terms of the borrower cycle of each member', () => {
    start(template(CYCLE));
    select(0, 1);
    expect(component.loans[0]).toMatchObject({ principal: 1000, numberOfRepayments: 12, interestRatePerPeriod: 2 });
    expect(component.loans[1]).toMatchObject({ principal: 8000, numberOfRepayments: 18, interestRatePerPeriod: 1.5 });
    // Fineract checks the range of the cycle, so the range of the product does not apply.
    expect(component.isValid).toBe(true);
  });

  it('prefers a value entered in the Terms step over the borrower cycle', () => {
    start(template(CYCLE));
    select(0, 1);
    set({ principal: 1500 });
    expect(component.loans.map((loan) => loan.principal)).toEqual([
      1500,
      1500
    ]);
    expect(component.loans[1].numberOfRepayments).toBe(18);
  });

  it.each([
    [
      'principal',
      99
    ],
    [
      'principal',
      5001
    ],
    [
      'principal',
      null
    ],
    [
      'numberOfRepayments',
      25
    ],
    [
      'numberOfRepayments',
      7.5
    ],
    [
      'interestRatePerPeriod',
      -1
    ]
  ] as const)('does not accept a member with %s %s', (term, value) => {
    start();
    select(0);
    component.rows[0].form.controls[term].setValue(value);
    expect(component.isValid).toBe(false);
  });

  it('does not check the members who are not picked', () => {
    start();
    select(0);
    component.rows[1].form.controls.principal.setValue(null);
    expect(component.isValid).toBe(true);
  });

  it('refuses a principal that rounds to zero in the currency', () => {
    start(template({ product: { id: 1 } }));
    select(0);
    component.rows[0].form.controls.principal.setValue(0.001);
    expect(component.isValid).toBe(false);
    component.rows[0].form.controls.principal.setValue(0.01);
    expect(component.isValid).toBe(true);
  });

  it('offers each member only their own savings accounts', () => {
    start();
    expect(component.savingsOptions(MEMBERS[0]).map((account) => account.id)).toEqual([31]);
    expect(component.savingsOptions(MEMBERS[1]).map((account) => account.id)).toEqual([32]);
  });

  it('starts over when another product is picked', () => {
    start();
    select(0);
    const { form } = component.rows[0];
    form.setValue({
      loanPurposeId: 9,
      principal: 700,
      numberOfRepayments: 8,
      interestRatePerPeriod: 3,
      externalId: 'jlg-1',
      linkAccountId: 31
    });
    form.markAllAsTouched();
    Object.values(form.controls).forEach((control) => control.markAsDirty());
    set({ productTemplate: template({ product: { id: 2 }, principal: 300 }), principal: 300 });
    expect(component.loans).toEqual([
      {
        member: MEMBERS[0],
        loanPurposeId: null,
        principal: 300,
        numberOfRepayments: 12,
        interestRatePerPeriod: 2,
        externalId: 'jlg-1',
        linkAccountId: null
      }
    ]);
  });

  it('does not ask for a rate the loans can not have on their own', () => {
    start();
    select(0);
    set({ interestRatePerPeriod: null });
    expect(component.loans[0].interestRatePerPeriod).toBeNull();
    expect(component.isValid).toBe(true);
    expect(fixture.nativeElement.querySelector('[formControlName="interestRatePerPeriod"]')).toBeNull();
  });

  it('keeps the principal of the tranches for every loan', () => {
    start(template(CYCLE));
    select(1);
    set({ principalFromTranches: true });
    expect(component.loans[0].principal).toBe(1000);
    expect(component.rows[1].form.controls.principal.disabled).toBe(true);
    expect(component.isValid).toBe(true);
  });

  it('picks everyone at once and shows the terms of the picked members only', () => {
    start();
    expect(fixture.nativeElement.querySelectorAll('[formControlName="principal"]')).toHaveLength(0);
    const all: HTMLInputElement = fixture.nativeElement.querySelector('mat-checkbox input');
    all.click();
    fixture.detectChanges();
    expect(component.loans).toHaveLength(2);
    expect(fixture.nativeElement.querySelectorAll('[formControlName="principal"]')).toHaveLength(2);
  });

  it('keeps the picked members when an input that is not the member list changes', () => {
    start();
    select(1);
    component.principal = 900;
    component.ngOnChanges({ principal: new SimpleChange(1000, 900, false) });
    expect(component.loans.map((loan) => loan.member.id)).toEqual([5]);
  });
});
