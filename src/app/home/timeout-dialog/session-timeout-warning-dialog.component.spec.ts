/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';

import { SessionTimeoutWarningDialogComponent } from './session-timeout-warning-dialog.component';

describe('SessionTimeoutWarningDialogComponent', () => {
  let fixture: ComponentFixture<SessionTimeoutWarningDialogComponent>;
  let dialogRef: { close: jest.Mock };

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-16T09:00:00Z'));
    dialogRef = { close: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        SessionTimeoutWarningDialogComponent
      ],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { deadline: Date.now() + 65 * 1000 } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SessionTimeoutWarningDialogComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function message(): string {
    return fixture.nativeElement.querySelector('#session-timeout-warning-message').textContent;
  }

  it('shows the translated heading and the time left', () => {
    expect(fixture.nativeElement.querySelector('#session-timeout-warning-title').textContent).toContain(
      'labels.heading.Session About to Expire'
    );
    expect(message()).toContain('labels.text.You will be signed out because of inactivity in');
    expect(message()).toContain('1:05');
  });

  it('counts down every second and stops at zero', () => {
    jest.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(message()).toContain('0:59');

    jest.advanceTimersByTime(120 * 1000);
    fixture.detectChanges();
    expect(message()).toContain('0:00');
  });

  it('counts down to a new deadline when it moves', () => {
    jest.advanceTimersByTime(60 * 1000);
    fixture.componentInstance.setDeadline(Date.now() + 50 * 1000);
    fixture.detectChanges();

    expect(message()).toContain('0:50');
  });

  it('closes with "stay" when the user stays signed in', () => {
    fixture.nativeElement.querySelector('#session-timeout-warning-stay').click();
    expect(dialogRef.close).toHaveBeenCalledWith('stay');
  });

  it('closes with "signOut" when the user signs out', () => {
    fixture.nativeElement.querySelector('#session-timeout-warning-sign-out').click();
    expect(dialogRef.close).toHaveBeenCalledWith('signOut');
  });
});
