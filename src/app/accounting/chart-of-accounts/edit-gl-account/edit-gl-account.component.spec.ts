/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faClose } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AccountingService } from '../../accounting.service';
import { EditGlAccountComponent } from './edit-gl-account.component';

describe('EditGlAccountComponent', () => {
  const baseTemplate: Record<string, unknown> = {
    id: 129,
    name: 'XYZ_DUE FROM PAYMENT PARTNERS',
    glCode: '12900',
    manualEntriesAllowed: true,
    type: { id: 1, value: 'ASSET' },
    usage: { id: 1, value: 'DETAIL' },
    accountTypeOptions: [{ id: 1, value: 'ASSET' }],
    usageOptions: [{ id: 1, value: 'DETAIL' }],
    assetHeaderAccountOptions: [],
    allowedAssetsTagOptions: []
  };

  async function renderWithTemplate(glAccountAndChartOfAccountsTemplate: Record<string, unknown>) {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        EditGlAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ glAccountAndChartOfAccountsTemplate }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountingService, useValue: { updateGlAccount: jest.fn(() => of({ resourceId: 129 })) } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faClose);

    const fixture: ComponentFixture<EditGlAccountComponent> = TestBed.createComponent(EditGlAccountComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  it('renders the edit form when tagId is omitted', async () => {
    const { fixture, component } = await renderWithTemplate({ ...baseTemplate });

    expect(component.glAccountForm.value).toEqual({
      type: 1,
      name: 'XYZ_DUE FROM PAYMENT PARTNERS',
      usage: 1,
      glCode: '12900',
      parentId: null,
      tagId: null,
      manualEntriesAllowed: true,
      description: ''
    });
    expect(fixture.nativeElement.textContent).toContain('labels.inputs.Account Name');
    expect(fixture.nativeElement.textContent).toContain('labels.buttons.Submit');
  });

  it('renders safely when tagId is null and optional nested fields are missing', async () => {
    const { fixture, component } = await renderWithTemplate({
      id: 130,
      name: 'Fallback Account',
      glCode: '13000',
      tagId: null
    });

    expect(component.glAccountForm.value).toEqual({
      type: '',
      name: 'Fallback Account',
      usage: '',
      glCode: '13000',
      parentId: null,
      tagId: null,
      manualEntriesAllowed: false,
      description: ''
    });
    expect(fixture.nativeElement.textContent).toContain('labels.inputs.Account Type');
    expect(fixture.nativeElement.textContent).toContain('labels.buttons.Cancel');
  });

  it('keeps the form valid when manual entries are not allowed', async () => {
    const { component } = await renderWithTemplate({
      ...baseTemplate,
      manualEntriesAllowed: false
    });

    expect(component.glAccountForm.valid).toBe(true);
  });

  describe('parent and tag', () => {
    const assetAccount = {
      ...baseTemplate,
      parentId: 10,
      tagId: { id: 50, name: 'Asset tag' },
      accountTypeOptions: [
        { id: 1, value: 'ASSET' },
        { id: 2, value: 'LIABILITY' }
      ],
      assetHeaderAccountOptions: [{ id: 10, name: 'Assets', glCode: '10000' }],
      allowedAssetsTagOptions: [{ id: 50, name: 'Asset tag' }],
      liabilityHeaderAccountOptions: [{ id: 20, name: 'Liabilities', glCode: '20000' }],
      allowedLiabilitiesTagOptions: [{ id: 60, name: 'Liability tag' }]
    };

    it('are removed from the account when its type is changed', async () => {
      const { component } = await renderWithTemplate(assetAccount);

      component.glAccountForm.patchValue({ type: 2 });
      component.submit();

      // Fineract keeps the old parent and tag when they are missing from the request, so they must be sent as null.
      expect(TestBed.inject(AccountingService).updateGlAccount).toHaveBeenCalledWith(
        129,
        expect.objectContaining({ type: 2, parentId: null, tagId: null })
      );
    });

    it('stay on the account when they are no longer offered and the type is not changed', async () => {
      const { component } = await renderWithTemplate({
        ...assetAccount,
        assetHeaderAccountOptions: [],
        allowedAssetsTagOptions: []
      });

      component.glAccountForm.patchValue({ name: 'New name' });
      component.submit();

      expect(TestBed.inject(AccountingService).updateGlAccount).toHaveBeenCalledWith(
        129,
        expect.objectContaining({ name: 'New name', type: 1, parentId: 10, tagId: 50 })
      );
    });
  });
});
