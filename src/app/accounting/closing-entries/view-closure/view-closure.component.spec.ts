/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { config, of } from 'rxjs';

import { AccountingService } from '../../accounting.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { ViewClosureComponent } from './view-closure.component';

describe('ViewClosureComponent', () => {
  /** Renders the page for a closure and returns the value shown next to each label. */
  async function renderValues(closure: Record<string, unknown>): Promise<Record<string, string>> {
    await TestBed.configureTestingModule({
      imports: [
        ViewClosureComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ActivatedRoute, useValue: { data: of({ glAccountClosure: closure }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: AccountingService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);

    const fixture = TestBed.createComponent(ViewClosureComponent);
    fixture.detectChanges();
    const cells: string[] = Array.from<Element>(fixture.nativeElement.querySelectorAll('mat-card .flex-50')).map(
      (cell) => cell.textContent.trim()
    );
    const values: Record<string, string> = {};
    for (let i = 0; i < cells.length; i += 2) {
      values[cells[i].replace('labels.inputs.', '')] = cells[i + 1];
    }
    return values;
  }

  const closure = {
    id: 7,
    officeName: 'Head Office',
    closingDate: [
      2026,
      11,
      30
    ],
    createdDate: [
      2026,
      12,
      1
    ],
    lastUpdatedDate: [
      2026,
      12,
      15
    ],
    createdByUsername: 'mifos',
    lastUpdatedByUsername: 'mifos',
    comments: 'November closing'
  };

  it('shows the dates in the date format from Settings', async () => {
    const values = await renderValues(closure);

    expect(values['Closure Date']).toBe('30 November 2026');
    expect(values['Updated on']).toBe('15 December 2026');
    expect(values['Closure Creation Date']).toBe('01 December 2026');
  });

  it('leaves a missing date empty', async () => {
    const values = await renderValues({ ...closure, lastUpdatedDate: undefined });

    expect(values['Updated on']).toBe('');
    expect(values['Closure Date']).toBe('30 November 2026');
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  it('ignores a dismissed delete dialog without throwing', fakeAsync(() => {
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (err) => unhandledErrors.push(err);
    const deleteAccountingClosure = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      imports: [
        ViewClosureComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ActivatedRoute, useValue: { data: of({ glAccountClosure: closure }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) } },
        { provide: AccountingService, useValue: { deleteAccountingClosure } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    const component = TestBed.createComponent(ViewClosureComponent).componentInstance;

    component.deleteAccountingClosure();
    flush();

    expect(unhandledErrors).toEqual([]);
    expect(deleteAccountingClosure).not.toHaveBeenCalled();
  }));

  it('deletes the closure and navigates when confirmed', () => {
    const deleteAccountingClosure = jest.fn(() => of({}));
    const navigate = jest.fn();
    TestBed.configureTestingModule({
      imports: [
        ViewClosureComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ActivatedRoute, useValue: { data: of({ glAccountClosure: closure }) } },
        { provide: Router, useValue: { navigate } },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of({ delete: true }) })) } },
        { provide: AccountingService, useValue: { deleteAccountingClosure } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    const component = TestBed.createComponent(ViewClosureComponent).componentInstance;

    component.deleteAccountingClosure();

    expect(deleteAccountingClosure).toHaveBeenCalledWith(closure.id);
    expect(navigate).toHaveBeenCalledWith(['/accounting/closing-entries']);
  });
});
