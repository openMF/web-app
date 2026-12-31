/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import { SettingsService } from 'app/settings/settings.service';
import type { EnrollmentDashboard, EnrollmentRetention } from 'app/tasks/enrollment-dashboard.models';
import { EnrollmentRegulatoryComponent } from './enrollment-regulatory.component';

type Inputs = Partial<Record<'fileIndex' | 'retention' | 'c0441', unknown>>;

const active: EnrollmentRetention = {
  status: 'ACTIVE',
  retainUntil: '2036-12-31',
  extended: false,
  extensionReason: null
};

describe('EnrollmentRegulatoryComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        EnrollmentRegulatoryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: { dateFormat: 'yyyy-MM-dd', language: { code: 'en', name: 'en-US' } }
        }
      ]
    });
  });

  function render(inputs: Inputs): HTMLElement {
    const fixture = TestBed.createComponent(EnrollmentRegulatoryComponent);
    Object.entries(inputs).forEach(
      ([
        name,
        value
      ]) => fixture.componentRef.setInput(name, value)
    );
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function rule(inputs: Inputs, name: string): HTMLElement {
    return render(inputs).querySelector(`[data-rule="${name}"]`)!;
  }

  it('hides unsupported facts and shows the ones not supplied as not available', () => {
    expect(render({}).querySelector('[data-rule]')).toBeNull();
    const rules = render({ fileIndex: null, retention: null, c0441: null }).querySelectorAll('[data-rule]');
    expect(rules).toHaveLength(3);
    rules.forEach((item) =>
      expect(item.querySelector('.status-chip')?.textContent).toContain('enrollmentStatus.notAvailable')
    );
  });

  it.each([
    [
      'NOT_STARTED',
      'enrollmentStatus.statuses.NOT_STARTED'
    ],
    [
      'NOT_APPLICABLE',
      'enrollmentStatus.regulatory.notApplicable'
    ],
    [
      'UNKNOWN',
      'enrollmentStatus.notAvailable'
    ]
  ] as const)('shows a retention that is %s without a date', (status, label) => {
    const retention = rule({ retention: { ...active, status, retainUntil: null } }, 'retention');
    expect(retention.querySelector('.status-chip > span')?.textContent?.trim()).toBe(label);
    expect(retention.querySelector('time')).toBeNull();
    expect(retention.querySelector('.extension')).toBeNull();
  });

  it('shows the calendar date a file is retained until', () => {
    const retention = rule({ retention: active }, 'retention');
    expect(retention.querySelector('.status-chip')?.textContent).toContain('enrollmentStatus.regulatory.retainedUntil');
    expect(retention.querySelector('time')?.textContent).toBe('2036-12-31');
    expect(retention.querySelector('.extension')).toBeNull();
  });

  it('says when the date of an active retention was not received', () => {
    const chip = rule({ retention: { ...active, retainUntil: null } }, 'retention').querySelector('.status-chip')!;
    expect(chip.textContent).toMatch(/enrollmentStatus\.regulatory\.retainedUntil\s+enrollmentStatus\.notAvailable/);
    expect(chip.classList).toContain('tone-neutral');
    expect(chip.querySelector('time')).toBeNull();
  });

  it.each([
    [
      'AUDIT',
      'enrollmentStatus.regulatory.extensions.AUDIT'
    ],
    [
      'LITIGATION',
      'enrollmentStatus.regulatory.extensions.LITIGATION'
    ],
    [
      'PROCEEDING',
      'enrollmentStatus.regulatory.extensions.PROCEEDING'
    ],
    [
      null,
      'enrollmentStatus.regulatory.extended'
    ]
  ])('explains a retention extended because of %s', (extensionReason, label) => {
    const retention = rule({ retention: { ...active, extended: true, extensionReason } }, 'retention');
    expect(retention.querySelector('.extension')?.textContent).toBe(label);
  });

  it.each([
    [
      'COMPLETE',
      'enrollmentStatus.fileIndex.complete'
    ],
    [
      'INCOMPLETE',
      'enrollmentStatus.regulatory.incomplete'
    ],
    [
      'NOT_APPLICABLE',
      'enrollmentStatus.regulatory.notApplicable'
    ],
    [
      'UNKNOWN',
      'enrollmentStatus.notAvailable'
    ]
  ] as [
    NonNullable<EnrollmentDashboard['c0441']>['status'],
    string
  ][])('shows C-0441 data that is %s', (status, label) => {
    const c0441 = rule({ c0441: { status } }, 'c0441');
    expect(c0441.querySelector('.status-chip')?.textContent).toContain(label);
    expect(c0441.textContent?.includes('enrollmentStatus.regulatory.c0441Blocking')).toBe(status === 'INCOMPLETE');
  });
});
