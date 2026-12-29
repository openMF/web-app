/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { emptyLine } from '../journal-lines';
import { ImportLinesDialogComponent } from './import-lines-dialog.component';

describe('ImportLinesDialogComponent', () => {
  let fixture: ComponentFixture<ImportLinesDialogComponent>;
  const dialogRef = { close: jest.fn() };

  beforeEach(() => {
    dialogRef.close.mockClear();
    TestBed.configureTestingModule({
      imports: [
        ImportLinesDialogComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            accounts: [{ id: 1, name: 'Cash', glCode: '10100' }],
            decimalSeparator: '.',
            sideTitles: { debit: 'Debit', credit: 'Credit' },
            decimals: 2
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { decimals: '2' } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ImportLinesDialogComponent);
    fixture.detectChanges();
  });

  function paste(text: string) {
    const field = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    field.value = text;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  const addButton = (): HTMLButtonElement => fixture.nativeElement.querySelector('button[color=primary]');

  it('needs rows before it can add them', () => {
    expect(addButton().disabled).toBe(true);
    paste(' \n ');
    expect(addButton().disabled).toBe(true);
  });

  it('shows how the rows were read and adds them', () => {
    paste('10100\t1,250.5\t\n999\t\t1250.5');
    const cells = Array.from(fixture.nativeElement.querySelectorAll('tbody td'), (cell: any) =>
      cell.textContent.trim()
    );
    expect(cells).toEqual([
      '(10100) Cash',
      '1,250.50',
      '',
      'errors.http.notFound.contextMessage',
      '',
      '1,250.50'
    ]);

    addButton().click();

    expect(dialogRef.close).toHaveBeenCalledWith([
      { ...emptyLine(), glAccountId: 1, debit: 1250.5 },
      { ...emptyLine(), credit: 1250.5, unreadText: '999 1250.5' }
    ]);
  });

  it('marks an amount that cannot be read', () => {
    paste('10100\tabc\t\n10100\tabc\t');
    expect(fixture.nativeElement.querySelectorAll('.import-problem')).toHaveLength(2);
  });
});
