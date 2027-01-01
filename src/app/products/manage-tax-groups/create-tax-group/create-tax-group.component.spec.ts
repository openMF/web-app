/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { config, EMPTY, of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ProductsService } from '../../products.service';
import { CreateTaxGroupComponent } from './create-tax-group.component';

describe('CreateTaxGroupComponent', () => {
  let component: CreateTaxGroupComponent;
  let fixture: ComponentFixture<CreateTaxGroupComponent>;
  let mockDialog: { open: jest.Mock };
  let markForCheckSpy: jest.SpyInstance;
  let firstComponent: { taxComponentId: number; startDate: string };
  let secondComponent: { taxComponentId: number; startDate: string };

  beforeEach(async () => {
    mockDialog = {
      open: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [CreateTaxGroupComponent],
      providers: [
        UntypedFormBuilder,
        { provide: MatDialog, useValue: mockDialog },
        { provide: ProductsService, useValue: { createTaxGroup: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              taxGroupTemplate: {
                taxComponents: [
                  { id: 1, name: 'GST' },
                  { id: 2, name: 'VAT' }
                ]
              }
            })
          }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: jest.fn((d: any) => new Date(d)),
            formatDate: jest.fn((d: any) => String(d))
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } }
      ]
    })
      .overrideComponent(CreateTaxGroupComponent, {
        set: { template: '' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(CreateTaxGroupComponent);
    component = fixture.componentInstance;
    component.ngOnInit();

    firstComponent = { taxComponentId: 1, startDate: '2026-01-01' };
    secondComponent = { taxComponentId: 2, startDate: '2026-02-01' };
    component.taxComponentsDataSource = [
      firstComponent,
      secondComponent
    ];
    markForCheckSpy = jest.spyOn((component as any).cdr, 'markForCheck');
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  describe('dialog dismissed (undefined result)', () => {
    it('should ignore undefined result in addTaxGroup without throwing', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.addTaxGroup();
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.taxComponentsDataSource).toEqual([
        firstComponent,
        secondComponent
      ]);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in editTaxGroup without throwing', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.editTaxGroup(firstComponent, 0);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.taxComponentsDataSource).toEqual([
        firstComponent,
        secondComponent
      ]);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in delete without throwing', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.delete(0);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.taxComponentsDataSource).toEqual([
        firstComponent,
        secondComponent
      ]);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));
  });

  describe('dialog confirmed', () => {
    it('should append new tax component and mark for check in addTaxGroup', () => {
      const newComponent = { taxComponentId: 3, startDate: '2026-03-01' };
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: newComponent } }) });

      component.addTaxGroup();

      expect(component.taxComponentsDataSource).toEqual([
        firstComponent,
        secondComponent,
        newComponent
      ]);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should update only the selected tax component and mark for check in editTaxGroup', () => {
      const updatedValues = { taxComponentId: 2, startDate: '2026-04-01' };
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: updatedValues } }) });

      component.editTaxGroup(secondComponent, 1);

      expect(component.taxComponentsDataSource).toEqual([
        firstComponent,
        updatedValues
      ]);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should remove the selected tax component and mark for check in delete', () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.delete(0);

      expect(component.taxComponentsDataSource).toEqual([secondComponent]);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should not replace the last row in editTaxGroup when item is not found', () => {
      const missing = { taxComponentId: 99, startDate: '2026-03-01' };
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { taxComponentId: 3 } } }) });

      component.editTaxGroup(missing, 0);

      expect(component.taxComponentsDataSource).toEqual([
        firstComponent,
        secondComponent
      ]);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    });
  });
});

describe('CreateTaxGroupComponent second submit', () => {
  it('sends the same dates again when the first save failed, and keeps them in the table', () => {
    const sentDates: string[][] = [];
    TestBed.configureTestingModule({
      imports: [CreateTaxGroupComponent],
      providers: [
        DatePipe,
        { provide: MatDialog, useValue: {} },
        // EMPTY: no tax group comes back, as after a failed save.
        {
          provide: ProductsService,
          useValue: {
            createTaxGroup: (taxGroup: any) => {
              sentDates.push(taxGroup.taxComponents.map((taxComponent: any) => taxComponent.startDate));
              return EMPTY;
            }
          }
        },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ActivatedRoute, useValue: { data: of({ taxGroupTemplate: { taxComponents: [] } }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd/MM/yyyy', language: { code: 'en' } } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    }).overrideTemplate(CreateTaxGroupComponent, '');
    const component = TestBed.createComponent(CreateTaxGroupComponent).componentInstance;
    component.ngOnInit();
    component.taxComponentsDataSource = [
      { taxComponentId: 1, startDate: new Date(2026, 10, 5) },
      { taxComponentId: 2, startDate: new Date(2026, 10, 25) }
    ];

    component.submit();
    component.taxGroupForm.patchValue({ name: 'Another name' });
    component.submit();

    const dates = [
      '05/11/2026',
      '25/11/2026'
    ];
    expect(sentDates).toEqual([
      dates,
      dates
    ]);
    expect(component.taxComponentsDataSource).toEqual([
      { taxComponentId: 1, startDate: new Date(2026, 10, 5) },
      { taxComponentId: 2, startDate: new Date(2026, 10, 25) }
    ]);
  });
});
