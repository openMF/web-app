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
  EnrollmentDashboardStageName,
  EnrollmentFileIndex
} from 'app/tasks/enrollment-dashboard.models';
import { EnrollmentCasesResponse, TasksService } from 'app/tasks/tasks.service';
import azAz from 'assets/translations/az-AZ.json';
import enUs from 'assets/translations/en-US.json';
import esMx from 'assets/translations/es-MX.json';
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

const activeClient: Partial<EnrollmentDashboard> = {
  crmState: 'WON',
  status: 'COMPLETED',
  currentStage: 'ACTIVATION',
  mifosClientActive: true,
  stages: [{ name: 'ACTIVATION', status: 'COMPLETED', completedAt: '2026-12-15T12:00:00Z' }]
};

const v13Fields: Partial<EnrollmentDashboard> = {
  applicationId: 'OPP-42',
  maskedIdHash: '9f2c…81ae',
  timeline: [],
  fileIndexSummary: { status: 'MISSING_ITEMS', indexedCount: 1, requiredCount: 3, missingCount: 2 },
  retention: { status: 'NOT_STARTED', retainUntil: null, extended: null, extensionReason: null },
  c0441: { status: 'INCOMPLETE' }
};

const fileIndex: EnrollmentFileIndex = {
  status: 'MISSING_ITEMS',
  indexedCount: 1,
  requiredCount: 3,
  missingCount: 2,
  entries: [
    {
      documentType: 'Official identification',
      stage: 'BIOMETRICS_KYC',
      system: 'DIDIT',
      externalId: 'didit-1',
      custodian: 'Compliance',
      status: 'INDEXED'
    }
  ],
  accessLog: []
};

function response(changes: Partial<EnrollmentDashboard> = {}, clientId = 42): EnrollmentCasesResponse {
  return { pageItems: [{ clientId, enrollmentDashboard: { ...dashboard, ...changes } }] };
}

