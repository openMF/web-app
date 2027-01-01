/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { AddCollateralComponent } from './add-collateral.component';

describe('AddCollateralComponent', () => {
  const LOAN_ID = '42';

  let fixture: ComponentFixture<AddCollateralComponent>;
  let loansServiceStub: { createLoanCollateral: jest.Mock };
  let navigate: jest.Mock;

  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

  beforeEach(() => {
    loansServiceStub = { createLoanCollateral: jest.fn(() => of({})) };

    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: LOAN_ID } }, pathFromRoot: [] } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isWorkingCapital: false, isLoanProduct: true, productType: { value: 'loans' } }
        },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });

    navigate = TestBed.inject(Router).navigate as jest.Mock;
    fixture = TestBed.createComponent(AddCollateralComponent);
    fixture.componentInstance.dataObject = { allowedCollateralTypes: [{ id: 48, name: 'NOMINEE' }] };
    fixture.detectChanges();
    fixture.componentInstance.collateralForm.patchValue({ collateralTypeId: 48, value: '1000', description: 'Gold' });
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  });

  it('adds the collateral once when Submit is clicked again before Fineract answers', () => {
    const added = new Subject<any>();
    loansServiceStub.createLoanCollateral.mockReturnValue(added);

    submitButton().click();
    submitButton().click();
    fixture.detectChanges();

    expect(loansServiceStub.createLoanCollateral).toHaveBeenCalledTimes(1);
    expect(loansServiceStub.createLoanCollateral).toHaveBeenCalledWith(LOAN_ID, {
      collateralTypeId: 48,
      value: '1000',
      description: 'Gold',
      locale: 'en'
    });
    expect(submitButton().disabled).toBe(true);

    added.next({ loanId: 42, resourceId: 3 });

    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('lets the user add the collateral again after Fineract refuses it', () => {
    const refused = new Subject<any>();
    loansServiceStub.createLoanCollateral.mockReturnValueOnce(refused).mockReturnValueOnce(of({ resourceId: 3 }));

    submitButton().click();
    // Render the pending state first, so only the error handler can enable Submit again.
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);
    refused.error(new Error('Refused'));
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);

    submitButton().click();

    expect(loansServiceStub.createLoanCollateral).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
