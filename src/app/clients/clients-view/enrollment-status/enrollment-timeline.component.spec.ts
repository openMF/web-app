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
import type { EnrollmentTimelineEvent } from 'app/tasks/enrollment-dashboard.models';
import { EnrollmentTimelineComponent } from './enrollment-timeline.component';

describe('EnrollmentTimelineComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        EnrollmentTimelineComponent,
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

  function render(events: EnrollmentTimelineEvent[] | null): HTMLElement {
    const fixture = TestBed.createComponent(EnrollmentTimelineComponent);
    fixture.componentRef.setInput('events', events);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('shows the events in the order received and marks the human decisions', () => {
    const events = render([
      {
        occurredAt: '2026-12-16T12:00:00Z',
        stage: 'COMPLIANCE',
        title: 'Compliance review started',
        actor: 'Synthetic officer',
        humanDecision: true,
        source: 'TWENTY_CRM'
      },
      {
        occurredAt: '2026-12-10T12:00:00Z',
        stage: null,
        title: null,
        actor: null,
        humanDecision: false,
        source: 'MIFOS_X'
      }
    ]).querySelectorAll('.events li');

    expect(events).toHaveLength(2);
    expect(events[0].textContent).toContain('Compliance review started');
    expect(events[0].textContent).toContain('Synthetic officer');
    expect(events[0].textContent).toContain('enrollmentStatus.stages.compliance');
    expect(events[0].textContent).toContain('enrollmentStatus.systems.TWENTY_CRM');
    expect(events[0].textContent).toContain('enrollmentStatus.timeline.humanDecision');
    expect(events[0].querySelector('time')?.getAttribute('datetime')).toBe('2026-12-16T12:00:00Z');
    expect(events[1].textContent).toContain('enrollmentStatus.notAvailable');
    expect(events[1].textContent).toContain('enrollmentStatus.systems.MIFOS_X');
    expect(events[1].textContent).not.toContain('enrollmentStatus.timeline.humanDecision');
  });

  it.each([
    [
      [],
      'enrollmentStatus.timeline.empty'
    ],
    [
      null,
      'enrollmentStatus.notAvailable'
    ]
  ])('explains a timeline of %j and always shows the legend', (events, message) => {
    const element = render(events);
    expect(element.textContent).toContain(message);
    expect(Array.from(element.querySelectorAll('.legend li'), (item) => item.textContent)).toEqual([
      'enrollmentStatus.traffic.yellow',
      'enrollmentStatus.traffic.orange',
      'enrollmentStatus.traffic.red'
    ]);
  });
});
