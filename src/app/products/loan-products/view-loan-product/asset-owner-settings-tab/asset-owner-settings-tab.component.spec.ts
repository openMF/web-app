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
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AssetOwnerAttribute } from 'app/loans/models/external-asset-owner.model';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { environment } from '../../../../../environments/environment';
import { AssetOwnerSettingsTabComponent } from './asset-owner-settings-tab.component';

describe('AssetOwnerSettingsTabComponent', () => {
  const options = [
    { attributeKey: 'SETTLEMENT_MODEL', attributeValues: [
        'DEFAULT_SETTLEMENT',
        'DELAYED_SETTLEMENT'
      ] },
    { attributeKey: 'EXCLUDED_TRANSACTION_TYPES', attributeValues: [
        'REPAYMENT',
        'BUY_DOWN_FEE'
      ], multiValue: true }
  ];
  const settlement = { attributeId: 3, attributeKey: 'SETTLEMENT_MODEL', attributeValue: 'DEFAULT_SETTLEMENT' };
  const excluded = {
    attributeId: 4,
    attributeKey: 'EXCLUDED_TRANSACTION_TYPES',
    attributeValue: 'REPAYMENT, BUY_DOWN_FEE'
  };

  let fixture: ComponentFixture<AssetOwnerSettingsTabComponent>;
  let component: AssetOwnerSettingsTabComponent;
  let service: Record<string, jest.Mock>;
  let pendingApproval: { handle: jest.Mock };
  const rbac = environment.productionModeEnableRBAC;

  function open(saved: AssetOwnerAttribute[], permissions = ['ALL_FUNCTIONS'], available = true) {
    environment.productionModeEnableRBAC = true;
    service = {
      retrieveLoanProductAttributeOptions: jest.fn(() =>
        available ? of(options) : throwError(() => new Error('404'))
      ),
      retrieveLoanProductAttributes: jest.fn(() => of(saved)),
      createLoanProductAttribute: jest.fn(() => of({ resourceId: 3 })),
      updateLoanProductAttribute: jest.fn(() => of({ resourceId: 3 })),
      deleteLoanProductAttribute: jest.fn(() => of({ resourceId: 3 }))
    };
    pendingApproval = { handle: jest.fn() };
    TestBed.configureTestingModule({
      imports: [
        AssetOwnerSettingsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({}) },
            parent: { snapshot: { paramMap: convertToParamMap({ productId: '7' }) } }
          }
        },
        { provide: ExternalAssetOwnerService, useValue: service },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
      ]
    });
    fixture = TestBed.createComponent(AssetOwnerSettingsTabComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  const [
    SETTLEMENT,
    EXCLUDED
  ] = [
    0,
    1
  ];
  const setting = (index: number) => component.settings()[index];

  it('lists the settings Fineract offers with their saved values', () => {
    open([excluded]);

    expect(setting(SETTLEMENT).saved).toBeNull();
    expect(setting(EXCLUDED).control.value).toEqual([
      'REPAYMENT',
      'BUY_DOWN_FEE'
    ]);
    expect(setting(EXCLUDED).options[1].label).toBe('Buy Down Fee');
  });

  it('creates a setting that was not set', () => {
    open([]);
    setting(SETTLEMENT).control.setValue('DELAYED_SETTLEMENT');
    component.save(setting(SETTLEMENT));

    expect(service.createLoanProductAttribute).toHaveBeenCalledWith('7', {
      attributeKey: 'SETTLEMENT_MODEL',
      attributeValue: 'DELAYED_SETTLEMENT'
    });
    expect(pendingApproval.handle).toHaveBeenCalled();
  });

  it('changes a saved setting and joins several values', () => {
    open([excluded]);
    setting(EXCLUDED).control.setValue([
      'BUY_DOWN_FEE',
      'REPAYMENT'
    ]);
    component.save(setting(EXCLUDED));

    expect(service.updateLoanProductAttribute).toHaveBeenCalledWith('7', 4, {
      attributeKey: 'EXCLUDED_TRANSACTION_TYPES',
      attributeValue: 'BUY_DOWN_FEE,REPAYMENT'
    });
  });

  it('does not send an empty setting', () => {
    open([excluded]);
    setting(EXCLUDED).control.setValue([]);
    component.save(setting(EXCLUDED));

    expect(service.updateLoanProductAttribute).not.toHaveBeenCalled();
  });

  it('removes a setting after confirmation and keeps unsaved choices in the others', () => {
    open([settlement]);
    setting(EXCLUDED).control.setValue(['REPAYMENT']);
    service.retrieveLoanProductAttributes.mockReturnValue(of([]));
    component.remove(setting(SETTLEMENT));

    expect(service.deleteLoanProductAttribute).toHaveBeenCalledWith('7', 3);
    expect(setting(SETTLEMENT).saved).toBeNull();
    expect(setting(EXCLUDED).control.value).toEqual(['REPAYMENT']);
  });

  it('stays locked until the saved value is read back, so it is not sent twice', () => {
    open([]);
    const readBack = new Subject<AssetOwnerAttribute[]>();
    service.retrieveLoanProductAttributes.mockReturnValue(readBack);
    const sent = setting(SETTLEMENT);
    sent.control.setValue('DELAYED_SETTLEMENT');
    component.save(sent);
    component.save(sent);

    expect(service.createLoanProductAttribute).toHaveBeenCalledTimes(1);
    expect(component.isSaving()).toBe(true);
    expect(sent.control.disabled).toBe(true);
    expect(setting(EXCLUDED).control.enabled).toBe(true);

    readBack.next([{ ...settlement, attributeValue: 'DELAYED_SETTLEMENT' }]);
    readBack.complete();

    expect(component.isSaving()).toBe(false);
    expect(setting(SETTLEMENT).saved?.attributeId).toBe(3);
    expect(setting(SETTLEMENT).control.enabled).toBe(true);
  });

  it('keeps the choice and unlocks the setting when Fineract refuses it', () => {
    open([]);
    const refused = new Subject<unknown>();
    service.createLoanProductAttribute.mockReturnValue(refused);
    setting(SETTLEMENT).control.setValue('DELAYED_SETTLEMENT');
    component.save(setting(SETTLEMENT));
    // rxjs rethrows the error in a timer, where the app reports it; the timer is dropped here.
    jest.useFakeTimers();
    refused.error(new Error('refused'));
    jest.clearAllTimers();
    jest.useRealTimers();

    expect(component.isSaving()).toBe(false);
    expect(setting(SETTLEMENT).control.enabled).toBe(true);
    expect(setting(SETTLEMENT).control.value).toBe('DELAYED_SETTLEMENT');
  });

  it('is read only without the permission to change it', () => {
    open([settlement], ['CREATE_EXTERNAL_ASSET_OWNER_LOAN_PRODUCT_ATTRIBUTE']);

    expect(setting(SETTLEMENT).control.disabled).toBe(true);
    expect(setting(EXCLUDED).control.enabled).toBe(true);
  });

  it('says when Fineract does not offer the settings', () => {
    open([], ['ALL_FUNCTIONS'], false);

    expect(fixture.nativeElement.textContent).toContain('assetOwner.hints.settingsUnavailable');
  });
});
