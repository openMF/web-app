/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Datatables } from 'app/core/utils/datatables';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { SystemService } from '../system.service';
import { DataTable } from './data-table-presentation';
import { ManageDataTablesComponent, SEARCH_DEBOUNCE_MS } from './manage-data-tables.component';

const SYSTEM_COLUMNS = [
  'id',
  'client_id',
  'created_at',
  'updated_at'
];

function column(columnName: string, values: object = {}) {
  return { columnName, columnDisplayType: 'STRING', isColumnNullable: true, isColumnUnique: false, ...values };
}

function dataTable(name: string, entity: string, subType: string | undefined, columns: object[]): DataTable {
  return {
    registeredTableName: name,
    applicationTableName: entity,
    entitySubType: subType,
    columnHeaderData: columns
  } as DataTable;
}

const DATA_TABLES: DataTable[] = [
  dataTable('Household', 'm_client', 'Person', [
    column('client_id'),
    column('House size', { columnDisplayType: 'INTEGER', isColumnNullable: false }),
    column('Income')
  ]),
  dataTable('contacts', 'm_client', 'PERSON', [
    column('id'),
    column('client_id'),
    column('Mobile')
  ]),
  dataTable('Company', 'm_client', 'Entity', [column('client_id')]),
  dataTable('Branch', 'm_office', undefined, [
    column('office_id'),
    column('Rent')
  ])
];

describe('ManageDataTablesComponent', () => {
  let fixture: ComponentFixture<ManageDataTablesComponent>;
  let component: ManageDataTablesComponent;
  let systemService: { getDataTables: jest.Mock };

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.data-tables-row'));
  const names = () => rows().map((row) => row.querySelector('.data-tables-name-cell')!.textContent!.trim());

  beforeEach(async () => {
    systemService = { getDataTables: jest.fn().mockReturnValue(of(DATA_TABLES.slice(0, 3))) };
    await TestBed.configureTestingModule({
      imports: [
        ManageDataTablesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ dataTables: DATA_TABLES }) } },
        { provide: SystemService, useValue: systemService },
        {
          provide: Datatables,
          useValue: {
            isSystemColumn: (name: string) => [
                ...SYSTEM_COLUMNS,
                'office_id'
              ].includes(name),
            getDisplayLabel: (name: string) => name
          }
        },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: {} },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ManageDataTablesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows every data table with its number of added columns', () => {
    expect(names()).toHaveLength(4);
    const counts = rows().map((row) => row.querySelector('.data-tables-number-cell')!.textContent!.trim());
    expect(counts).toEqual([
      '2',
      '1',
      '0',
      '1'
    ]);
  });

  it('combines the filters and counts what each choice would show', () => {
    expect(component.entities()).toEqual([
      'm_client',
      'm_office'
    ]);
    // "Person" and "PERSON" are the same sub type.
    expect(component.subTypes()).toEqual([
      'Entity',
      'Person'
    ]);

    component.subTypeControl.setValue('Person');
    fixture.detectChanges();
    expect(names()).toEqual([
      'Household',
      'contacts'
    ]);
    expect(component.entityCounts().get('m_client')).toBe(2);
    expect(component.entityCounts().get('m_office')).toBeUndefined();

    component.entityControl.setValue('m_office');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
    expect(component.subTypeCounts().get('ALL')).toBe(1);
  });

  it('sorts names without regard to case and by number of columns', () => {
    component.sort.sort({ id: 'registeredTableName', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'Branch',
      'Company',
      'contacts',
      'Household'
    ]);

    component.sort.sort({ id: 'columns', start: 'desc', disableClear: false });
    fixture.detectChanges();
    expect(names()[0]).toBe('Household');
  });

  it('searches the columns and offers to clear filters that match nothing', fakeAsync(() => {
    component.searchControl.setValue('mobile');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['contacts']);

    component.entityControl.setValue('m_office');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);

    expect(element().querySelector('.data-tables-message button')).not.toBeNull();
    component.clearFilters();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
  }));

  it('selects All again when the selected chip is cleared', () => {
    component.entityControl.setValue('m_client');
    component.entityControl.setValue(null as any);
    expect(component.entityControl.value).toBe('ALL');
  });

  it('opens and closes the columns of a data table', () => {
    rows()[0].click();
    fixture.detectChanges();
    const columns = Array.from(element().querySelectorAll('.data-tables-columns li'));
    expect(columns).toHaveLength(2);
    expect(columns[0].textContent).toContain('House size');
    expect(columns[0].textContent).toContain('Mandatory');
    expect(columns[1].textContent).not.toContain('Mandatory');

    rows()[0].click();
    fixture.detectChanges();
    expect(element().querySelector('.data-tables-detail')).toBeNull();
  });

  it('shows the raw name of an entity, sub type or column type without a translation', () => {
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('en', { labels: { inputs: { Client: 'Cliente' } } });
    translateService.use('en');
    component.dataTableData.set([
      dataTable('Household', 'm_client', undefined, [column('client_id')]),
      dataTable('Custom', 'm_custom', 'Special', [column('Shape', { columnDisplayType: 'GEOMETRY' })])
    ]);
    component.selectedName.set('Custom');
    fixture.detectChanges();

    const entities = element().querySelector('.data-tables-entities')!.textContent;
    expect(entities).toContain('Cliente');
    expect(entities).toContain('m_custom');
    expect(element().querySelector('.data-tables-filters')!.textContent).toContain('Special');
    expect(element().querySelector('.data-tables-columns')!.textContent).toContain('GEOMETRY');
    expect(element().textContent).not.toMatch(/labels\.inputs\.(m_custom|Special|GEOMETRY)/);
  });

  it('reads the data tables from the server on refresh, not from the cache', () => {
    component.refresh();
    expect(systemService.getDataTables).toHaveBeenCalledWith(true);
  });

  it('clears a filter whose last data table is gone after a refresh', () => {
    component.entityControl.setValue('m_office');
    component.refresh();
    fixture.detectChanges();
    expect(component.entityControl.value).toBe('ALL');
    expect(names()).toHaveLength(3);
  });

  it('keeps the data tables when a refresh fails', () => {
    systemService.getDataTables.mockReturnValue(throwError(() => new Error('offline')));
    component.refresh();
    expect(component.dataTableData()).toHaveLength(4);
    expect(component.loading()).toBe(false);
  });
});
