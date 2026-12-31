/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, finalize, Observable, of, Subject, throwError } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';
import type {
  EnrollmentDashboard,
  EnrollmentDashboardStage,
  EnrollmentDashboardStageName
} from 'app/tasks/enrollment-dashboard.models';
import { EnrollmentCasesResponse, TasksService } from 'app/tasks/tasks.service';
import azAz from 'assets/translations/az-AZ.json';
import enUs from 'assets/translations/en-US.json';
import { EnrollmentStatusComponent } from './enrollment-status.component';

const entryDate = '2026-12-09T12:00:00Z';

const registration: EnrollmentDashboardStage = {
  name: 'COMMERCIAL_REGISTRATION',
  status: 'COMPLETED',
  completedAt: entryDate,
  aging: { days: 11, trafficLight: 'RED', source: 'TWENTY_CRM_TIMELINE' }
};

const kyc: EnrollmentDashboardStage = {
  name: 'BIOMETRICS_KYC',
  status: 'IN_PROGRESS',
  enteredAt: entryDate,
  kycLevel: 2,
  responsibleOfficer: 'Synthetic reviewer',
  responsibleRole: 'Verification team',
  pendingRequirements: [
    'Upload new identification',
    'Confirm address'
  ],
  actionRequiredReason: 'Identification proof was rejected',
  aging: { days: 5, trafficLight: 'YELLOW', source: 'TWENTY_CRM_TIMELINE' }
};

const dashboard: EnrollmentDashboard = {
  sourceStatus: 'AVAILABLE',
  sourceObservedAt: '2026-12-16T12:00:00Z',
  status: 'IN_PROGRESS',
  currentStage: 'BIOMETRICS_KYC',
  crmState: 'ACTION_REQUIRED',
  mifosClientId: 42,
  mifosClientActive: false,
  stages: [
    kyc,
    registration
  ],
  humanDecisions: []
};

function response(changes: Partial<EnrollmentDashboard> = {}, clientId = 42): EnrollmentCasesResponse {
  return { pageItems: [{ clientId, enrollmentDashboard: { ...dashboard, ...changes } }] };
}

