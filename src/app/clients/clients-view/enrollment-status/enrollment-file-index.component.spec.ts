/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import { SettingsService } from 'app/settings/settings.service';
import type { EnrollmentFileIndex, EnrollmentFileIndexSummary } from 'app/tasks/enrollment-dashboard.models';
import { EnrollmentFileIndexComponent, EnrollmentFileIndexView } from './enrollment-file-index.component';

const complete: EnrollmentFileIndexSummary = {
  status: 'COMPLETE',
  indexedCount: 2,
  requiredCount: 2,
  missingCount: 0
};

const index: EnrollmentFileIndex = {
  ...complete,
  entries: [
    {
      documentType: 'Official identification',
      stage: 'BIOMETRICS_KYC',
      system: 'DIDIT',
      externalId: 'didit-1',
      custodian: 'Compliance',
      status: 'INDEXED'
    },
    {
      documentType: 'Signed contract',
      stage: 'ACTIVATION',
      system: 'MIFIEL',
      externalId: null,
      custodian: null,
      status: 'MISSING'
    },
    {
      documentType: 'Activation record',
      stage: 'ACTIVATION',
      system: 'MIFOS_X',
      externalId: null,
      custodian: 'Operations',
      status: 'NOT_YET_REQUIRED'
    },
    { documentType: null, stage: null, system: null, externalId: null, custodian: null, status: null }
  ],
  accessLog: [
    {
      accessedAt: '2026-12-16T12:00:00Z',
      user: 'Synthetic auditor',
      role: 'Internal audit',
      resource: 'FILE_INDEX'
    }
  ]
};

describe('EnrollmentFileIndexComponent', () => {
  let fixture: ComponentFixture<EnrollmentFileIndexComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        EnrollmentFileIndexComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: { datetimeFormat: 'yyyy-MM-dd HH:mm', language: { code: 'en', name: 'en-US' } }
        }
      ]
    });
  });

  function render(summary: EnrollmentFileIndexSummary | null, view: EnrollmentFileIndexView): HTMLElement {
    fixture = TestBed.createComponent(EnrollmentFileIndexComponent);
    fixture.componentRef.setInput('summary', summary);
    fixture.componentRef.setInput('view', view);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it.each([
    [
      complete,
      'enrollmentStatus.fileIndex.complete',
      'enrollmentStatus.fileIndex.indexedCount'
    ],
    [
      { ...complete, status: 'MISSING_ITEMS', missingCount: 1 },
      'enrollmentStatus.fileIndex.missingItems',
      'enrollmentStatus.fileIndex.indexedCount'
    ],
    [
      { ...complete, indexedCount: 0, requiredCount: 0 },
      'enrollmentStatus.fileIndex.complete',
      'enrollmentStatus.fileIndex.noneRequired'
    ],
    [
      { status: 'UNKNOWN', indexedCount: null, requiredCount: null, missingCount: null },
      'enrollmentStatus.notAvailable',
      ''
    ]
  ] as [
    EnrollmentFileIndexSummary,
    string,
    string
  ][])('summarises %j without its details', (summary, chip, count) => {
    const element = render(summary, { kind: 'closed' });
    expect(element.querySelector('.status-chip')?.textContent).toContain(chip);
    expect(element.textContent).toContain(count);
    expect(element.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('table')).toBeNull();
  });

  it('asks to open and to close the details', () => {
    const toggled = jest.fn();
    const element = render(complete, { kind: 'closed' });
    fixture.componentInstance.toggled.subscribe(toggled);
    element.querySelector('button')!.click();
    fixture.componentRef.setInput('view', { kind: 'open', index });
    fixture.detectChanges();
    expect(element.querySelector('button')!.getAttribute('aria-expanded')).toBe('true');
    element.querySelector('button')!.click();
    expect(toggled.mock.calls).toEqual([
      [true],
      [false]
    ]);
  });

  it('shows where each document is kept, its status as text and no way to open it', () => {
    const element = render(complete, { kind: 'open', index });
    const rows = Array.from(element.querySelectorAll('tbody tr'), (row) =>
      Array.from(row.querySelectorAll('td'), (cell) => cell.textContent!.replace(/\s+/g, ' ').trim())
    );
    expect(rows).toEqual([
      [
        'Official identification',
        'enrollmentStatus.systems.DIDIT',
        'didit-1',
        'Compliance',
        'check_circle enrollmentStatus.fileIndex.statuses.INDEXED'
      ],
      [
        'Signed contract',
        'enrollmentStatus.systems.MIFIEL',
        'enrollmentStatus.notAvailable',
        'enrollmentStatus.notAvailable',
        'error_outline enrollmentStatus.fileIndex.statuses.MISSING'
      ],
      [
        'Activation record',
        'enrollmentStatus.systems.MIFOS_X',
        'enrollmentStatus.notAvailable',
        'Operations',
        'schedule enrollmentStatus.fileIndex.statuses.NOT_YET_REQUIRED'
      ],
      [
        ...Array(4).fill('enrollmentStatus.notAvailable'),
        'help_outline enrollmentStatus.notAvailable'
      ]
    ]);
    expect(element.querySelectorAll('tbody .tone-neutral')).toHaveLength(2);
    expect(element.querySelectorAll('a, button')).toHaveLength(1);
  });

  it('lists who opened the index, in which role and when', () => {
    const access = render(complete, { kind: 'open', index }).querySelector('.access-log')!;
    expect(access.textContent).toContain('Synthetic auditor');
    expect(access.textContent).toContain('Internal audit');
    expect(access.textContent).toContain('enrollmentStatus.fileIndex.title');
    expect(access.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-16T12:00:00Z');
    expect(fixture.nativeElement.textContent).toContain('enrollmentStatus.accessLog.description');
  });

  it('tells an empty index and log from ones that are not available', () => {
    const empty = render(complete, { kind: 'open', index: { ...index, entries: [], accessLog: [] } }).textContent;
    expect(empty).toContain('enrollmentStatus.fileIndex.empty');
    expect(empty).toContain('enrollmentStatus.accessLog.empty');
    const missing = render(complete, { kind: 'open', index: { ...index, entries: null, accessLog: null } }).textContent;
    expect(missing).toContain('enrollmentStatus.notAvailable');
    expect(missing).not.toContain('enrollmentStatus.accessLog.description');
  });

  it('announces loading and errors, which can still be closed when the summary is gone', () => {
    expect(render(complete, { kind: 'loading' }).querySelector('[role="status"]')?.textContent).toContain(
      'enrollmentStatus.fileIndex.loading'
    );
    const element = render(null, { kind: 'error', message: 'enrollmentStatus.fileIndex.error' });
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('enrollmentStatus.fileIndex.error');
    expect(element.querySelector('button')).not.toBeNull();
  });
});
