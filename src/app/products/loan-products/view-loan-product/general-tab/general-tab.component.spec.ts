/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCopy, faEdit } from '@fortawesome/free-solid-svg-icons';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoanProductSummaryComponent } from '../../common/loan-product-summary/loan-product-summary.component';
import { LoanProductService } from '../../services/loan-product.service';
import { GeneralTabComponent } from './general-tab.component';
import { ProductRulesComponent } from './product-rules/product-rules.component';
import { RepaymentEstimatorComponent } from './repayment-estimator/repayment-estimator.component';

@Component({ selector: 'mifosx-loan-product-summary', template: '{{ showName() }}' })
class SummaryStubComponent {
  readonly action = input<string>();
  readonly showName = input<boolean>();
  readonly loanProduct = input<any>();
  readonly useDueForRepaymentsConfigurations = input<boolean>();
  readonly paymentAllocations = input<any>();
  readonly creditAllocations = input<any>();
  readonly supportedInterestRefundTypes = input<any>();
  readonly supportedFeeRefundTypes = input<any>();
}

@Component({ selector: 'mifosx-repayment-estimator', template: '' })
class EstimatorStubComponent {
  readonly product = input<any>();
}

@Component({ selector: 'mifosx-product-rules', template: '' })
class RulesStubComponent {
  readonly product = input<any>();
}

describe('LoanProduct GeneralTabComponent', () => {
  function create(isLoanProduct: boolean): ComponentFixture<GeneralTabComponent> {
    const loanProduct = {
      name: 'Personal Loan',
      shortName: 'PL01',
      currency: { code: 'USD', name: 'US Dollar' },
      allowAttributeOverrides: { amortizationType: true }
    };
    TestBed.configureTestingModule({
      imports: [
        GeneralTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ loanProduct }) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: LoanProductService, useValue: { isLoanProduct, productType: { value: 'loan' } } }
      ]
    }).overrideComponent(GeneralTabComponent, {
      remove: {
        imports: [
          LoanProductSummaryComponent,
          ProductRulesComponent,
          RepaymentEstimatorComponent
        ]
      },
      add: {
        imports: [
          EstimatorStubComponent,
          RulesStubComponent,
          SummaryStubComponent
        ]
      }
    });
    TestBed.inject(FaIconLibrary).addIcons(faCopy, faEdit);
    const fixture = TestBed.createComponent(GeneralTabComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the estimate and the rules above all settings of a loan product', () => {
    const page: HTMLElement = create(true).nativeElement;
    expect(page.querySelector('h2').textContent).toBe('Personal Loan');
    expect(page.querySelector('mifosx-repayment-estimator')).not.toBeNull();
    expect(page.querySelector('mifosx-product-rules')).not.toBeNull();
    expect(page.querySelector('mifosx-loan-product-summary').textContent).toBe('false');
  });

  it('keeps only the settings for a working capital product', () => {
    const page: HTMLElement = create(false).nativeElement;
    expect(page.querySelector('mifosx-repayment-estimator')).toBeNull();
    expect(page.querySelector('mifosx-product-rules')).toBeNull();
    expect(page.querySelector('mifosx-loan-product-summary').textContent).toBe('true');
  });

  it('offers edit and clone', () => {
    const buttons = [...create(true).nativeElement.querySelectorAll('.actions button')];
    expect(buttons.map((button: HTMLElement) => button.textContent.trim())).toEqual([
      'labels.buttons.Edit',
      'labels.buttons.Clone'
    ]);
  });
});