describe('EnrollmentStatusComponent', () => {
  let fixture: ComponentFixture<EnrollmentStatusComponent>;
  let readCases: jest.Mock<Observable<EnrollmentCasesResponse>>;
  let clientParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let visibility: jest.SpyInstance<DocumentVisibilityState>;

  beforeEach(() => {
    visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    clientParams = new BehaviorSubject(convertToParamMap({ clientId: '42' }));
    readCases = jest.fn(() => of(response()));
    TestBed.configureTestingModule({
      imports: [
        EnrollmentStatusComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'yyyy-MM-dd',
            datetimeFormat: 'yyyy-MM-dd HH:mm',
            language: { code: 'en', name: 'en-US' }
          }
        },
        { provide: TasksService, useValue: { getEnrollmentCases: readCases } },
        { provide: ActivatedRoute, useValue: { parent: { paramMap: clientParams.asObservable() } } }
      ]
    });
  });

  afterEach(() => {
    fixture?.destroy();
    visibility.mockRestore();
  });

  function render(projected?: EnrollmentCasesResponse) {
    if (projected) readCases.mockReturnValue(of(projected));
    fixture = TestBed.createComponent(EnrollmentStatusComponent);
    fixture.detectChanges();
  }

  function stage(id: string): HTMLElement {
    return fixture.nativeElement.querySelector(`[data-stage="${id}"]`);
  }

  it('loads the current profile and renders the four connected WEB-1056 stages in business order', () => {
    render();

    expect(readCases).toHaveBeenCalledWith({ view: 'enrollment', clientId: '42', offset: 0, limit: 1 });
    const track: HTMLOListElement = fixture.nativeElement.querySelector('ol.progress-track');
    expect(Array.from(track.children, (node) => (node as HTMLElement).dataset.stage)).toEqual([
      'registration',
      'kyc',
      'compliance',
      'activation'
    ]);
    expect(stage('kyc').getAttribute('aria-current')).toBe('step');
    expect(track.querySelector('table')).toBeNull();
    expect(azAz.enrollmentStatus.statuses.ACTIVE).toBe('Aktiv');
    expect(enUs.enrollmentStatus.stages.documentValidation).toBeTruthy();
  });

  it('shows loading while the first read is in flight', () => {
    readCases.mockReturnValue(new Subject());
    render();
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('enrollmentStatus.loading');
  });

  it.each([
    [
      'NEW',
      'COMMERCIAL_REGISTRATION',
      'registration'
    ],
    [
      'DATA_COLLECTED',
      'COMMERCIAL_REGISTRATION',
      'registration'
    ],
    [
      'IDENTIFICATION_AND_TAX_DOCUMENTS',
      'COMMERCIAL_REGISTRATION',
      'registration'
    ],
    [
      'UNDER_VERIFICATION',
      'BIOMETRICS_KYC',
      'kyc'
    ],
    [
      'ACTION_REQUIRED',
      'BIOMETRICS_KYC',
      'kyc'
    ],
    [
      'VERIFIED',
      'BIOMETRICS_KYC',
      'kyc'
    ],
    [
      'HUMAN_REVIEW',
      'COMPLIANCE',
      'compliance'
    ],
    [
      'COMPLIANCE_REVIEW',
      'COMPLIANCE',
      'compliance'
    ],
    [
      'WON',
      'ACTIVATION',
      'activation'
    ]
  ] as const)('presents %s in its current timeline stage', (crmState, name, id) => {
    const currentStage: EnrollmentDashboardStageName = name;
    render(
      response({
        crmState,
        currentStage,
        stages: [{ ...kyc, name, actionRequiredReason: null }]
      })
    );

    expect(stage(id).querySelector('.stage-status')?.textContent).toContain(`enrollmentStatus.crmStatuses.${crmState}`);
    expect(stage(id).querySelector('time')?.getAttribute('datetime')).toBe(entryDate);
    expect(stage(id).textContent).toContain('Synthetic reviewer');
    if (crmState === 'WON') {
      expect(stage(id).textContent).toContain('enrollmentStatus.messages.activationPending');
      expect(stage(id).textContent).not.toContain('enrollmentStatus.stages.activeCustomer');
    }
  });

  it.each([
    1,
    2,
    3
  ] as const)('shows the backend KYC level %i, date and responsible team', (kycLevel) => {
    render(response({ crmState: 'UNDER_VERIFICATION', stages: [{ ...kyc, kycLevel }] }));
    expect(stage('kyc').textContent).toContain(`enrollmentStatus.stages.kycLevel${kycLevel}`);
    expect(stage('kyc').textContent).toContain('Verification team');
    expect(stage('kyc').querySelector('time')?.textContent).toContain('2026-12-09');
    expect(stage('kyc').textContent).not.toContain('Identification proof was rejected');
  });

  it('shows the authoritative reason and requirements for action required', () => {
    render();
    expect(stage('kyc').textContent).toContain('Identification proof was rejected');
    expect(Array.from(stage('kyc').querySelectorAll('.requirements li'), (item) => item.textContent)).toEqual(
      kyc.pendingRequirements
    );
  });

  it('shows a green completion check and keeps historical days visible without a warning', () => {
    render();
    expect(stage('registration').querySelector('.stage-marker.stage-completed')?.textContent).toContain('check');
    expect(stage('registration').querySelector('dd:last-child')?.textContent).toContain('2026-12-09');
    expect(stage('registration').textContent).toContain('enrollmentStatus.fields.daysSinceAction');
    expect(stage('registration').querySelector('.aging-indicator')).toBeNull();
  });

  it.each([
    [
      0,
      'NONE',
      null,
      ''
    ],
    [
      1,
      'YELLOW',
      'yellow',
      'enrollmentStatus.statuses.PENDING'
    ],
    [
      5,
      'YELLOW',
      'yellow',
      'enrollmentStatus.statuses.PENDING'
    ],
    [
      6,
      'ORANGE',
      'orange',
      'enrollmentStatus.traffic.needsAttention'
    ],
    [
      10,
      'ORANGE',
      'orange',
      'enrollmentStatus.traffic.needsAttention'
    ],
    [
      11,
      'RED',
      'red',
      'enrollmentStatus.traffic.overdue'
    ]
  ] as const)('displays the matching backend aging indicator for day %i', (days, trafficLight, color, label) => {
    render(
      response({
        stages: [{ ...kyc, aging: { days, trafficLight, source: 'TWENTY_CRM_TIMELINE' } }]
      })
    );
    const node = stage('kyc');
    const indicator = node.querySelector('.aging-indicator');
    expect(node.textContent).toContain('enrollmentStatus.fields.daysSinceAction');
    expect(node.querySelector('.aging-result')?.firstChild?.textContent?.trim()).toBe(String(days));
    if (color) {
      expect(indicator?.classList).toContain(`stage-${color}`);
      expect(indicator?.textContent).toContain(label);
    } else {
      expect(indicator).toBeNull();
    }
    expect(node.querySelector('.stage-status')?.textContent).toContain('enrollmentStatus.crmStatuses.ACTION_REQUIRED');
  });

  it('uses the backend traffic light without deriving it from elapsed dates', () => {
    render(
      response({
        stages: [{ ...kyc, aging: { days: 2, trafficLight: 'RED', source: 'TWENTY_CRM_TIMELINE' } }]
      })
    );
    expect(stage('kyc').querySelector('.aging-indicator.stage-red')).not.toBeNull();
  });

  it('handles missing details and distinguishes unreadable requirements from confirmed empty requirements', () => {
    render(
      response({
        stages: [
          {
            name: 'BIOMETRICS_KYC',
            status: 'IN_PROGRESS',
            aging: { days: null, trafficLight: 'UNKNOWN', source: null }
          },
          { ...registration, pendingRequirements: [] }
        ],
        humanDecisions: null
      })
    );

    expect(stage('kyc').textContent).toContain('enrollmentStatus.notAvailable');
    expect(stage('kyc').textContent).not.toContain('enrollmentStatus.stages.kycLevel');
    expect(stage('kyc').querySelector('.aging-indicator')).toBeNull();
    expect(stage('registration').textContent).toContain('enrollmentStatus.messages.noRequirements');
    expect(fixture.nativeElement.querySelector('.decision-history').textContent).toContain(
      'enrollmentStatus.notAvailable'
    );
  });

  it('renders all four decision types with the decision, actor and recorded timestamp', () => {
    const history = [
      [
        'HUMAN_REVIEW',
        'humanReview',
        'Reviewed'
      ],
      [
        'CREDIT_BUREAU_AUTHORIZATION',
        'creditBureau',
        'Authorized'
      ],
      [
        'AML_DECISION',
        'aml',
        'Cleared'
      ],
      [
        'ONBOARDING_APPROVAL',
        'onboardingApproval',
        'Approved'
      ]
    ] as const;
    render(
      response({
        humanDecisions: history.map(
          ([
              type,
              ,
              decision
            ], index) => ({
            type,
            decision,
            responsibleUser: `Reviewer ${index + 1}`,
            decidedAt: entryDate
          })
        )
      })
    );

    const entries: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.decisions .decision');
    expect(entries).toHaveLength(4);
    history.forEach(
      ([
          ,
          label,
          decision
        ], index) => {
        expect(entries[index].textContent).toContain(`enrollmentStatus.decisions.${label}`);
        expect(entries[index].textContent).toContain(decision);
        expect(entries[index].textContent).toContain(`Reviewer ${index + 1}`);
        expect(entries[index].querySelector('time')?.getAttribute('datetime')).toBe(entryDate);
        expect(entries[index].querySelector('time')?.textContent).toMatch(/2026-12-09 \d{2}:\d{2}/);
      }
    );
  });

  it('confirms Won only with a matching active Mifos client and shows the client ID', () => {
    render(
      response({
        crmState: 'WON',
        status: 'COMPLETED',
        currentStage: 'ACTIVATION',
        mifosClientActive: true,
        stages: [{ name: 'ACTIVATION', status: 'COMPLETED' }]
      })
    );
    expect(stage('activation').querySelector('.stage-marker.stage-completed')).not.toBeNull();
    expect(stage('activation').textContent).toContain('enrollmentStatus.stages.activeCustomer');
    expect(stage('activation').textContent).toContain('enrollmentStatus.fields.mifosClientId42');
  });

  it.each([
    null,
    84
  ])('withholds Won confirmation if the backend client ID is %s', (mifosClientId) => {
    render(
      response({
        crmState: 'WON',
        status: 'COMPLETED',
        currentStage: 'ACTIVATION',
        mifosClientActive: true,
        mifosClientId,
        stages: [{ name: 'ACTIVATION', status: 'COMPLETED' }]
      })
    );
    expect(stage('activation').textContent).not.toContain('enrollmentStatus.stages.activeCustomer');
    expect(stage('activation').textContent).not.toContain('enrollmentStatus.fields.mifosClientId');
  });

  it.each([
    [
      'STALE',
      'stale'
    ],
    [
      'MISSING',
      'missing'
    ],
    [
      'UNAVAILABLE',
      'unavailable'
    ]
  ] as const)('shows %s and withholds stage claims and decisions', (sourceStatus, message) => {
    render(response({ sourceStatus, mifosClientActive: true }));
    expect(fixture.nativeElement.querySelector('.notice').textContent).toContain(
      `enrollmentStatus.messages.${message}`
    );
    expect(stage('kyc').textContent).toContain('enrollmentStatus.notAvailable');
    expect(stage('kyc').textContent).not.toContain('Synthetic reviewer');
    expect(stage('kyc').hasAttribute('aria-current')).toBe(false);
    expect(fixture.nativeElement.querySelector('.decision-history').textContent).toContain(
      'enrollmentStatus.notAvailable'
    );
    if (sourceStatus === 'STALE') {
      expect(fixture.nativeElement.querySelector('.notice time').getAttribute('datetime')).toBe(
        dashboard.sourceObservedAt
      );
    }
  });

  it.each([
    [
      'UNKNOWN',
      'enrollmentStatus.messages.unavailable'
    ],
    [
      'LOST',
      'enrollmentStatus.crmStatuses.LOST'
    ]
  ] as const)('presents %s without implying any current stage', (crmState, label) => {
    render(response({ crmState, status: crmState, currentStage: null, stages: [] }));
    expect(fixture.nativeElement.querySelector('.notice').textContent).toContain(label);
    expect(fixture.nativeElement.querySelector('[aria-current="step"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.decision-history').textContent).toContain(
      'enrollmentStatus.decisions.empty'
    );
  });

  it('keeps a legacy response readable without treating WEB-1056 evidence as CRM progress', () => {
    render({
      pageItems: [
        {
          clientId: 42,
          clientLifecycleStatus: 'ACTIVE',
          enrollmentStages: [{ name: 'ACTIVATION', status: 'COMPLETED', source: 'm_client.status_enum' }]
        }
      ]
    });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('enrollmentStatus.messages.unavailable');
    expect(text).not.toContain('enrollmentStatus.stages.activeCustomer');
    expect(text).not.toContain('m_client');
  });

  it.each([
    [[]],
    [[{ clientId: 84 }]]
  ])('shows empty when there is no matching client in the page', (pageItems) => {
    render({ pageItems });
    expect(fixture.nativeElement.textContent).toContain('enrollmentStatus.empty');
  });

  it.each([
    [
      403,
      'enrollmentStatus.errors.forbidden'
    ],
    [
      404,
      'enrollmentStatus.messages.unavailable'
    ],
    [
      500,
      'enrollmentStatus.errors.generic'
    ]
  ])('renders a safe message for an HTTP %i response', (status, label) => {
    readCases.mockReturnValue(throwError(() => ({ status, message: 'Synthetic private error' })));
    render();
    expect(fixture.nativeElement.textContent).toContain(label);
    expect(fixture.nativeElement.textContent).not.toContain('Synthetic private error');
  });

  it('refreshes, recovers from an API error, and stops after destruction', fakeAsync(() => {
    readCases.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    render();
    expect(fixture.nativeElement.textContent).toContain('enrollmentStatus.errors.generic');

    tick(29_999);
    expect(readCases).toHaveBeenCalledTimes(1);
    tick(1);
    fixture.detectChanges();
    expect(stage('kyc').textContent).toContain('enrollmentStatus.crmStatuses.ACTION_REQUIRED');
    expect(readCases).toHaveBeenCalledTimes(2);

    fixture.destroy();
    tick(60_000);
    expect(readCases).toHaveBeenCalledTimes(2);
  }));

  it('cancels in-flight requests when hidden, when the client changes and when leaving the tab', fakeAsync(() => {
    const cancel = jest.fn();
    readCases.mockReturnValue(new Subject<EnrollmentCasesResponse>().pipe(finalize(cancel)));
    render();

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cancel).toHaveBeenCalledTimes(1);
    tick(60_000);
    expect(readCases).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(readCases).toHaveBeenCalledTimes(2);
    clientParams.next(convertToParamMap({ clientId: '84' }));
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(readCases).toHaveBeenLastCalledWith({ view: 'enrollment', clientId: '84', offset: 0, limit: 1 });

    fixture.destroy();
    expect(cancel).toHaveBeenCalledTimes(3);
  }));

  it('waits for a fresh response before showing progress after the browser tab becomes visible again', () => {
    const refreshed = new Subject<EnrollmentCasesResponse>();
    readCases.mockReturnValueOnce(of(response())).mockReturnValueOnce(refreshed);
    render();

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('enrollmentStatus.loading');
    expect(stage('kyc')).toBeNull();
    refreshed.next(response({ sourceStatus: 'STALE' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('enrollmentStatus.messages.stale');
  });

  it('times out an unresponsive read before the next poll can start', fakeAsync(() => {
    const cancel = jest.fn();
    readCases.mockReturnValueOnce(new Subject<EnrollmentCasesResponse>().pipe(finalize(cancel)));
    render();

    tick(29_999);
    expect(readCases).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    tick(1);
    expect(readCases).toHaveBeenCalledTimes(2);
    fixture.destroy();
  }));
});
