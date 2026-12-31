/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDollarSign, faStop, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AssetTransferState } from 'app/loans/models/external-asset-owner.model';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { environment } from '../../../../environments/environment';
import { ExternalAssetOwnerTabComponent } from './external-asset-owner-tab.component';

describe('ExternalAssetOwnerTabComponent', () => {
  let fixture: ComponentFixture<ExternalAssetOwnerTabComponent>;
  let router: { navigate: jest.Mock; navigateByUrl: jest.Mock; url: string };
  let service: { executeExternalAssetOwnerTransferCommand: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  const route = { data: null as any };
  const rbac = environment.productionModeEnableRBAC;

  function open(state: Partial<AssetTransferState>, permissions = ['ALL_FUNCTIONS']) {
    environment.productionModeEnableRBAC = true;
    router = { navigate: jest.fn(), navigateByUrl: jest.fn(() => Promise.resolve(true)), url: '/loan' };
    service = { executeExternalAssetOwnerTransferCommand: jest.fn(() => of({ commandId: 4 })) };
    pendingApproval = { handle: jest.fn() };
    route.data = of({
      activeTransferData: null,
      transferState: {
        transfers: [],
        delayedSettlement: false,
        current: null,
        commands: [],
        waitingWithoutCancel: false,
        ...state
      }
    });
    TestBed.configureTestingModule({
      imports: [
        ExternalAssetOwnerTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: LoanProductService, useValue: { productType: { value: 'loan' } } },
        { provide: ExternalAssetOwnerService, useValue: service },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ cancel: true }) }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faDollarSign, faStop, faTrash);
    fixture = TestBed.createComponent(ExternalAssetOwnerTabComponent);
    fixture.detectChanges();
  }

  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  const buttons = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.transfer-actions button'));
  const labels = () => buttons().map((button) => button.textContent.trim());

  it('offers the next steps of a loan held by an intermediary', () => {
    open({ delayedSettlement: true, commands: [
        'sale',
        'buyback'
      ] });

    expect(labels()).toEqual([
      'assetOwner.buttons.sellToInvestor',
      'labels.buttons.Buy Back Loan'
    ]);
  });

  it('opens the intermediary sale', () => {
    open({ delayedSettlement: true, commands: ['intermediarySale'] });
    buttons()[0].click();

    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../actions',
        'Sell to Intermediary'
      ],
      {
        queryParams: { productType: 'loan' },
        relativeTo: TestBed.inject(ActivatedRoute)
      }
    );
  });

  it('checks the permission of each action', () => {
    open(
      { commands: [
          'sale',
          'buyback'
        ] },
      ['BUYBACK_LOAN']
    );

    expect(labels()).toEqual(['labels.buttons.Buy Back Loan']);
  });

  it('says that a waiting intermediary sale can not be cancelled', () => {
    open({ delayedSettlement: true, waitingWithoutCancel: true });

    expect(labels()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('assetOwner.hints.waitingWithoutCancel');
  });

  it('says when the settlement model could not be loaded', () => {
    open({ delayedSettlement: null });

    expect(labels()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('assetOwner.hints.settlementUnknown');
  });

  it('still shows the transfers when only some could be loaded, with a retry', () => {
    open({
      transfers: [{ transferId: 8, status: 'ACTIVE', owner: { externalId: 'Investor' } }],
      transfersIncomplete: true
    });

    expect(labels()).toEqual([]);
    expect(fixture.nativeElement.querySelectorAll('tr[mat-row]').length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('assetOwner.hints.transfersIncomplete');
    const retry = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('button')).find((button) =>
      button.textContent.includes('labels.buttons.Retry')
    );
    retry.click();
    expect(router.navigateByUrl).toHaveBeenCalled();
  });

  it('lists the transfers the actions were worked out from', () => {
    const transfers = [{ transferId: 8, status: 'PENDING' as const, owner: { externalId: 'Investor' } }];
    open({ transfers, current: transfers[0] });

    expect(fixture.componentInstance.loanTransfersData).toBe(transfers);
  });

  it('cancels a waiting buyback and reports the response', () => {
    open({
      commands: ['cancel'],
      current: { transferId: 8, status: 'BUYBACK', transferExternalId: 'T-8', owner: { externalId: 'Investor' } }
    });
    expect(labels()).toEqual(['assetOwner.buttons.cancelBuyBack']);
    buttons()[0].click();

    expect(service.executeExternalAssetOwnerTransferCommand).toHaveBeenCalledWith(
      8,
      { transferExternalId: 'T-8' },
      'cancel'
    );
    expect(pendingApproval.handle).toHaveBeenCalledWith({ commandId: 4 });
  });
});
