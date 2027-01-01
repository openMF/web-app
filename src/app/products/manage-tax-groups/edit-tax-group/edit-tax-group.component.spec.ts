/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { config, EMPTY, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ProductsService } from '../../products.service';
import { EditTaxGroupComponent } from './edit-tax-group.component';

describe('EditTaxGroupComponent', () => {
  let component: EditTaxGroupComponent;
  let fixture: ComponentFixture<EditTaxGroupComponent>;
  let mockDialog: { open: jest.Mock };
  const sampleComponent = { id: 10, taxComponentId: 1, startDate: new Date('2026-01-01'), isNew: false };

  beforeEach(async () => {
    mockDialog = { open: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [EditTaxGroupComponent],
      providers: [
        { provide: MatDialog, useValue: mockDialog },
        { provide: ProductsService, useValue: {} },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ taxGroup: { name: 'GST', taxComponents: [{ id: 1, name: 'VAT' }], taxAssociations: [] } })
          }
        },
        { provide: Dates, useValue: { parseDate: jest.fn((d: any) => new Date(d)) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } }
      ]
    })
      .overrideComponent(EditTaxGroupComponent, { set: { template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(EditTaxGroupComponent);
    component = fixture.componentInstance;
    component.taxComponentsDataSource = [sampleComponent];
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  it('should ignore undefined result in addTaxGroup without throwing', fakeAsync(() => {
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (err) => unhandledErrors.push(err);
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.addTaxGroup();
    flush();

    expect(unhandledErrors).toEqual([]);
    expect(component.taxComponentsDataSource).toEqual([sampleComponent]);
  }));

  it('should ignore undefined result in editTaxGroup without throwing', fakeAsync(() => {
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (err) => unhandledErrors.push(err);
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.editTaxGroup(sampleComponent, 0);
    flush();

    expect(unhandledErrors).toEqual([]);
    expect(component.taxComponentsDataSource).toEqual([sampleComponent]);
  }));

  it('should ignore undefined result in delete without throwing', fakeAsync(() => {
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (err) => unhandledErrors.push(err);
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.delete(0);
    flush();

    expect(unhandledErrors).toEqual([]);
    expect(component.taxComponentsDataSource).toEqual([sampleComponent]);
  }));

  it('should not replace the last row in editTaxGroup when item is not found', () => {
    const missing = { id: 99, taxComponentId: 99, startDate: new Date('2026-02-01'), isNew: true };
    mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { taxComponentId: 2 } } }) });

    component.editTaxGroup(missing, 0);

    expect(component.taxComponentsDataSource).toEqual([sampleComponent]);
  });

  it('should add, edit, and delete tax components when confirmed', () => {
    const added = { taxComponentId: 2, startDate: new Date('2026-03-01') };
    mockDialog.open.mockReturnValueOnce({ afterClosed: () => of({ data: { value: added } }) });
    component.addTaxGroup();
    expect(component.taxComponentsDataSource).toEqual([
      sampleComponent,
      { ...added, isNew: true }
    ]);

    mockDialog.open.mockReturnValueOnce({ afterClosed: () => of({ data: { value: { taxComponentId: 3 } } }) });
    component.editTaxGroup(sampleComponent, 0);
    expect(component.taxComponentsDataSource[0]).toEqual({ ...sampleComponent, taxComponentId: 3 });

    mockDialog.open.mockReturnValueOnce({ afterClosed: () => of({ delete: true }) });
    component.delete(0);
    expect(component.taxComponentsDataSource).toEqual([{ ...added, isNew: true }]);
  });
});

describe('EditTaxGroupComponent second submit', () => {
  it('sends the same tax components again when the first save failed, and keeps them in the table', () => {
    const sent: any[] = [];
    TestBed.configureTestingModule({
      imports: [EditTaxGroupComponent],
      providers: [
        DatePipe,
        { provide: MatDialog, useValue: {} },
        // EMPTY: no reply comes back, as after a failed save.
        {
          provide: ProductsService,
          useValue: {
            updateTaxGroup: (id: number, taxGroup: any) => {
              sent.push(taxGroup.taxComponents.map((taxComponent: any) => ({ ...taxComponent })));
              return EMPTY;
            }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              taxGroup: {
                id: 1,
                name: 'Taxes',
                taxComponents: [],
                taxAssociations: [
                  { id: 5, taxComponent: { id: 1 }, startDate: [
                      2026,
                      11,
                      5
                    ] },
                  { id: 6, taxComponent: { id: 2 }, startDate: [
                      2026,
                      1,
                      5
                    ], endDate: [
                      2026,
                      11,
                      6
                    ] }
                ]
              }
            })
          }
        },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd/MM/yyyy' } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    }).overrideTemplate(EditTaxGroupComponent, '');
    const component = TestBed.createComponent(EditTaxGroupComponent).componentInstance;
    component.ngOnInit();
    component.taxComponentsDataSource.push({ taxComponentId: 3, startDate: new Date(2026, 10, 25), isNew: true });
    const rows = component.taxComponentsDataSource.map((row) => ({ ...row }));

    component.submit();
    component.submit();

    const taxComponents = [
      { id: 5, taxComponentId: 1, startDate: '05/11/2026', endDate: '' },
      { id: 6, taxComponentId: 2, endDate: '06/11/2026' },
      { taxComponentId: 3, startDate: '25/11/2026' }
    ];
    expect(sent).toEqual([
      taxComponents,
      taxComponents
    ]);
    expect(component.taxComponentsDataSource).toEqual(rows);
  });
});
