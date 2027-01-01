/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { UntypedFormArray, UntypedFormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AccountingMappingDTO, AdvancedMappingDTO } from 'app/products/loan-products/models/loan-product.model';
import { CodeValue, GLAccount } from 'app/shared/models/general.model';
import { AdvancedAccountingMappingRuleComponent } from './advanced-accounting-mapping-rule.component';

describe('AdvancedAccountingMappingRuleComponent', () => {
  let component: AdvancedAccountingMappingRuleComponent;
  let fixture: ComponentFixture<AdvancedAccountingMappingRuleComponent>;
  let dialogMock: { open: jest.Mock };

  const codeValues: CodeValue[] = [
    { id: 1, name: 'Cash', active: true, description: '', mandatory: false },
    { id: 2, name: 'Bank Transfer', active: true, description: '', mandatory: false }
  ];

  const assetAccounts: GLAccount[] = [
    {
      id: 10,
      name: 'Cash in Hand',
      glCode: '1001',
      description: '',
      disabled: false,
      manualEntriesAllowed: true,
      type: { id: 1, code: 'accountType.asset', value: 'ASSET' },
      usage: { id: 1, code: 'accountUsage.detail', value: 'DETAIL' }
    },
    {
      id: 20,
      name: 'Bank Account',
      glCode: '1002',
      description: '',
      disabled: false,
      manualEntriesAllowed: true,
      type: { id: 1, code: 'accountType.asset', value: 'ASSET' },
      usage: { id: 1, code: 'accountUsage.detail', value: 'DETAIL' }
    }
  ];

  const initialMapping: AccountingMappingDTO = {
    value: codeValues[0],
    glAccount: assetAccounts[0]
  };

  beforeEach(() => {
    dialogMock = { open: jest.fn() };

    TestBed.configureTestingModule({
      imports: [
        AdvancedAccountingMappingRuleComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: MatDialog, useValue: dialogMock }
      ]
    });

    TestBed.inject(FaIconLibrary).addIcons(faPlus, faEdit, faTrash);
    fixture = TestBed.createComponent(AdvancedAccountingMappingRuleComponent);
    component = fixture.componentInstance;

    component.formType = 'PaymentFundSource';
    component.textHeading = 'Payment Channels';
    component.textField = 'Payment Type';
    component.accountingMappingOptions = codeValues;
    component.paymentTypeData = codeValues;
    component.assetAccountData = assetAccounts;
    component.formArray = new UntypedFormArray([new UntypedFormControl(initialMapping)]);

    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  describe('add', () => {
    it.each([
      [
        'dismissed (undefined)',
        undefined
      ],
      [
        'cancelled (empty string)',
        ''
      ],
      [
        'closed without data ({})',
        {}
      ]
    ])(
      'does not throw or mutate tableData when dialog is %s',
      fakeAsync((_label: string, dialogResult: unknown) => {
        dialogMock.open.mockReturnValue({ afterClosed: () => of(dialogResult) });
        const emitSpy = jest.spyOn(component.formChangeEvent, 'emit');

        expect(() => {
          component.add();
          tick();
        }).not.toThrow();
        expect(component.tableData).toEqual([initialMapping]);
        expect(emitSpy).not.toHaveBeenCalled();
      })
    );

    it('adds a mapping and emits formChangeEvent when dialog is submitted', () => {
      dialogMock.open.mockReturnValue({
        afterClosed: () => of({ data: { value: { paymentTypeId: 2, fundSourceAccountId: 20 } } })
      });
      const emitSpy = jest.spyOn(component.formChangeEvent, 'emit');

      component.add();

      const expectedMapping: AccountingMappingDTO = {
        value: codeValues[1],
        glAccount: assetAccounts[1]
      };
      const expectedEvent: AdvancedMappingDTO = {
        formType: 'PaymentFundSource',
        values: [
          initialMapping,
          expectedMapping
        ]
      };

      expect(component.tableData).toEqual([
        initialMapping,
        expectedMapping
      ]);
      expect(component.allowAddAccountingMapping).toBe(false);
      expect(emitSpy).toHaveBeenCalledWith(expectedEvent);
    });
  });

  describe('edit', () => {
    it.each([
      [
        'dismissed (undefined)',
        undefined
      ],
      [
        'cancelled (empty string)',
        ''
      ],
      [
        'closed without data ({})',
        {}
      ]
    ])(
      'does not throw or mutate tableData when dialog is %s',
      fakeAsync((_label: string, dialogResult: unknown) => {
        dialogMock.open.mockReturnValue({ afterClosed: () => of(dialogResult) });
        const emitSpy = jest.spyOn(component.formChangeEvent, 'emit');

        expect(() => {
          component.edit(initialMapping, 0);
          tick();
        }).not.toThrow();
        expect(component.tableData).toEqual([initialMapping]);
        expect(emitSpy).not.toHaveBeenCalled();
      })
    );

    it('updates the mapping and emits formChangeEvent when dialog is submitted', () => {
      dialogMock.open.mockReturnValue({
        afterClosed: () => of({ data: { value: { paymentTypeId: 1, fundSourceAccountId: 20 } } })
      });
      const emitSpy = jest.spyOn(component.formChangeEvent, 'emit');

      component.edit(initialMapping, 0);

      const expectedMapping: AccountingMappingDTO = {
        value: codeValues[0],
        glAccount: assetAccounts[1]
      };
      const expectedEvent: AdvancedMappingDTO = {
        formType: 'PaymentFundSource',
        values: [expectedMapping]
      };

      expect(component.tableData).toEqual([expectedMapping]);
      expect(emitSpy).toHaveBeenCalledWith(expectedEvent);
    });
  });

  describe('delete', () => {
    it.each([
      [
        'dismissed (undefined)',
        undefined
      ],
      [
        'cancelled (empty string)',
        ''
      ],
      [
        'rejected ({ delete: false })',
        { delete: false }
      ]
    ])(
      'does not throw or remove row when dialog is %s',
      fakeAsync((_label: string, dialogResult: unknown) => {
        dialogMock.open.mockReturnValue({ afterClosed: () => of(dialogResult) });
        const emitSpy = jest.spyOn(component.formChangeEvent, 'emit');

        expect(() => {
          component.delete(0);
          tick();
        }).not.toThrow();
        expect(component.tableData).toEqual([initialMapping]);
        expect(emitSpy).not.toHaveBeenCalled();
      })
    );

    it('removes the mapping and emits formChangeEvent when dialog is confirmed', () => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });
      const emitSpy = jest.spyOn(component.formChangeEvent, 'emit');

      component.delete(0);

      expect(component.tableData).toEqual([]);
      expect(component.allowAddAccountingMapping).toBe(true);
      expect(emitSpy).toHaveBeenCalledWith({
        formType: 'PaymentFundSource',
        values: []
      });
    });
  });
});
