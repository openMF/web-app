/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { toOfficeBooks } from '../closing-calendar';
import { ClosingEntriesService } from '../closing-entries.service';
import { CloseBooksDialogComponent } from './close-books-dialog.component';

const NOVEMBER = new Date(2026, 10, 30);

describe('CloseBooksDialogComponent', () => {
  let fixture: ComponentFixture<CloseBooksDialogComponent>;
  let close: jest.Mock;
  let countEntries: jest.Mock;
  let dialogRef: { close: jest.Mock; disableClose: boolean };

  function create(officeIds = [
      1,
      2,
      3
    ]) {
    const offices = toOfficeBooks(
      [
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
        { id: 3, name: 'C' }
      ],
      [
        { id: 9, officeId: 1, closingDate: '2026-11-30' },
        { id: 8, officeId: 2, closingDate: '2026-10-31' }
      ]
    );
    close = jest.fn(() => of({ resourceId: 5 }));
    countEntries = jest.fn((officeId: number) => of(officeId * 10));
    dialogRef = { close: jest.fn(), disableClose: false };
    TestBed.configureTestingModule({
      imports: [
        CloseBooksDialogComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: MAT_DIALOG_DATA,
          useValue: { offices, officeIds, through: NOVEMBER, today: new Date(2026, 11, 15) }
        },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: ClosingEntriesService, useValue: { close, countEntries } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } }
      ]
    });
    fixture = TestBed.createComponent(CloseBooksDialogComponent);
    fixture.detectChanges();
  }

  const states = () =>
    Array.from<Element>(fixture.nativeElement.querySelectorAll('.close-state')).map((item) =>
      item.textContent.replace(/\s+/g, ' ').trim()
    );
  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-dialog-actions button[color="primary"]');
  const submit = () => {
    fixture.componentInstance.submit();
    fixture.detectChanges();
  };

  it('counts the entries that will be locked, since the last closure', fakeAsync(() => {
    create();
    tick(250);
    fixture.detectChanges();
    expect(countEntries.mock.calls).toEqual([
      [
        2,
        new Date(2026, 10, 1),
        NOVEMBER
      ],
      [
        3,
        null,
        NOVEMBER
      ]
    ]);
    expect(states()).toEqual([
      'closingCalendar.closedThrough',
      'labels.heading.Journal Entries: 20',
      'labels.heading.Journal Entries: 30'
    ]);
  }));

  it('removes the counts as soon as the date changes, and keeps them while a comment is typed', fakeAsync(() => {
    create([3]);
    tick(250);
    const late = new Subject<number>();
    countEntries.mockReturnValueOnce(late);
    const { comments, through } = fixture.componentInstance.form.controls;
    comments.setValue('Checked');
    fixture.detectChanges();
    tick(250);
    expect(countEntries).toHaveBeenCalledTimes(1);
    expect(states()).toEqual(['labels.heading.Journal Entries: 30']);

    through.setValue(new Date(2026, 11, 1));
    fixture.detectChanges();
    fixture.detectChanges();
    expect(states()).toEqual(['']);
    tick(250);
    expect(countEntries).toHaveBeenCalledTimes(2);

    through.setValue(new Date(2026, 11, 2));
    fixture.detectChanges();
    late.next(99);
    fixture.detectChanges();
    expect(states()).toEqual(['']);
    tick(250);
    fixture.detectChanges();
    expect(states()).toEqual(['labels.heading.Journal Entries: 30']);
  }));

  it('closes the offices one after the other, and skips those already closed', () => {
    create();
    const first = new Subject();
    close.mockReturnValueOnce(first);
    submit();
    submit();
    expect(close.mock.calls).toEqual([[
        2,
        NOVEMBER,
        ''
      ]]);
    expect(dialogRef.disableClose).toBe(true);
    first.next({ resourceId: 5 });
    first.complete();
    expect(close.mock.lastCall).toEqual([
      3,
      NOVEMBER,
      ''
    ]);
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('stays open when an office fails, and sends only that one again', () => {
    create();
    close.mockReturnValueOnce(throwError(() => new Error()));
    submit();
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(states().slice(1)).toEqual([
      'errors.generic.unexpectedRetry',
      'labels.status.Closed'
    ]);
    expect(submitButton().textContent).toContain('labels.buttons.Retry');
    // Only the Close button tells the page to load the closures again.
    expect(dialogRef.disableClose).toBe(true);
    submit();
    expect(close.mock.calls.map(([id]) => id)).toEqual([
      2,
      3,
      2
    ]);
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('can be dismissed when no office was closed', () => {
    create([3]);
    close.mockReturnValueOnce(throwError(() => new Error()));
    submit();
    expect(dialogRef.disableClose).toBe(false);
  });

  it('shows offices that wait for a checker, and does not call them closed', () => {
    create([3]);
    close.mockReturnValue(of({ commandId: 7, rollbackTransaction: true }));
    submit();
    expect(states()).toEqual(['labels.text.Sent for approval']);
    expect(submitButton()).toBeNull();
    fixture.componentInstance.finish();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
  });

  it('cannot be sent without an office that is still open', () => {
    create([1]);
    expect(submitButton().disabled).toBe(true);
    submit();
    expect(close).not.toHaveBeenCalled();
  });

  it('takes an early date for an office that was never closed', fakeAsync(() => {
    create([3]);
    fixture.componentInstance.form.controls.through.setValue(new Date(1969, 11, 31));
    fixture.detectChanges();
    tick(250);
    fixture.detectChanges();
    expect(states()).toEqual(['labels.heading.Journal Entries: 30']);
    expect(submitButton().disabled).toBe(false);
  }));

  it('refuses a date after today', () => {
    create([3]);
    fixture.componentInstance.form.controls.through.setValue(new Date(2026, 11, 16));
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);
  });
});