describe('EnrollmentStatusComponent', () => {
  let fixture: ComponentFixture<EnrollmentStatusComponent>;
  let readCases: jest.Mock<Observable<EnrollmentCasesResponse>>;
  let readFileIndex: jest.Mock<Observable<EnrollmentFileIndex>>;
  let clientParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let visibility: jest.SpyInstance<DocumentVisibilityState>;

  beforeEach(() => {
    visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    clientParams = new BehaviorSubject(convertToParamMap({ clientId: '42' }));
    readCases = jest.fn(() => of(response()));
    readFileIndex = jest.fn(() => of(fileIndex));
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
        { provide: TasksService, useValue: { getEnrollmentCases: readCases, getEnrollmentFileIndex: readFileIndex } },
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

  function find(selector: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(selector);
  }

  function identifiers(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.case-identifiers dd'), (node: HTMLElement) =>
      node.textContent!.trim()
    );
  }

  function steps(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('.missing-steps .step-title'),
      (step: HTMLElement) => step.textContent!
    );
  }

  /** Last action, days since it and responsible party of the action required banner. */
  function bannerDetails(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.action-required dd'), (node: HTMLElement) =>
      node.textContent!.replace(/\s+/g, ' ').trim()
    );
  }

  function toggleFileIndex() {
    find('mifosx-enrollment-file-index button')!.click();
    fixture.detectChanges();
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
  });

  it('names the four stages as defined in v1.3, in English and Mexican Spanish', () => {
    render();
    const names = (catalog: typeof enUs) =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.stage-header h3')).map(
        (heading) =>
          catalog.enrollmentStatus.stages[
            heading.textContent!.split('.').at(-1) as keyof typeof catalog.enrollmentStatus.stages
          ]
      );
    expect(names(enUs)).toEqual([
      'Commercial registration or onboarding',
      'Biometric and KYC (level 1, 2 or 3)',
      'Document validation by compliance',
      'Activation (Commercial / Operations)'
    ]);
    expect(names(esMx as typeof enUs)).toEqual([
      'Alta comercial u onboarding',
      'Biométrico y KYC (nivel 1, 2 o 3)',
      'Validación de documentos por cumplimiento',
      'Activación (Comercial / Operaciones)'
    ]);
  });

  it('names the default party of a stage as a role until the CRM supplies one', () => {
    render();
    expect(stage('registration').querySelector('.assignment')?.textContent).toContain(
      'enrollmentStatus.responsible.commercialExecutive'
    );
    expect(stage('kyc').querySelector('.assignment')?.textContent).toContain('Synthetic reviewer');
    expect(stage('kyc').textContent).not.toContain('enrollmentStatus.responsible');
    expect(stage('compliance').textContent).toContain('enrollmentStatus.responsible.complianceAml');
    expect(stage('activation').textContent).toContain('enrollmentStatus.responsible.operations');
  });

  it('numbers the stages after the current one as pending and leaves an earlier one without evidence open', () => {
    render(response({ crmState: 'HUMAN_REVIEW', currentStage: 'COMPLIANCE', stages: [registration] }));
    expect(stage('kyc').querySelector('.stage-status')?.textContent).toBe('enrollmentStatus.notAvailable');
    expect(stage('activation').querySelector('.stage-status')?.textContent).toBe('enrollmentStatus.statuses.PENDING');
    expect(stage('activation').querySelector('.stage-marker')?.textContent?.trim()).toBe('4');
  });

  it.each([
    [
      '2026-12-07T09:30:00Z',
      'enrollmentStatus.duration.days'
    ],
    [
      '2026-12-09T09:30:00Z',
      'enrollmentStatus.duration.hours'
    ],
    [
      entryDate,
      'enrollmentStatus.duration.hours'
    ],
    [
      '2026-12-10T12:00:00Z',
      null
    ],
    [
      'not a date',
      null
    ],
    [
      null,
      null
    ]
  ])('shows how long a completed stage entered at %s took', (enteredAt, label) => {
    render(
      response({ stages: [
          kyc,
          { ...registration, enteredAt }
        ] })
    );
    if (label) expect(stage('registration').textContent).toContain(label);
    else expect(stage('registration').textContent).not.toContain('enrollmentStatus.fields.duration');
    expect(stage('kyc').textContent).not.toContain('enrollmentStatus.fields.duration');
  });

  it('states that only compliance can release an unfinished compliance stage', () => {
    render();
    expect(stage('compliance').textContent).toContain('enrollmentStatus.messages.complianceRelease');
    fixture.destroy();
    render(response({ stages: [{ name: 'COMPLIANCE', status: 'COMPLETED' }] }));
    expect(stage('compliance').textContent).not.toContain('enrollmentStatus.messages.complianceRelease');
  });

  it.each([
    [
      10,
      false
    ],
    [
      11,
      true
    ]
  ])('details an action required for %i days', (days, overdue) => {
    const lastActionAt = '2026-12-05T10:00:00Z';
    render(
      response({
        stages: [
          {
            ...kyc,
            lastActionAt,
            lastAction: 'Requested a new identification',
            aging: { days, trafficLight: 'RED', source: 'TWENTY_CRM_TIMELINE' }
          }
        ]
      })
    );
    const banner = find('[role="status"] .action-required')!;
    expect(banner.textContent).toContain('Identification proof was rejected');
    expect(banner.querySelector('time')?.getAttribute('datetime')).toBe(lastActionAt);
    expect(bannerDetails()).toEqual([
      expect.stringMatching(/^2026-12-05 \d\d:\d\d · Requested a new identification$/),
      String(days),
      expect.stringContaining('Synthetic reviewer')
    ]);
    expect(banner.textContent?.includes('enrollmentStatus.messages.overdueRule')).toBe(overdue);
  });

  it('shows the action banner only for that CRM state and says what the CRM did not supply', () => {
    render(response({ stages: [{ name: 'BIOMETRICS_KYC', status: 'IN_PROGRESS' }] }));
    expect(find('.action-required time')).toBeNull();
    expect(bannerDetails()).toEqual([
      'enrollmentStatus.notAvailable',
      'enrollmentStatus.notAvailable',
      'enrollmentStatus.responsible.systemCompliance'
    ]);
    fixture.destroy();
    render(response({ stages: [{ name: 'BIOMETRICS_KYC', status: 'IN_PROGRESS', lastAction: 'Called the client' }] }));
    expect(bannerDetails()[0]).toBe('enrollmentStatus.notAvailable · Called the client');
    fixture.destroy();
    render(response({ crmState: 'UNDER_VERIFICATION' }));
    expect(find('.action-required')).toBeNull();
  });

  it.each([
    [
      [{ name: 'ACTIVATION', status: 'COMPLETED', completedAt: '2026-12-14' }],
      '2026-12-14'
    ],
    [
      undefined,
      '2026-12-15'
    ]
  ] as const)('announces an active client with the activation date from %j', (enrollmentStages, date) => {
    render({
      pageItems: [
        {
          clientId: 42,
          enrollmentStages: enrollmentStages && [...enrollmentStages],
          enrollmentDashboard: { ...dashboard, ...activeClient }
        }
      ]
    });
    expect(find('.active-client')?.textContent).toContain('enrollmentStatus.fields.mifosClientId: 42');
    expect(find('.active-client')?.textContent).toContain(date);
    expect(identifiers()).toEqual(['42']);
    expect(find('.missing-steps')).toBeNull();
  });

  it('keeps the Mifos ID hidden until the client is won and active', () => {
    render();
    expect(identifiers()).toEqual(['enrollmentStatus.messages.mifosIdAssignedOnWon']);
    fixture.destroy();
    render(response({ ...activeClient, mifosClientActive: false }));
    expect(find('.active-client')).toBeNull();
    expect(identifiers()).toEqual(['enrollmentStatus.notAvailable']);
  });

  it('lists the current requirements first and then the remaining stages', () => {
    render();
    const remaining = [
      'enrollmentStatus.stages.compliance',
      'enrollmentStatus.stages.activation'
    ];
    expect(steps()).toEqual([
      ...kyc.pendingRequirements!,
      ...remaining
    ]);
    fixture.destroy();
    render(response({ stages: [{ ...kyc, pendingRequirements: null }] }));
    expect(steps()).toEqual([
      'enrollmentStatus.stages.kyc',
      ...remaining
    ]);
  });

  it.each([
    { crmState: 'VERIFIED', status: 'IN_PROGRESS' },
    { crmState: 'UNDER_VERIFICATION', status: 'COMPLETED' }
  ] as const)('does not list a current stage that is $crmState and $status as missing', ({ crmState, status }) => {
    render(response({ crmState, stages: [{ ...kyc, status, pendingRequirements: [] }] }));
    expect(steps()).toEqual([
      'enrollmentStatus.stages.compliance',
      'enrollmentStatus.stages.activation'
    ]);
    fixture.destroy();
    render(response({ crmState, stages: [{ ...kyc, status, pendingRequirements: ['Confirm address'] }] }));
    expect(steps()[0]).toBe('Confirm address');
  });

  it('lists what a won client still needs until it is active', () => {
    const won = (status: 'IN_PROGRESS' | 'COMPLETED', pendingRequirements: string[]) =>
      response({
        ...activeClient,
        status,
        mifosClientActive: status === 'COMPLETED',
        stages: [{ name: 'ACTIVATION', status, pendingRequirements }]
      });
    render(won('IN_PROGRESS', ['Sign the account contract']));
    expect(steps()).toEqual(['Sign the account contract']);
    fixture.destroy();
    render(won('IN_PROGRESS', []));
    expect(steps()).toEqual(['enrollmentStatus.stages.activation']);
    fixture.destroy();
    render(won('COMPLETED', ['Sign the account contract']));
    expect(find('.missing-steps')).toBeNull();
  });

  it('claims nothing about the remaining stages of a lost Opportunity', () => {
    render(response({ crmState: 'LOST', status: 'LOST', currentStage: null, stages: [registration] }));
    expect(find('.missing-steps')).toBeNull();
    expect(stage('activation').textContent).toContain('enrollmentStatus.notAvailable');
    expect(find('.progress-track')?.textContent).not.toContain('enrollmentStatus.statuses.PENDING');
    expect(identifiers()).toEqual(['enrollmentStatus.notAvailable']);
  });

  it('hides the sections an older backend does not support', () => {
    render();
    expect(find('mifosx-enrollment-file-index, mifosx-enrollment-timeline, mifosx-enrollment-regulatory')).toBeNull();
    expect(identifiers()).toHaveLength(1);
  });

  it.each([
    'AVAILABLE',
    'STALE'
  ] as const)('shows null v1.3 fields of a source that is %s as not available', (sourceStatus) => {
    // A source that is not current must not vouch for the values it still carries.
    const unset: Partial<EnrollmentDashboard> = {
      applicationId: null,
      maskedIdHash: null,
      timeline: null,
      fileIndexSummary: null,
      retention: null,
      c0441: null
    };
    const fields = sourceStatus === 'STALE' ? v13Fields : unset;
    render(response({ ...fields, sourceStatus }));
    expect(identifiers().slice(0, 2)).toEqual([
      'enrollmentStatus.notAvailable',
      'enrollmentStatus.notAvailable'
    ]);
    for (const section of [
      'file-index',
      'timeline',
      'regulatory'
    ]) expect(find(`mifosx-enrollment-${section}`)?.textContent).toContain('enrollmentStatus.notAvailable');
    expect(find('mifosx-enrollment-file-index button')).toBeNull();
  });

  it('shows the v1.3 fields', () => {
    render(response(v13Fields));
    expect(identifiers().slice(0, 2)).toEqual([
      'OPP-42',
      '9f2c…81ae'
    ]);
    expect(find('mifosx-enrollment-file-index')?.textContent).toContain('enrollmentStatus.fileIndex.missingItems');
    expect(find('mifosx-enrollment-timeline')?.textContent).toContain('enrollmentStatus.timeline.empty');
    expect(find('mifosx-enrollment-regulatory')?.textContent).toContain('enrollmentStatus.regulatory.c0441Blocking');
  });

  it('reads the file index once per opening and keeps it open through refreshes and errors', fakeAsync(() => {
    readCases.mockReturnValue(of(response(v13Fields)));
    render();
    tick(30_000);
    expect(readFileIndex).not.toHaveBeenCalled();

    toggleFileIndex();
    expect(readFileIndex.mock.calls).toEqual([['42']]);
    expect(find('#file-index-details')?.textContent).toContain('didit-1');

    readCases.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    tick(30_000);
    fixture.detectChanges();
    expect(find('mifosx-enrollment-file-index')).toBeNull();
    tick(30_000);
    fixture.detectChanges();
    expect(find('#file-index-details')?.textContent).toContain('didit-1');
    expect(readFileIndex).toHaveBeenCalledTimes(1);

    toggleFileIndex();
    expect(find('#file-index-details')?.textContent?.trim()).toBe('');
    toggleFileIndex();
    expect(readFileIndex).toHaveBeenCalledTimes(2);
    fixture.destroy();
  }));

  it('keeps the focused control in place when the dashboard refreshes', fakeAsync(() => {
    readCases.mockImplementation(() => of(response(v13Fields)));
    render();
    document.body.appendChild(fixture.nativeElement);
    const button = find('mifosx-enrollment-file-index button')!;
    button.focus();
    tick(30_000);
    fixture.detectChanges();
    expect(readCases).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(button);
    fixture.destroy();
  }));

  it('drops the file index of the previous client, even when it arrives late', () => {
    const late = new Subject<EnrollmentFileIndex>();
    readCases.mockImplementation(() => of(response(v13Fields, Number(clientParams.value.get('clientId')))));
    readFileIndex.mockReturnValueOnce(late);
    render();
    toggleFileIndex();
    expect(find('#file-index-details')?.textContent).toContain('enrollmentStatus.fileIndex.loading');

    clientParams.next(convertToParamMap({ clientId: '84' }));
    late.next(fileIndex);
    fixture.detectChanges();
    expect(find('#file-index-details')?.textContent?.trim()).toBe('');
    expect(readFileIndex).toHaveBeenCalledTimes(1);

    toggleFileIndex();
    expect(readFileIndex).toHaveBeenLastCalledWith('84');
    clientParams.next(convertToParamMap({ clientId: '42' }));
    fixture.detectChanges();
    expect(find('#file-index-details')?.textContent?.trim()).toBe('');
  });

  it.each([
    [
      403,
      'enrollmentStatus.errors.forbidden'
    ],
    [
      404,
      'enrollmentStatus.fileIndex.notFound'
    ],
    [
      500,
      'enrollmentStatus.fileIndex.error'
    ]
  ])('reports an HTTP %i of the file index inside its section only', (status, label) => {
    readFileIndex.mockReturnValue(throwError(() => ({ status, message: 'Synthetic private error' })));
    render(response(v13Fields));
    toggleFileIndex();
    expect(find('#file-index-details [role="alert"]')?.textContent).toContain(label);
    expect(fixture.nativeElement.textContent).not.toContain('Synthetic private error');
    expect(stage('kyc').textContent).toContain('Synthetic reviewer');
  });

  it('gives up on a file index that never arrives', fakeAsync(() => {
    readFileIndex.mockReturnValue(new Subject());
    render(response(v13Fields));
    toggleFileIndex();
    tick(25_000);
    fixture.detectChanges();
    expect(find('#file-index-details [role="alert"]')?.textContent).toContain('enrollmentStatus.fileIndex.error');
    fixture.destroy();
  }));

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
