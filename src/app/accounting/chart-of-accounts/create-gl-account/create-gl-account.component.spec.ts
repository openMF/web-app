/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';

import { AccountingService } from '../../accounting.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { CreateGlAccountComponent } from './create-gl-account.component';

describe('CreateGlAccountComponent', () => {
  describe('when the account type changes', () => {
    const template = {
      assetHeaderAccountOptions: [{ id: 1, name: 'Assets' }],
      liabilityHeaderAccountOptions: [{ id: 2, name: 'Liabilities' }],
      allowedAssetsTagOptions: [{ id: 11, name: 'Asset tag' }],
      allowedLiabilitiesTagOptions: [{ id: 22, name: 'Liability tag' }]
    };

    function setupTemplate(parent = '') {
      TestBed.configureTestingModule({
        providers: [
          UntypedFormBuilder,
          { provide: AccountingService, useValue: {} },
          {
            provide: ActivatedRoute,
            useValue: {
              queryParamMap: of(convertToParamMap(parent ? { parent } : {})),
              data: of({ chartOfAccountsTemplate: template })
            }
          },
          { provide: Router, useValue: { navigate: jest.fn() } },
          { provide: ConfigurationWizardService, useValue: {} },
          { provide: PopoverService, useValue: {} },
          { provide: MatDialog, useValue: {} },
          { provide: PendingApprovalService, useValue: {} }
        ]
      });
      const component = TestBed.runInInjectionContext(() => new CreateGlAccountComponent());
      component.ngOnInit();
      return component;
    }

    it('clears the parent and the tag that belong to the previous type', () => {
      const component = setupTemplate();
      component.glAccountForm.patchValue({ type: 1 });
      component.glAccountForm.patchValue({ parentId: 1, tagId: 11 });

      component.glAccountForm.patchValue({ type: 2 });

      expect(component.glAccountForm.value.parentId).toBeUndefined();
      expect(component.glAccountForm.value.tagId).toBe('');
      expect(component.parentData).toEqual(template.liabilityHeaderAccountOptions);
    });

    it('keeps the parent and the tag when the new type still offers them', () => {
      const component = setupTemplate();
      component.glAccountForm.patchValue({ type: 1 });
      component.glAccountForm.patchValue({ parentId: 1, tagId: 11 });

      component.glAccountForm.patchValue({ type: 1 });

      expect(component.glAccountForm.value.parentId).toBe(1);
      expect(component.glAccountForm.value.tagId).toBe(11);
    });

    it('keeps a parent chosen up front when its type is picked', () => {
      const component = setupTemplate('1');

      component.glAccountForm.patchValue({ type: 1 });

      expect(component.glAccountForm.value.parentId).toBe(1);
    });
  });

  /** Fineract's answer when maker-checker queues the request for a checker. */
  const queuedResponse = { commandId: 42, rollbackTransaction: true };
  /** Fineract's answer when the account is created right away. */
  const createdResponse = { resourceId: 7 };

  function setup(response: any, pendingApproval: boolean) {
    const wizard = { showChartofAccounts: true, showChartofAccountsForm: false };
    const pendingApprovalService = { handle: jest.fn().mockReturnValue(pendingApproval) };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: AccountingService, useValue: { createGlAccount: jest.fn().mockReturnValue(of(response)) } },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(convertToParamMap({})),
            data: of({ chartOfAccountsTemplate: {} })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: PopoverService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: PendingApprovalService, useValue: pendingApprovalService }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateGlAccountComponent());
    component.ngOnInit();
    component.glAccountForm.patchValue({ type: 1, name: 'Cash', usage: 1, glCode: '100' });
    const openDialog = jest.spyOn(component, 'openDialog').mockImplementation(() => undefined);
    return { component, openDialog, pendingApprovalService, wizard };
  }

  it('opens the continue-setup dialog in pending-approval mode when the wizard request is queued', () => {
    const { component, openDialog, pendingApprovalService, wizard } = setup(queuedResponse, true);

    component.submit();

    expect(pendingApprovalService.handle).toHaveBeenCalledWith(queuedResponse);
    expect(openDialog).toHaveBeenCalledWith(true);
    expect(wizard.showChartofAccounts).toBe(false);
  });

  it('opens the continue-setup dialog normally when the wizard account is created', () => {
    const { component, openDialog, pendingApprovalService } = setup(createdResponse, false);

    component.submit();

    expect(pendingApprovalService.handle).toHaveBeenCalledWith(createdResponse);
    expect(openDialog).toHaveBeenCalledWith(false);
  });
});
