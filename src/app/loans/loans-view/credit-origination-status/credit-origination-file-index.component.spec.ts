/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, jest } from '@jest/globals';
import { Observable, Subject, of, throwError } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';
import { normalizeCreditOriginationBoard } from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import { CreditOriginationFileIndexComponent } from './credit-origination-file-index.component';

describe('CreditOriginationFileIndexComponent', () => {
  let fixture: ComponentFixture<CreditOriginationFileIndexComponent>;
  let loan: jest.Mock<(id: number) => Observable<unknown>>;
  let prospect: jest.Mock<(id: string) => Observable<unknown>>;
  const text = () => fixture.nativeElement.textContent as string;
  const toggle = () => {
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
  };

  const summary = { status: 'MISSING_ITEMS', indexedCount: 1, requiredCount: 2, missingCount: 1 };
  const index = {
    ...summary,
    creditApplicationId: 87,
    entries: [
      {
        document: 'IDENTIFICATION',
        stage: 'ONBOARDING',
        system: 'DIDIT',
        externalId: 'did_synthetic',
        custodian: 'Compliance',
        status: 'INDEXED'
      },
      { document: 'NATIVE_LOAN', system: 'MIFOS_X', externalId: '000000087', custodian: 'MIFOS_X', status: 'INDEXED' },
      { document: 'FUTURE_DOCUMENT', status: 'MISSING' }
    ],
    accessLog: [{ accessedAt: '2026-12-08T16:18:00Z', user: 'synthetic.auditor', role: 'Auditor' }]
  };
  const board = (fields: Record<string, unknown> = {}) =>
    normalizeCreditOriginationBoard({
      creditApplicationId: 87,
      clientId: 90,
      stages: [],
      fileIndexSummary: summary,
      ...fields
    });

  function show(response: Observable<unknown> = of(index), fields: Record<string, unknown> = {}): void {
    loan = jest.fn(() => response);
    prospect = jest.fn(() => response);
    TestBed.configureTestingModule({
      imports: [
        CreditOriginationFileIndexComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: LoansService,
          useValue: { getCreditOriginationFileIndex: loan, getCreditProspectFileIndex: prospect }
        },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm', language: { code: 'en' } }
        }
      ]
    });
    fixture = TestBed.createComponent(CreditOriginationFileIndexComponent);
    fixture.componentRef.setInput('board', board(fields));
    fixture.detectChanges();
  }

  it('reads the audited index once, only when the user opens it', () => {
    show();
    expect(loan).not.toHaveBeenCalled();
    expect(text()).toContain('creditOrigination.fileIndex.audited');
    expect(text()).not.toContain('did_synthetic');

    toggle();
    expect(loan).toHaveBeenCalledWith(87);
    expect(prospect).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).toHaveLength(3);
    expect(text()).toContain('did_synthetic');
    expect(text()).not.toContain('MIFOS_X');
    expect(text()).toContain('creditOrigination.fileIndex.unknownDocument');
    expect(text()).not.toContain('FUTURE_DOCUMENT');
    expect(fixture.nativeElement.querySelector('.access-log').textContent).toContain('synthetic.auditor');

    // A board refresh brings a new object and must not consult the file again.
    fixture.componentRef.setInput('board', board());
    fixture.detectChanges();
    expect(loan).toHaveBeenCalledTimes(1);

    toggle();
    expect(text()).not.toContain('did_synthetic');
    expect(loan).toHaveBeenCalledTimes(1);
  });

  it('opens the file of a CRM application by its Application ID', () => {
    show(of({ ...index, creditApplicationId: undefined, applicationId: 'CRM-0003' }), {
      creditApplicationId: null,
      clientId: null,
      applicationId: 'CRM-0003'
    });
    toggle();

    expect(prospect).toHaveBeenCalledWith('CRM-0003');
    expect(loan).not.toHaveBeenCalled();
    expect(text()).toContain('did_synthetic');
  });

  it.each([
    [
      'another application',
      of({ ...index, creditApplicationId: 88 }),
      'creditOrigination.fileIndex.error'
    ],
    [
      'a missing permission',
      throwError(() => new HttpErrorResponse({ status: 403 })),
      'creditOrigination.fileIndex.forbidden'
    ],
    [
      'an unrecorded access',
      throwError(() => new HttpErrorResponse({ status: 500 })),
      'creditOrigination.fileIndex.error'
    ]
  ])('shows no entries for %s', (_case, response, message) => {
    show(response);
    toggle();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(message);
    expect(text()).not.toContain('did_synthetic');
  });

  it('drops the answer when the index is closed before it arrives', () => {
    const response = new Subject<unknown>();
    show(response);
    toggle();
    toggle();
    response.next(index);
    fixture.detectChanges();

    expect(response.observed).toBe(false);
    expect(text()).not.toContain('did_synthetic');
  });

  it('never calls an unverified file complete', () => {
    show(of(null), { fileIndexSummary: { status: 'UNKNOWN' } });
    expect(text()).toContain('creditOrigination.guidance.notVerified');
    expect(text()).toContain('creditOrigination.fileIndex.unknown');

    TestBed.resetTestingModule();
    show(of(null), { fileIndexSummary: undefined });
    expect(text()).toContain('creditOrigination.fileIndex.unavailable');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });
});
