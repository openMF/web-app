/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EMPTY, of, Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { EntityToEntityMappingComponent } from './entity-to-entity-mapping.component';

describe('EntityToEntityMappingComponent', () => {
  let fixture: ComponentFixture<EntityToEntityMappingComponent>;
  let component: EntityToEntityMappingComponent;
  let systemService: Record<string, jest.Mock>;

  const mappings = [
    { id: 1, mappingTypes: 'office_access_to_loan_products' },
    { id: 2, mappingTypes: 'office_access_to_savings_products' },
    { id: 3, mappingTypes: 'office_access_to_fees/charges' },
    { id: 4, mappingTypes: 'role_access_to_loan_products' },
    { id: 5, mappingTypes: 'role_access_to_savings_products' }
  ];

  const clickRow = (type: number) => fixture.nativeElement.querySelectorAll('tr.mat-mdc-row td')[type - 1].click();
  /** Delivers the server answer of the n-th call of a service method. */
  const answer = (method: string, call: number, data: any[]) =>
    (systemService[method].mock.results[call].value as Subject<any>).next(data);
  const heading = () => fixture.nativeElement.querySelector('mat-card-title').textContent.replace(/\s+/g, ' ').trim();
  const labels = () =>
    [...fixture.nativeElement.querySelectorAll('mat-label')].map((label: HTMLElement) => label.textContent.trim());

  beforeEach(async () => {
    systemService = {
      getOffices: jest.fn(() => new Subject<any>()),
      getRoles: jest.fn(() => new Subject<any>()),
      getLoanProducts: jest.fn(() => new Subject<any>()),
      getSavingProducts: jest.fn(() => new Subject<any>()),
      getCharges: jest.fn(() => new Subject<any>()),
      getMapIdData: jest.fn(() => of({}))
    };

    await TestBed.configureTestingModule({
      imports: [
        EntityToEntityMappingComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ entityMappings: mappings }) } },
        { provide: SystemService, useValue: systemService },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: AuthenticationService, useValue: { getCredentials: jest.fn(() => ({ permissions: [] })) } },
        { provide: Dates, useValue: { formatDate: jest.fn() } },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        inputs: { Office: 'Office', Role: 'Role', All: 'All' },
        text: {
          'Loan Products': 'Loan Products',
          'Saving Products': 'Saving Products',
          Charges: 'Charges',
          'access to': 'access to'
        }
      }
    });
    translate.use('en');

    fixture = TestBed.createComponent(EntityToEntityMappingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it.each([
    [
      1,
      'getOffices',
      'getLoanProducts',
      'Office',
      'Loan Products'
    ],
    [
      2,
      'getOffices',
      'getSavingProducts',
      'Office',
      'Saving Products'
    ],
    [
      3,
      'getOffices',
      'getCharges',
      'Office',
      'Charges'
    ],
    [
      4,
      'getRoles',
      'getLoanProducts',
      'Role',
      'Loan Products'
    ],
    [
      5,
      'getRoles',
      'getSavingProducts',
      'Role',
      'Saving Products'
    ]
  ])(
    'should show the labels of mapping type %s once the server answers',
    (type, firstCall, secondCall, first, second) => {
      clickRow(type);
      fixture.detectChanges();
      expect(heading()).toBe('access to');

      answer(firstCall, 0, [{ id: 1, name: 'First' }]);
      answer(secondCall, 0, [{ id: 2, name: 'Second' }]);
      fixture.detectChanges();

      expect(heading()).toBe(`${first} access to ${second}`);
      expect(labels()).toEqual([
        first,
        second
      ]);
    }
  );

  it('should ignore the answers of a mapping that was replaced by another one', () => {
    clickRow(2);
    clickRow(4);
    answer('getOffices', 0, [{ id: 1, name: 'Old office' }]);
    answer('getSavingProducts', 0, [{ id: 2, name: 'Old product' }]);
    fixture.detectChanges();

    expect(heading()).toBe('access to');

    answer('getRoles', 0, [{ id: 3, name: 'Role' }]);
    answer('getLoanProducts', 0, [{ id: 4, name: 'Loan' }]);
    fixture.detectChanges();

    expect(heading()).toBe('Role access to Loan Products');
    expect(component.firstEntityData).toEqual([{ id: 3, name: 'Role' }]);
    expect(component.secondEntityData).toEqual([{ id: 4, name: 'Loan' }]);
  });

  it('should clear the previous mapping while the next one loads', () => {
    clickRow(2);
    answer('getOffices', 0, [{ id: 1, name: 'Office' }]);
    answer('getSavingProducts', 0, [{ id: 2, name: 'Product' }]);
    fixture.detectChanges();

    clickRow(4);
    fixture.detectChanges();

    expect(heading()).toBe('access to');
    expect(component.firstEntityData).toEqual([]);
    expect(component.secondEntityData).toEqual([]);
  });

  it.each([
    [
      'add',
      () => component.showAddScreen(2)
    ],
    [
      'edit',
      () => component.showEditScreen(10, 2)
    ]
  ])('should open the %s dialog with the lists already loaded', (_name, open) => {
    const dialogOpen = jest
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => EMPTY } as any);
    clickRow(2);
    answer('getOffices', 0, [{ id: 1, name: 'Office' }]);
    answer('getSavingProducts', 0, [{ id: 2, name: 'Product' }]);

    open();

    const fields = (dialogOpen.mock.calls[0][1] as any).data.formfields;
    expect(fields[0].options.data).toEqual([{ id: 1, name: 'Office' }]);
    expect(fields[1].options.data).toEqual([{ id: 2, name: 'Product' }]);
    expect(systemService.getOffices).toHaveBeenCalledTimes(1);
  });
});
