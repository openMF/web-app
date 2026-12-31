/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { ProductsService } from '../../products.service';
import { LoanRateFormComponent } from './loan-rate-form.component';

const BASE = { id: 1, name: 'Base rate', percentage: 1.5, active: true };
const RISK = { id: 2, name: 'Risk premium', percentage: 0.75, active: true };

describe('LoanRateFormComponent', () => {
  const products = { createLoanRate: jest.fn(), updateLoanRate: jest.fn() };
  const pendingApproval = { handle: jest.fn() };
  let navigate: jest.SpyInstance;

  function open(data: Record<string, unknown>): LoanRateFormComponent {
    TestBed.configureTestingModule({
      imports: [
        LoanRateFormComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
        { provide: ProductsService, useValue: products },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: SettingsService, useValue: { language: { code: 'es' } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LoanRateFormComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    products.createLoanRate.mockReturnValue(of({ resourceId: 3 }));
    products.updateLoanRate.mockReturnValue(of({ resourceId: 1 }));
    pendingApproval.handle.mockReturnValue(false);
  });

  it('creates a rate for loans with a numeric percentage and opens it', () => {
    const component = open({ loanRates: [BASE] });
    component.loanRateForm.patchValue({ name: '  Green loan ', percentage: '0.25' as unknown as number });

    component.submit();

    expect(products.createLoanRate).toHaveBeenCalledWith({
      name: 'Green loan',
      percentage: 0.25,
      active: true,
      locale: 'es',
      productApply: 1
    });
    expect(navigate).toHaveBeenCalledWith([
      '/products/loan-rates',
      3
    ]);
  });

  it('updates the rate without the product type, which Fineract does not let change', () => {
    const component = open({ loanRate: BASE, loanRates: [
        BASE,
        RISK
      ] });
    component.loanRateForm.patchValue({ active: false });

    component.submit();

    expect(products.updateLoanRate).toHaveBeenCalledWith(1, {
      name: 'Base rate',
      percentage: 1.5,
      active: false,
      locale: 'es'
    });
  });

  it('rejects the name of another rate but accepts its own', () => {
    const component = open({ loanRate: BASE, loanRates: [
        BASE,
        RISK
      ] });
    const name = component.loanRateForm.controls.name;

    expect(name.valid).toBe(true);
    name.setValue(' risk PREMIUM ');
    expect(name.hasError('duplicate')).toBe(true);
  });

  it.each([
    [
      -1,
      false
    ],
    [
      0,
      true
    ],
    [
      1.25,
      true
    ],
    [
      1.255,
      false
    ],
    [
      123456789,
      false
    ]
  ])('checks a percentage of %d', (percentage: number, valid: boolean) => {
    const component = open({ loanRates: [] });
    component.loanRateForm.controls.percentage.setValue(percentage);

    expect(component.loanRateForm.controls.percentage.valid).toBe(valid);
  });

  it('sends one request when the form is submitted twice', () => {
    products.createLoanRate.mockReturnValue(new Subject());
    const component = open({ loanRates: [] });
    component.loanRateForm.patchValue({ name: 'Green loan', percentage: 1 });

    component.submit();
    component.submit();

    expect(products.createLoanRate).toHaveBeenCalledTimes(1);
  });

  it('does not open the rate while it waits for approval', () => {
    pendingApproval.handle.mockReturnValue(true);
    const component = open({ loanRates: [] });
    component.loanRateForm.patchValue({ name: 'Green loan', percentage: 1 });

    component.submit();

    expect(navigate).not.toHaveBeenCalled();
  });
});
