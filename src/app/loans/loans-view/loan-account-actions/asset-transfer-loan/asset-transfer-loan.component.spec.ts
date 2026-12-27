/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { AssetTransferCommand } from 'app/loans/models/external-asset-owner.model';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { AssetTransferLoanComponent } from './asset-transfer-loan.component';

describe('AssetTransferLoanComponent', () => {
  let fixture: ComponentFixture<AssetTransferLoanComponent>;
  let component: AssetTransferLoanComponent;
  let response: Subject<unknown>;
  let service: { executeExternalAssetOwnerLoanCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  function open(action: string, commands: AssetTransferCommand[], delayedSettlement: boolean | null = false) {
    response = new Subject();
    service = { executeExternalAssetOwnerLoanCommand: jest.fn(() => response) };
    router = { navigate: jest.fn() };
    pendingApproval = { handle: jest.fn() };
    TestBed.configureTestingModule({
      imports: [
        AssetTransferLoanComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '5', action } }, pathFromRoot: [] } },
        { provide: Router, useValue: router },
        { provide: LoansService, useValue: {} },
        { provide: LoanProductService, useValue: { productType: { value: 'loan' } } },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: ExternalAssetOwnerService, useValue: service },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: Dates, useValue: { formatDate: () => '02 December 2026' } },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            businessDate: new Date(2026, 11, 2),
            maxAllowedDate: new Date(2030, 0, 1)
          }
        }
      ]
    });
    fixture = TestBed.createComponent(AssetTransferLoanComponent);
    component = fixture.componentInstance;
    component.dataObject = { transfers: [], delayedSettlement, current: null, commands, waitingWithoutCancel: false };
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const sentCommand = () => service.executeExternalAssetOwnerLoanCommand.mock.calls[0][2];

  it('sells to the intermediary with the values of the form', () => {
    open('Sell to Intermediary', ['intermediarySale'], true);
    component.saleLoanForm.patchValue({ purchasePriceRatio: 0.98, ownerExternalId: 'Northbank' });
    component.submit();

    expect(service.executeExternalAssetOwnerLoanCommand).toHaveBeenCalledWith(
      '5',
      {
        settlementDate: '02 December 2026',
        purchasePriceRatio: 0.98,
        transferExternalId: '',
        ownerExternalId: 'Northbank',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      'intermediarySale'
    );
    expect(component.permission).toBe('INTERMEDIARYSALE_LOAN');
  });

  it('turns Sell Loan of the menu into the intermediary sale when that has to come first', () => {
    open('Sell Loan', ['intermediarySale'], true);

    expect(component.command).toBe('intermediarySale');
    expect(text()).toContain('assetOwner.hints.intermediarySale');
  });

  it('sells directly to the investor', () => {
    open('Sell Loan', ['sale']);
    component.submit();

    expect(sentCommand()).toBe('sale');
    expect(component.permission).toBe('SALE_LOAN');
    expect(component.saleHint).toBeNull();
  });

  it('buys back with only a date and a transfer id', () => {
    open(
      'Buy Back Loan',
      [
        'sale',
        'buyback'
      ],
      true
    );
    component.submit();

    expect(sentCommand()).toBe('buyback');
    expect(Object.keys(component.saleLoanForm.controls)).toEqual([
      'settlementDate',
      'transferExternalId'
    ]);
    expect(component.permission).toBe('BUYBACK_LOAN');
  });

  it('explains when Fineract does not accept the action now', () => {
    open('Buy Back Loan', ['cancel']);
    component.submit();

    expect(text()).toContain('assetOwner.hints.notAvailable');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(service.executeExternalAssetOwnerLoanCommand).not.toHaveBeenCalled();
  });

  it('explains when the settlement model could not be loaded', () => {
    open('Sell Loan', [], null);

    expect(text()).toContain('assetOwner.hints.settlementUnknown');
  });

  it('sends the request once and reports the response', () => {
    open('Sell Loan', ['sale']);
    component.submit();
    component.submit();
    const queued = { commandId: 9, rollbackTransaction: true };
    response.next(queued);
    response.complete();

    expect(service.executeExternalAssetOwnerLoanCommand).toHaveBeenCalledTimes(1);
    expect(pendingApproval.handle).toHaveBeenCalledWith(queued);
    expect(router.navigate).toHaveBeenCalled();
  });

  it('can be sent again after Fineract refused it', () => {
    open('Sell Loan', ['sale']);
    // rxjs rethrows the error in a timer, where the app reports it; the timer is dropped here.
    jest.useFakeTimers();
    component.submit();
    response.error(new Error('refused'));
    jest.clearAllTimers();
    jest.useRealTimers();

    expect(component.isSubmitting).toBe(false);
  });
});
