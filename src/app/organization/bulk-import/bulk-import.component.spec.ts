/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { from } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { BulkImportComponent } from './bulk-import.component';
import { BulkImportService } from './bulk-import.service';
import { ImportRun } from './bulk-import-presentation';
import { BulkImport, BulkImports, findBulkImport } from './view-bulk-import/bulk-imports';

describe('BulkImportComponent', () => {
  let component: BulkImportComponent;
  let fixture: ComponentFixture<BulkImportComponent>;
  let bulkImportService: { getHistories: jest.Mock; findImports: jest.Mock; holdFile: jest.Mock };
  let runs: Record<string, ImportRun[] | null>;
  const rbac = environment.productionModeEnableRBAC;

  function create(permissions: string[]): void {
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        BulkImportComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: BulkImportService, useValue: bulkImportService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: Dates,
          useValue: { angularToMomentFormat: () => 'DD MMMM YYYY', getMomentLocale: () => 'en' }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(BulkImportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    runs = {
      Offices: [{ importId: 5, name: 'o.xls', completed: true, totalRecords: 2, successCount: 1, failureCount: 1 }],
      Clients: [
        { importId: 7, name: 'c2.xls', completed: true, totalRecords: 1, successCount: 1 },
        { importId: 3, name: 'c1.xls', completed: false, importTime: [
            2020,
            1,
            1
          ], totalRecords: 3 }
      ],
      Users: null
    };
    bulkImportService = {
      getHistories: jest.fn((bulkImports: BulkImport[]) =>
        from(
          bulkImports.map((bulkImport) => ({
            bulkImport,
            runs: bulkImport.name in runs ? runs[bulkImport.name] : []
          }))
        )
      ),
      findImports: jest.fn(),
      holdFile: jest.fn()
    };
  });

  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  it('shows every import once, in the order of a migration', () => {
    create(['ALL_FUNCTIONS']);

    expect(component.stages().map((stage) => stage.stage)).toEqual([
      'ORGANIZATION',
      'PEOPLE',
      'ACCOUNTS',
      'TRANSACTIONS'
    ]);
    expect(fixture.nativeElement.querySelectorAll('.import-card')).toHaveLength(BulkImports.length);
  });

  it('shows how the last import went, and which could not be read', () => {
    create(['ALL_FUNCTIONS']);
    const cards = component.stages().flatMap((stage) => stage.cards);
    const card = (name: string) => cards.find((entry) => entry.bulkImport.name === name);

    expect(card('Offices')?.last?.status).toBe('PARTIAL');
    expect(card('Clients')?.last?.run.importId).toBe(7);
    expect(card('Users')?.unavailable).toBe(true);
    expect(card('Groups')?.last).toBeNull();
    expect(component.someUnavailable()).toBe(true);
  });

  it('lists the latest imports of all kinds and adds up their rows', () => {
    create(['ALL_FUNCTIONS']);

    expect(component.activity().map((entry) => entry.run.importId)).toEqual([
      7,
      5,
      3
    ]);
    expect(component.totals()).toEqual({ total: 6, imported: 2, failed: 1, open: 3 });
  });

  it('reads and shows only the imports the user may see', () => {
    create(['READ_CLIENT']);

    expect(bulkImportService.getHistories).toHaveBeenCalledWith([findBulkImport('Clients')]);
    expect(component.stages().map((stage) => stage.stage)).toEqual(['PEOPLE']);
  });

  it('opens the import a dropped file belongs to', async () => {
    const offices = findBulkImport('Offices')!;
    bulkImportService.findImports.mockResolvedValue([offices]);
    create(['ALL_FUNCTIONS']);
    const file = new File([], 'a.xls');

    await component.onFile(file);

    expect(bulkImportService.holdFile).toHaveBeenCalledWith(offices, file);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['Offices'], expect.anything());
  });

  it('lets the user choose when a file fits two imports, and says when it fits none', async () => {
    const matches = [
      findBulkImport('Savings Transactions'),
      findBulkImport('Recurring Deposit Transactions')
    ];
    bulkImportService.findImports.mockResolvedValueOnce(matches).mockResolvedValueOnce([]);
    create(['ALL_FUNCTIONS']);

    await component.onFile(new File([], 'a.xls'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.overview-unmatched button')).toHaveLength(2);

    await component.onFile(new File([], 'b.xls'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.overview-unmatched').textContent).toContain('bulkImport.unknownFile');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it('ignores the lookup of a file that was replaced, or that ends after the page was left', async () => {
    const finish: ((matches: BulkImport[]) => void)[] = [];
    bulkImportService.findImports.mockImplementation(() => new Promise((resolve) => finish.push(resolve)));
    create(['ALL_FUNCTIONS']);
    const second = new File([], 'b.xls');

    const lookups = [
      component.onFile(new File([], 'a.xls')),
      component.onFile(second)
    ];
    finish[1]([]);
    finish[0]([findBulkImport('Offices')!]);
    await Promise.all(lookups);
    expect(component.unmatchedFile()?.file).toBe(second);

    const lookup = component.onFile(new File([], 'c.xls'));
    fixture.destroy();
    finish[2]([findBulkImport('Offices')!]);
    await lookup;
    expect(bulkImportService.holdFile).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });
});
