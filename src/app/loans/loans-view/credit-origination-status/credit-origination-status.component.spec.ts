/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { SettingsService } from 'app/settings/settings.service';
import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditOriginationBoard,
  CreditOriginationScoreComponent,
  CreditOriginationStage,
  CreditOriginationStageStatus,
  CreditParametricScore,
  normalizeCreditOriginationBoard,
  normalizeTimestamp
} from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import { CreditOriginationStatusComponent } from './credit-origination-status.component';

const translationDirectory = resolve('src/assets/translations');
const catalog = (locale: string) => JSON.parse(readFileSync(resolve(translationDirectory, `${locale}.json`), 'utf8'));

describe('CreditOriginationStatusComponent', () => {
  let fixture: ComponentFixture<CreditOriginationStatusComponent>;
  let getCreditOriginationBoard: jest.Mock<(id: string) => Observable<unknown>>;
  let getCreditProspectOriginationBoard: jest.Mock<(id: string) => Observable<unknown>>;
  let getHistory: jest.Mock<(id: number | string) => Observable<unknown>>;
  let getFileIndex: jest.Mock<(id: number | string) => Observable<unknown>>;
  let params: BehaviorSubject<ParamMap>;
  let settings: { dateFormat: string; datetimeFormat: string; language: { code: string } };

  // Backend order (CreditOriginationScoreComponent enum), deliberately not the display order.
  const components: CreditOriginationScoreComponent[] = [
    {
      code: 'SAT',
      displayName: 'SAT - Tax Authority',
      required: true,
      status: 'COMPLETED',
      evidenceReference: 'sat-77',
      occurredOn: '2026-09-02T10:00:00Z'
    },
    {
      code: 'CREDIT_BUREAU',
      displayName: 'Credit Bureau (Buro)',
      required: true,
      status: 'FAILED',
      reason: 'Provider timeout'
    },
    { code: 'SYNTAGE', displayName: 'Syntage Score', required: true, status: 'UNAVAILABLE' },
    { code: 'RUG', displayName: 'RUG', required: false, status: 'IN_PROGRESS' },
    { code: 'RPC', displayName: 'RPC', required: false, status: 'UNAVAILABLE' }
  ];

  const board: CreditOriginationBoard = {
    creditApplicationId: 87,
    clientId: 90,
    loanId: 87,
    prospectId: 12,
    currentStage: 'PARAMETRIC_SCORE',
    officeId: 1,
    productId: 3,
    responsibleStaffId: 5,
    responsibleStaffName: 'Synthetic Officer',
    currentStageAging: {
      stage: 'PARAMETRIC_SCORE',
      enteredOn: '2026-09-03T09:00:00Z',
      enteredOnSource: 'PRIOR_STAGE_COMPLETION',
      businessDate: '2026-09-12',
      daysInStage: 9,
      status: 'STALLED',
      thresholdDays: 7,
      unit: 'CALENDAR_DAYS'
    },
    stages: CREDIT_ORIGINATION_STAGE_CODES.map((code, index) => ({
      code,
      displayName: code,
      status: index < 2 ? 'COMPLETED' : index === 2 ? 'CURRENT' : 'PENDING',
      completedOn: index < 2 ? `2026-09-0${index + 1}T10:30:00Z` : null,
      enteredOn: index <= 2 ? `2026-09-0${index + 1}T09:00:00Z` : null,
      lastUpdatedOn: index < 2 ? `2026-09-0${index + 1}T10:30:00Z` : null,
      pendingRequirements: code === 'PARAMETRIC_SCORE' ? [
              'CREDIT_BUREAU',
              'SYNTAGE'
            ] : null,
      scoreComponents: code === 'PARAMETRIC_SCORE' ? components : null,
      details:
        index === 0
          ? {
              source: 'WORKFLOW',
              sourceStatus: 'COMPLETED',
              actorId: 4,
              actorName: 'mifos',
              sourceReference: 'event-12',
              reason: 'Verified',
              transactionId: 44,
              amount: 125,
              currencyCode: 'USD',
              loanStatus: 'APPROVED'
            }
          : null
    }))
  };

  const completeScore: CreditParametricScore = {
    state: 'FINALIZED',
    customerProfile: 'NATURAL_PERSON',
    scoringProfile: 'NATURAL_PERSON',
    accumulatedPoints: 100,
    maxPoints: 100,
    finalScore: 100,
    outcome: 'PRE_APPROVED',
    projectedOutcome: null,
    pendingRequirements: [],
    pauseReason: null
  };

  /** A response from a plugin that predates WEB-1412. */
  const legacyBoard = {
    creditApplicationId: 87,
    clientId: 90,
    loanId: 87,
    currentStage: 'COMPLIANCE',
    stages: board.stages.map(({ code, displayName, status, completedOn, details }) => ({
      code,
      displayName,
      status,
      completedOn,
      details
    }))
  };

  async function setup(
    response: Observable<unknown> = of(board),
    loanId: string | null = '87',
    options: { applicationId?: string; permissions?: string[] } = {}
  ): Promise<void> {
    getCreditOriginationBoard = jest.fn(() => response);
    getCreditProspectOriginationBoard = jest.fn(() => response);
    // An older plugin has no history endpoint, so the timeline falls back to the board.
    getHistory = jest.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    getFileIndex = jest.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    const prospect = options.applicationId !== undefined;
    params = new BehaviorSubject(
      convertToParamMap(prospect ? { applicationId: options.applicationId } : loanId ? { loanId } : {})
    );
    // The prospect board is a top-level route; the loan board is a child of the loan route.
    const route = prospect
      ? { snapshot: { paramMap: params.value }, paramMap: params }
      : { snapshot: { paramMap: convertToParamMap({}) }, parent: { paramMap: params } };
    settings = { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm:ss', language: { code: 'en' } };
    await TestBed.configureTestingModule({
      imports: [
        CreditOriginationStatusComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        DatePipe,
        { provide: ActivatedRoute, useValue: route },
        {
          provide: LoansService,
          useValue: {
            getCreditOriginationBoard,
            getCreditProspectOriginationBoard,
            getCreditApplicationHistory: getHistory,
            getCreditProspectHistory: getHistory,
            getCreditOriginationFileIndex: getFileIndex,
            getCreditProspectFileIndex: getFileIndex
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: options.permissions ?? ['ALL_FUNCTIONS'] }) }
        },
        { provide: SettingsService, useValue: settings }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CreditOriginationStatusComponent);
    fixture.detectChanges();
  }

  const text = () => fixture.nativeElement.textContent as string;
  const query = (selector: string) => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(selector));

  const commands = () =>
    query('button:not(.stage-button)')
      .filter((button) => !button.closest('mat-button-toggle'))
      .map((button) => button.textContent?.trim());

  afterEach(() => TestBed.resetTestingModule());

  it('switches real catalogs and formats every timestamp without reloading or changing the board', async () => {
    const { responsibleStaffName: _name, responsibleStaffId: _id, ...response } = board;
    await setup(
      of({
        ...response,
        currentStageAging: { ...board.currentStageAging, daysInStage: 1364 },
        stages: board.stages.map((stage, index) =>
          index === 0
            ? {
                ...stage,
                lastUpdatedOn: '2026-09-01T11:30:00Z',
                details: {
                  ...stage.details,
                  source: 'm_prospect_registration.registration_status',
                  sourceStatus: 'FUTURE_STATUS',
                  loanStatus: 'CLOSED_OBLIGATIONS_MET'
                }
              }
            : stage
        )
      })
    );
    query('.stage-button')[0].click();
    const selectedBoard = fixture.componentInstance.board;
    settings.datetimeFormat = 'dd/MMMM/yyyy HH:mm:ss';
    const translate = TestBed.inject(TranslateService);
    const changeLanguage = (locale: string) => {
      settings.language.code = locale;
      translate.setTranslation(locale, catalog(locale));
      translate.use(locale);
      fixture.detectChanges();
    };
    changeLanguage('en-US');
    expect(text()).toContain('Stage completion');
    changeLanguage('es-MX');

    for (const label of [
      'Actualizar',
      'Flujo de originación',
      'Etapas completadas',
      '2 de 9 etapas completadas',
      'Tiempo en la etapa actual',
      '1,364 días naturales',
      'Estancado',
      'Ingresó el',
      'Evidencia de ingreso',
      'Finalización de la etapa anterior',
      'Fecha de negocio',
      'Personal responsable',
      'El personal responsable no está disponible en este servidor.',
      'Estado no reconocido',
      'Registro del prospecto',
      'event-12',
      'Verified',
      catalog('es-MX').labels.status['Closed (obligations met)']
    ]) expect(text()).toContain(label);
    expect(text()).not.toContain('FUTURE_STATUS');
    expect(text()).not.toContain('CLOSED_OBLIGATIONS_MET');
    for (const selector of [
      '.aging-card',
      '.stage-detail',
      '.score-card',
      '.timeline-card'
    ]) {
      expect(
        query(`${selector} dd, ${selector} .timeline .note`).some((element) =>
          /\/septiembre\/2026 \d{2}:\d{2}:\d{2}/.test(element.textContent ?? '')
        )
      ).toBe(true);
    }
    expect(
      // The responsible department comes first, then the entry, completion and last update.
      query('.stage-detail dd')
        .slice(1, 4)
        .every((date) => date.textContent?.includes('septiembre'))
    ).toBe(true);

    changeLanguage('en-US');
    expect(text()).toContain('Stage completion');
    expect(text()).toContain('September');
    changeLanguage('de-DE');
    expect(text()).toContain('1.364 Kalendertage');
    expect(query('.stage-button')[0].getAttribute('aria-pressed')).toBe('true');
    expect(query('.stage-button')[2].getAttribute('aria-current')).toBe('step');
    expect(fixture.componentInstance.board).toBe(selectedBoard);
    expect(fixture.componentInstance.completedCount).toBe(2);
    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(1);
  });

  it('requests the board for the parent loan route identifier', async () => {
    await setup();

    expect(getCreditOriginationBoard).toHaveBeenCalledWith('87');
  });

  it('does not request the backend or offer retry when the route identifier is absent', async () => {
    await setup(of(board), null);

    expect(getCreditOriginationBoard).not.toHaveBeenCalled();
    expect(text()).toContain('creditOrigination.empty');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('shows loading without placeholder stages until the backend responds', async () => {
    const response = new Subject<CreditOriginationBoard>();
    await setup(response);

    expect(fixture.nativeElement.querySelector('mat-spinner')).not.toBeNull();
    expect(query('.stage')).toHaveLength(0);

    response.next(board);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-spinner')).toBeNull();
  });

  it('renders all nine stages in backend order and marks only the authoritative current stage', async () => {
    await setup();

    const stages = query('.stage');
    expect(stages.map((stage) => stage.querySelector('.stage-name')?.textContent?.trim())).toEqual(
      CREDIT_ORIGINATION_STAGE_CODES.map((code) => `creditOrigination.stages.${code}`)
    );
    expect(query('[aria-current="step"]')).toHaveLength(1);
    expect(stages[2].querySelector('[aria-current="step"]')).not.toBeNull();
  });

  it('never infers completion of an earlier stage from later activity', async () => {
    await setup(
      of({
        ...board,
        currentStage: 'ONBOARDING',
        stages: board.stages.map((stage, index) => ({
          ...stage,
          status: index === 4 ? 'COMPLETED' : index === 0 ? 'CURRENT' : 'PENDING'
        }))
      })
    );

    const stages = query('.stage');
    expect(stages[0].classList).toContain('co-status-current');
    expect(stages[0].querySelector('mat-icon')).toBeNull();
    expect(stages[4].classList).toContain('co-status-completed');
    expect(fixture.componentInstance.completedCount).toBe(1);
  });

  it.each<CreditOriginationStageStatus>([
    'COMPLETED',
    'CURRENT',
    'PENDING',
    'REJECTED',
    'BLOCKED',
    'FAILED',
    'CANCELLED',
    'WITHDRAWN',
    'WRITTEN_OFF',
    'LOST'
  ])('renders the backend %s state without changing it', async (status) => {
    await setup(of({ ...board, currentStage: 'ONBOARDING', stages: [{ ...board.stages[0], status }] }));

    expect(query('.stage')[0].textContent).toContain(`creditOrigination.statuses.${status}`);
    expect(
      fixture.nativeElement.querySelector(`.stage.co-status-${status.toLowerCase().replace('_', '-')}`)
    ).not.toBeNull();
  });

  it('labels an unrecognized backend status instead of showing the raw enum', async () => {
    await setup(of({ ...board, stages: [{ ...board.stages[0], status: 'ON_HOLD' }] }));

    expect(query('.stage')[0].textContent).toContain('creditOrigination.statuses.UNKNOWN');
    expect(query('.stage')[0].textContent).not.toContain('ON_HOLD');
  });

  it('renders unknown aging and score-component values with neutral labels', async () => {
    await setup(
      of({
        ...board,
        currentStageAging: { ...board.currentStageAging, status: 'PAUSED' },
        stages: board.stages.map((stage) =>
          stage.code === 'PARAMETRIC_SCORE'
            ? { ...stage, scoreComponents: [{ ...components[0], code: 'NEW_PROVIDER', status: 'EXPIRED' }] }
            : stage
        )
      })
    );

    expect(fixture.nativeElement.querySelector('.aging-card').textContent).toContain(
      'creditOrigination.aging.statuses.UNKNOWN'
    );
    const item = query('.score-item')[0];
    expect(item.textContent).toContain('creditOrigination.scoring.unknownComponent');
    expect(item.textContent).toContain('creditOrigination.statuses.UNKNOWN');
    expect(text()).not.toMatch(/PAUSED|NEW_PROVIDER|EXPIRED/);
  });

  it('inspects a selected stage without moving the authoritative current stage', async () => {
    await setup();

    query('.stage-button')[0].click();
    fixture.detectChanges();

    const detail = fixture.nativeElement.querySelector('.stage-detail');
    expect(detail.textContent).toContain('creditOrigination.stages.ONBOARDING');
    expect(detail.textContent).toContain('creditOrigination.tracker.viewing');
    expect(detail.textContent).toContain('WORKFLOW');
    expect(detail.textContent).toContain('125 USD');
    expect(detail.textContent).toContain('Verified');
    expect(query('.stage')[2].querySelector('[aria-current="step"]')).not.toBeNull();
    expect(query('.stage-button')[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the five score components in reference order with backend required flags and statuses', async () => {
    await setup();

    const items = query('.score-item');
    expect(items.map((item) => item.querySelector('strong')?.textContent?.trim())).toEqual([
      'creditOrigination.scoring.components.CREDIT_BUREAU',
      'creditOrigination.scoring.components.SYNTAGE',
      'creditOrigination.scoring.components.SAT',
      'creditOrigination.scoring.components.RUG',
      'creditOrigination.scoring.components.RPC'
    ]);
    expect(items.map((item) => item.querySelector('.pill')?.textContent?.trim())).toEqual([
      'creditOrigination.scoring.required',
      'creditOrigination.scoring.required',
      'creditOrigination.scoring.required',
      'creditOrigination.scoring.optional',
      'creditOrigination.scoring.optional'
    ]);
    expect(items[0].querySelector('.score-status')?.classList).toContain('co-status-failed');
    expect(items[1].querySelector('.score-status')?.textContent).toContain(
      'creditOrigination.scoring.statuses.UNAVAILABLE'
    );
    expect(items[2].querySelector('.score-status')?.classList).toContain('co-status-completed');
    expect(items[3].querySelector('.score-status')?.classList).toContain('co-status-in-progress');
    expect(items[2].textContent).toContain('sat-77');
    expect(items[0].textContent).toContain('Provider timeout');
  });

  it.each([
    { finalScore: 100, outcome: 'PRE_APPROVED', label: 'creditOrigination.scoring.outcomes.PRE_APPROVED' },
    { finalScore: 74, outcome: 'HUMAN_REVIEW', label: 'creditOrigination.scoring.outcomes.HUMAN_REVIEW' },
    { finalScore: 0, outcome: 'REJECTED', label: 'creditOrigination.statuses.REJECTED' }
  ] as const)(
    'renders the supplied final score $finalScore and outcome $outcome',
    async ({ finalScore, outcome, label }) => {
      await setup(of({ ...board, parametricScore: { ...completeScore, finalScore, outcome } }));
      const [result] = query('.score-result');
      expect(result.textContent).toContain(`${finalScore}/100`);
      expect(result.textContent).toContain(label);
      expect(result.textContent).toContain('creditOrigination.scoring.finalScore');
    }
  );

  it('shows pending scoring requirements even without component details', async () => {
    const parametricScore: CreditParametricScore = {
      ...completeScore,
      state: 'FILTERS_PENDING',
      finalScore: null,
      outcome: null,
      pendingRequirements: [
        'BANK_STATEMENTS',
        'LEGAL_DOCUMENTATION'
      ]
    };
    const stages = board.stages.map(({ scoreComponents: _components, ...stage }) => stage);
    await setup(of({ ...board, currentStage: 'COMPLIANCE', parametricScore, stages }));

    const blockers = query('.score-item.missing');
    expect(blockers.map((row) => row.querySelector('strong')?.textContent?.trim())).toEqual([
      'creditOrigination.scoring.components.BANK_STATEMENTS',
      'creditOrigination.scoring.components.LEGAL_DOCUMENTATION'
    ]);
    expect(blockers.every((row) => row.querySelector('.co-status-pending.score-status'))).toBe(true);
  });

  it('falls back to component status for a blank evaluation and honors a supplied evaluation', async () => {
    const scoreComponents = [
      { ...components[0], evaluation: '  ' },
      { ...components[1], evaluation: 'PENDING' }
    ];
    const stages = board.stages.map((stage) =>
      stage.code === 'PARAMETRIC_SCORE' ? { ...stage, scoreComponents, pendingRequirements: [] } : stage
    );
    await setup(of({ ...board, stages }));

    expect(query('.score-item').map((row) => row.querySelector('.score-status')?.textContent?.trim())).toEqual([
      'creditOrigination.scoring.statuses.PENDING',
      'creditOrigination.scoring.statuses.COMPLETED'
    ]);
  });

  it('shows a finalized outcome when its numeric score is unavailable', async () => {
    const parametricScore: CreditParametricScore = { ...completeScore, finalScore: null };
    await setup(of({ ...board, parametricScore }));

    const [result] = query('.score-result');
    expect(result.textContent).toContain('creditOrigination.unavailable');
    expect(result.textContent).toContain('creditOrigination.scoring.outcomes.PRE_APPROVED');
    expect(result.textContent).not.toContain('creditOrigination.scoring.projectedOutcome');
    expect(result.querySelector('mat-progress-bar')).toBeNull();
  });

  it.each([
    80,
    null
  ])('shows a projected outcome when accumulated points are %s', async (accumulatedPoints) => {
    const parametricScore: CreditParametricScore = {
      ...completeScore,
      state: 'IN_PROGRESS',
      finalScore: null,
      outcome: null,
      accumulatedPoints,
      projectedOutcome: 'PRE_APPROVED',
      pendingRequirements: ['SAT']
    };
    const stages = board.stages.map((stage) =>
      stage.code === 'PARAMETRIC_SCORE' ? { ...stage, pendingRequirements: null } : stage
    );
    await setup(of({ ...board, parametricScore, stages }));

    const [result] = query('.score-result');
    expect(result.textContent).toContain(accumulatedPoints === null ? 'creditOrigination.unavailable' : '80/100');
    expect(result.textContent).toContain('creditOrigination.scoring.accumulatedPoints');
    expect(result.textContent).toContain('creditOrigination.scoring.projectedOutcome');
    expect(result.textContent).not.toContain('creditOrigination.scoring.finalScore');
    expect(query('.requirements li')[0].textContent).toContain('creditOrigination.scoring.components.SAT');
  });

  it('shows profile-specific backend requirements and an unavailable total', async () => {
    const scoreComponents: CreditOriginationScoreComponent[] = [
      { code: 'IDENTITY', displayName: 'Identity', required: true, status: 'COMPLETED', kind: 'FILTER' },
      {
        code: 'BANK_STATEMENTS',
        displayName: 'Bank statements',
        required: true,
        status: 'COMPLETED',
        evaluation: 'PENDING',
        kind: 'FILTER',
        measuredValue: 2,
        requiredValue: 6
      },
      {
        code: 'LEGAL_DOCUMENTATION',
        displayName: 'Legal documentation',
        required: true,
        status: 'PENDING',
        kind: 'FILTER'
      },
      {
        code: 'RPC',
        displayName: 'RPC',
        required: false,
        status: 'UNAVAILABLE',
        applicability: 'NOT_APPLICABLE',
        kind: 'OPTIONAL'
      }
    ];
    const parametricScore: CreditParametricScore = {
      ...completeScore,
      state: 'FILTERS_PENDING',
      customerProfile: 'LEGAL_ENTITY',
      scoringProfile: 'LEGAL_ENTITY',
      accumulatedPoints: null,
      finalScore: null,
      outcome: null,
      pendingRequirements: [
        'BANK_STATEMENTS',
        'LEGAL_DOCUMENTATION'
      ]
    };
    await setup(
      of({
        ...board,
        parametricScore,
        stages: board.stages.map((stage) => (stage.code === 'PARAMETRIC_SCORE' ? { ...stage, scoreComponents } : stage))
      })
    );

    expect(query('.score-result')[0].textContent).toContain('creditOrigination.scoring.filtersPending');
    expect(query('.score-result')[0].textContent).not.toContain('/100');
    expect(query('.score-item.missing')).toHaveLength(2);
    expect(query('.score-item')[1].querySelector('.score-status')?.classList).toContain('co-status-pending');
    expect(text()).toContain('creditOrigination.scoring.statementMonths');
    expect(text()).toContain('labels.heading.Legal Entity');
    expect(text()).not.toContain('creditOrigination.scoring.components.RPC');
  });

  it('shows recorded human decisions, actors and the associated stages', async () => {
    await setup(
      of({
        ...board,
        applicationId: 'SYN-42',
        customerName: 'Synthetic Applicant',
        crmSync: { status: 'AVAILABLE', observedAt: '2026-09-04T10:00:00Z' },
        humanDecisions: [
          {
            type: 'CREDIT_BUREAU_AUTHORIZATION',
            decision: 'Authorized',
            responsibleUser: 'Synthetic reviewer',
            decidedAt: '2026-09-03T10:30:00Z',
            source: 'CRM'
          },
          {
            type: 'HUMAN_REVIEW',
            decision: 'Reviewed',
            responsibleUser: 'Synthetic underwriter',
            decidedAt: '2026-09-04T09:00:00Z'
          },
          {
            type: 'AML_DECISION',
            decision: 'Cleared',
            responsibleUser: 'Synthetic compliance',
            decidedAt: '2026-09-03T10:40:00Z'
          },
          {
            type: 'ONBOARDING_APPROVAL',
            decision: 'Approved',
            responsibleUser: 'Synthetic officer',
            decidedAt: '2026-09-02T10:45:00Z'
          }
        ]
      })
    );

    const entries = query('.timeline li').filter((entry) => entry.querySelector('.pill'));
    expect(entries).toHaveLength(4);
    expect(entries[0].textContent).toContain('Synthetic underwriter');
    expect(entries[0].textContent).toContain('creditOrigination.stages.CREDIT_ANALYSIS');
    expect(Array.from(entries[1].querySelectorAll('.entry-parts > span'), (part) => part.textContent?.trim())).toEqual([
      'creditOrigination.stages.CREDIT_ANALYSIS',
      'Cleared'
    ]);
    expect(entries[2].textContent).toContain('creditOrigination.stages.PARAMETRIC_SCORE');
    expect(entries[3].textContent).toContain('creditOrigination.stages.ONBOARDING');
    expect(text()).toContain('SYN-42');
    expect(text()).toContain('creditOrigination.sync.available');
  });

  it.each([
    { decision: null },
    {}
  ])('keeps the actor and date in the timeline when decision text is absent (%j)', async (decisionText) => {
    await setup(
      of({
        ...board,
        humanDecisions: [
          {
            type: 'HUMAN_REVIEW',
            responsibleUser: 'Synthetic reviewer',
            decidedAt: '2026-09-03T10:30:00',
            ...decisionText
          }
        ]
      })
    );

    const [entry] = query('.timeline li').filter((item) => item.querySelector('.pill'));
    const [
      stage,
      metadata
    ] = Array.from(entry.querySelectorAll('.note'));
    expect(stage.textContent?.trim()).toBe('creditOrigination.stages.CREDIT_ANALYSIS');
    expect(metadata.textContent).toContain('03 September 2026 10:30:00');
    expect(metadata.textContent).toContain('Synthetic reviewer');
  });

  it('flags only the mandatory components the backend reports as missing', async () => {
    await setup();

    const missing = query('.score-item.missing').map((item) => item.querySelector('strong')?.textContent?.trim());
    expect(missing).toEqual([
      'creditOrigination.scoring.components.CREDIT_BUREAU',
      'creditOrigination.scoring.components.SYNTAGE'
    ]);
    const requirements = query('.requirements li').map((item) => item.textContent);
    expect(requirements).toHaveLength(2);
    expect(requirements[0]).toContain('creditOrigination.scoring.components.CREDIT_BUREAU');
    expect(text()).toContain('creditOrigination.requirements.blocking');
  });

  it('distinguishes stages without a requirement model from stages without pending requirements', async () => {
    await setup(
      of({
        ...board,
        parametricScore: { ...completeScore, pendingRequirements: ['BANK_STATEMENTS'] },
        stages: board.stages.map((stage) =>
          stage.code === 'PARAMETRIC_SCORE' ? { ...stage, status: 'COMPLETED', pendingRequirements: [] } : stage
        )
      })
    );
    expect(fixture.nativeElement.querySelector('.requirements-none').textContent).toContain(
      'creditOrigination.requirements.none'
    );
    expect(query('.requirements li')).toHaveLength(0);
    expect(query('.score-item.missing').some((row) => row.textContent?.includes('BANK_STATEMENTS'))).toBe(true);

    query('.stage-button')[1].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.requirements-none').textContent).toContain(
      'creditOrigination.requirements.noModel'
    );
  });

  it('renders backend-calculated aging and never recalculates it from the browser clock', async () => {
    await setup();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { creditOrigination: { aging: { days: '{{days}} calendar days' } } }, true);
    translate.use('en');
    fixture.detectChanges();

    const aging = fixture.nativeElement.querySelector('.aging-card');
    expect(aging.textContent).toContain('9 calendar days');
    expect(aging.querySelector('.aging-stalled')).not.toBeNull();
    expect(aging.textContent).toContain('creditOrigination.aging.sources.PRIOR_STAGE_COMPLETION');
  });

  it('keeps unknown aging unknown instead of zero days', async () => {
    await setup(
      of({
        ...board,
        currentStageAging: {
          ...board.currentStageAging,
          enteredOn: null,
          enteredOnSource: null,
          daysInStage: null,
          status: 'UNKNOWN'
        }
      })
    );

    const aging = fixture.nativeElement.querySelector('.aging-card');
    expect(aging.textContent).toContain('creditOrigination.aging.unknownDays');
    expect(aging.textContent).toContain('creditOrigination.aging.unknownNote');
    expect(aging.textContent).not.toContain('creditOrigination.aging.days');
    expect(fixture.componentInstance.board?.currentStageAging?.daysInStage).toBeNull();
  });

  it('keeps days and status on the stage metric for an unrecognized traffic light', async () => {
    await setup(
      of({
        ...board,
        currentStageAging: { ...board.currentStageAging, trafficLight: 'NEW_LIGHT', daysSinceLastAction: 2 }
      })
    );

    const [aging] = query('.aging-card');
    expect(aging.querySelector('h3')?.textContent).toContain('creditOrigination.aging.title');
    expect(aging.querySelector('.pill')?.textContent).toContain('creditOrigination.aging.statuses.STALLED');
    expect(aging.textContent).toContain('creditOrigination.aging.threshold');
  });

  it('keeps the timeline scope note when the API returns an empty decisions array', async () => {
    await setup(of({ ...board, humanDecisions: [] }));

    const [timeline] = query('.timeline-card');
    expect(timeline.querySelector('h3')?.textContent).toContain('creditOrigination.timeline.title');
    expect(timeline.textContent).toContain('creditOrigination.timeline.note');
  });

  it('keeps the existing board working against a plugin without the WEB-1412 fields', async () => {
    await setup(of(legacyBoard));

    expect(query('.stage')).toHaveLength(9);
    expect(text()).toContain('creditOrigination.scoring.unavailable');
    expect(query('.component-row')).toHaveLength(0);
    expect(text()).toContain('creditOrigination.aging.unavailable');
    expect(text()).toContain('creditOrigination.staff.unavailable');
    expect(text()).not.toContain('creditOrigination.staff.none');
  });

  it('refreshes when visible and finishes in-flight work before another refresh', async () => {
    await setup();
    const document = TestBed.inject(DOCUMENT);
    const updates = new Subject<CreditOriginationBoard>();
    getCreditOriginationBoard.mockReturnValue(updates);
    fixture.componentInstance.selectStage('COMPLIANCE');

    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));

    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.board?.creditApplicationId).toBe(87);
    expect(fixture.componentInstance.isRefreshing).toBe(true);

    updates.next(board);
    updates.complete();
    expect(fixture.componentInstance.selectedCode).toBe('COMPLIANCE');
    expect(fixture.componentInstance.isRefreshing).toBe(false);

    fixture.destroy();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(2);
  });

  it('retains the board and stage on a refresh network error and clears the warning on retry', async () => {
    await setup();
    const component = fixture.componentInstance;
    const previousBoard = component.board;
    component.selectStage('COMPLIANCE');
    getCreditOriginationBoard.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));

    component.loadBoard();
    fixture.detectChanges();

    expect(component.board).toBe(previousBoard);
    expect(component.selectedCode).toBe('COMPLIANCE');
    expect(query('.stage')).toHaveLength(9);
    expect(query('.refresh-warning')[0].textContent).toContain('creditOrigination.errors.network');

    query('.refresh-warning button')[0].click();
    fixture.detectChanges();

    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(3);
    expect(component.selectedCode).toBe('COMPLIANCE');
    expect(query('.refresh-warning')).toHaveLength(0);
  });

  it.each([
    401,
    403
  ])('clears the cached board when a refresh returns HTTP %s', async (status) => {
    await setup();
    getCreditOriginationBoard.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));

    fixture.componentInstance.loadBoard();
    fixture.detectChanges();

    expect(fixture.componentInstance.board).toBeNull();
    expect(query('.stage')).toHaveLength(0);
    expect(query('mat-card-content[role="alert"] button')).toHaveLength(0);
  });

  it('does not retain the previous board on a network error after changing loans', async () => {
    await setup();
    getCreditOriginationBoard.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    params.next(convertToParamMap({ loanId: '88' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.board).toBeNull();
    expect(query('.refresh-warning')).toHaveLength(0);
    expect(text()).toContain('creditOrigination.errors.network');
  });

  it('stops automatic refresh after a missing board and keeps manual Retry', async () => {
    await setup(throwError(() => new HttpErrorResponse({ status: 404 })));
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));

    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(1);
    getCreditOriginationBoard.mockReturnValueOnce(of(board));
    query('[role="alert"] button')[0].click();
    fixture.detectChanges();

    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(2);
    expect(query('.stage')).toHaveLength(9);
  });

  it('shows an unassigned officer when the modern API omits both null fields', async () => {
    const { responsibleStaffId: _staffId, responsibleStaffName: _staffName, ...response } = board;
    await setup(
      of({
        ...response,
        currentStageAging: { ...board.currentStageAging, inactiveThresholdDays: 10 }
      })
    );

    expect(query('.staff-fact')[0].textContent).toContain('creditOrigination.staff.none');
  });

  it('states that no loan officer is assigned when the backend reports none', async () => {
    await setup(of({ ...board, responsibleStaffId: null, responsibleStaffName: null }));

    expect(fixture.nativeElement.querySelector('.staff-fact').textContent).toContain('creditOrigination.staff.none');
  });

  it('lists only recorded stage timestamps, newest first', async () => {
    await setup();

    const entries = query('.timeline li');
    // Two completed stages (entered + completed) and the current stage's entry.
    expect(entries).toHaveLength(5);
    expect(entries[0].textContent).toContain('creditOrigination.timeline.entered');
    expect(entries[entries.length - 1].textContent).toContain('creditOrigination.timeline.entered');
  });

  it.each([
    { distinctUpdate: false, attributedEvent: 'creditOrigination.timeline.completed' },
    { distinctUpdate: true, attributedEvent: 'creditOrigination.timeline.updated' }
  ])(
    'attributes the actor only to $attributedEvent when timestamps coincide',
    async ({ distinctUpdate, attributedEvent }) => {
      const stage = board.stages[0];
      const enteredOn = '2026-09-01T10:30:00Z';
      await setup(
        of({
          ...board,
          currentStage: stage.code,
          stages: [
            {
              ...stage,
              enteredOn,
              lastUpdatedOn: enteredOn,
              completedOn: distinctUpdate ? '2026-09-01T10:00:00Z' : '2026-09-01T10:30:00+00:00'
            }
          ]
        })
      );

      const attributedRows = query('.timeline li').filter((row) => row.textContent?.includes('mifos'));
      expect(attributedRows).toHaveLength(1);
      expect(attributedRows[0].textContent).toContain(attributedEvent);
    }
  );

  it('links quick actions only to existing workflows and offers no workflow commands', async () => {
    await setup();

    // Relative sibling-tab links are resolved against the real loan route in the browser suite.
    const links = query('.quick-actions a');
    expect(links).toHaveLength(4);
    expect(links[0].getAttribute('href')).toBe('/clients/90/general');
    // Besides stage selection and the timeline filter, the only button is a read-only refresh.
    expect(commands()).toEqual(['refreshcreditOrigination.refresh']);
  });

  describe('next required action and stage sequence', () => {
    /** The WEB-1696 recording: a Fineract loan approval recorded before compliance evidence exists. */
    const approvedAhead: CreditOriginationBoard = {
      ...board,
      currentStage: 'COMPLIANCE',
      parametricScore: null,
      stages: board.stages.map((stage, index): CreditOriginationStage => ({
        ...stage,
        status: index === 0 || stage.code === 'APPROVAL' ? 'COMPLETED' : index === 1 ? 'CURRENT' : 'PENDING',
        pendingRequirements: null,
        scoreComponents: null,
        details: index === 0 ? stage.details : null
      }))
    };
    const card = () => fixture.nativeElement.querySelector('.next-action-card') as HTMLElement;
    const ahead = [
      'COMPLIANCE',
      'PARAMETRIC_SCORE',
      'FILE_INTEGRATION',
      'CREDIT_ANALYSIS'
    ];

    it('keeps an approval recorded ahead of compliance and names the stages it skipped', async () => {
      await setup(of(approvedAhead));

      const stages = query('.stage');
      const approval = stages[CREDIT_ORIGINATION_STAGE_CODES.indexOf('APPROVAL')];
      expect(approval.classList).toContain('co-status-completed');
      expect(approval.classList).toContain('out-of-sequence');
      expect(approval.textContent).toContain('creditOrigination.guidance.recordedAhead');
      expect(stages[1].classList).toContain('co-status-current');
      expect(stages[1].classList).not.toContain('missing-prerequisite');
      expect(stages.slice(2, 5).every((stage) => stage.classList.contains('missing-prerequisite'))).toBe(true);
      expect(stages.slice(6).some((stage) => stage.classList.contains('missing-prerequisite'))).toBe(false);
      expect(fixture.componentInstance.completedCount).toBe(2);
      expect(fixture.componentInstance.sequence.outOfSequence).toEqual([{ stage: 'APPROVAL', unverified: ahead }]);

      const warning = card().querySelector('.sequence-warning') as HTMLElement;
      expect(warning.textContent).toContain('creditOrigination.guidance.outOfSequence');
      expect(Array.from(warning.querySelectorAll('li'), (item) => item.textContent?.trim())).toEqual(
        ahead.map((code) => `creditOrigination.stages.${code}`)
      );
      expect(warning.textContent).toContain('creditOrigination.guidance.outOfSequenceKept');
      expect(fixture.nativeElement.querySelector('.sequence-note').textContent).toContain(
        'creditOrigination.guidance.outOfSequenceCount'
      );
    });

    it('explains what blocks the current stage without claiming its requirements are satisfied', async () => {
      await setup(of(approvedAhead));

      const next = card();
      expect(next.textContent).toContain('creditOrigination.guidance.why');
      expect(next.textContent).toContain('creditOrigination.stages.COMPLIANCE');
      expect(next.textContent).toContain('creditOrigination.guidance.noEvidence');
      expect(next.textContent).toContain('creditOrigination.guidance.departments.COMPLIANCE');
      expect(next.textContent).toContain('Synthetic Officer');
      expect(next.textContent).toContain('creditOrigination.guidance.recordedBy.COMPLIANCE');
      expect(next.textContent).toContain('creditOrigination.stages.PARAMETRIC_SCORE');
      expect(next.textContent).toContain('creditOrigination.guidance.noRequirementModel');
      expect(next.textContent).not.toContain('creditOrigination.requirements.none');
      expect(next.textContent).not.toContain('creditOrigination.guidance.allCompleted');
      // Specification guidance is labelled as such, never as server-verified requirements.
      expect(next.querySelector('.spec-guidance')?.textContent).toContain('creditOrigination.guidance.specification');
      expect(next.querySelector('.spec-guidance')?.textContent).toContain(
        'creditOrigination.guidance.steps.COMPLIANCE'
      );
      expect(next.querySelectorAll('.next-action-requirements li')).toHaveLength(0);

      const link = next.querySelector('.next-action-workflow a') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/clients/90/general');
      expect(next.textContent).toContain('creditOrigination.guidance.workflowNote');
      expect(commands()).toEqual(['refreshcreditOrigination.refresh']);
    });

    it('lists server-reported pending requirements for the current stage as blocking', async () => {
      await setup(
        of({
          ...board,
          stages: board.stages.map((stage, index) =>
            index === 2 ? { ...stage, details: { ...board.stages[0].details, sourceStatus: 'IN_PROGRESS' } } : stage
          )
        })
      );

      const next = card();
      expect(
        Array.from(next.querySelectorAll('.next-action-requirements li span:first-of-type'), (item) => item.textContent)
      ).toEqual([
        'creditOrigination.scoring.components.CREDIT_BUREAU',
        'creditOrigination.scoring.components.SYNTAGE'
      ]);
      expect(next.textContent).toContain('creditOrigination.requirements.blocking');
      expect(next.querySelector('.spec-guidance')).toBeNull();
      expect(next.textContent).toContain('creditOrigination.guidance.noWorkflow');
      expect(next.textContent).toContain('creditOrigination.guidance.recordedStatus');
      expect(next.textContent).not.toContain('creditOrigination.guidance.noEvidence');
    });

    it('lists the earlier stages a later pending stage is waiting for', async () => {
      await setup(of(approvedAhead));

      query('.stage-button')[CREDIT_ORIGINATION_STAGE_CODES.indexOf('LEGAL_INSTRUMENTATION')].click();
      fixture.detectChanges();

      const waiting = fixture.nativeElement.querySelector('.stage-detail-card .prerequisites, .prerequisites');
      expect(waiting.textContent).toContain('creditOrigination.guidance.waitingFor');
      expect(Array.from(waiting.querySelectorAll('li'), (item: Element) => item.textContent?.trim())).toEqual(
        ahead.map((code) => `creditOrigination.stages.${code}`)
      );
      expect(text()).toContain('creditOrigination.guidance.steps.LEGAL_INSTRUMENTATION');
      // Selecting a stage never moves the authoritative current stage.
      expect(fixture.componentInstance.board?.currentStage).toBe('COMPLIANCE');
    });

    it.each([
      [
        'ONBOARDING',
        '/clients/90/general',
        'creditOrigination.guidance.departments.ONBOARDING'
      ],
      [
        'FILE_INTEGRATION',
        null,
        'creditOrigination.guidance.departments.FILE_INTEGRATION'
      ],
      [
        'CREDIT_ANALYSIS',
        null,
        'creditOrigination.guidance.departments.CREDIT_ANALYSIS'
      ],
      [
        'APPROVAL',
        null,
        'creditOrigination.guidance.departments.APPROVAL'
      ],
      [
        'LEGAL_INSTRUMENTATION',
        null,
        'creditOrigination.guidance.departments.LEGAL_INSTRUMENTATION'
      ],
      [
        'DISBURSEMENT',
        null,
        'creditOrigination.guidance.departments.DISBURSEMENT'
      ],
      [
        'RECOVERY',
        null,
        'creditOrigination.guidance.departments.RECOVERY'
      ]
    ])('guides the %s stage to its department and existing screen', async (code, href, department) => {
      const index = CREDIT_ORIGINATION_STAGE_CODES.indexOf(code as never);
      await setup(
        of({
          ...board,
          currentStage: code,
          stages: board.stages.map((stage, position): CreditOriginationStage => ({
            ...stage,
            status: position < index ? 'COMPLETED' : position === index ? 'CURRENT' : 'PENDING',
            pendingRequirements: null
          }))
        })
      );

      const next = card();
      expect(next.textContent).toContain(department);
      expect(next.textContent).toContain(`creditOrigination.guidance.steps.${code}`);
      const workflow = fixture.componentInstance.workflowLink(code);
      if (href) expect(next.querySelector('.next-action-workflow a')?.getAttribute('href')).toBe(href);
      expect(workflow === null).toBe(
        [
          'CREDIT_ANALYSIS',
          'LEGAL_INSTRUMENTATION'
        ].includes(code)
      );
      if (!workflow) expect(next.textContent).toContain('creditOrigination.guidance.noWorkflow');
      expect(next.textContent).toContain(
        code === 'RECOVERY' ? 'creditOrigination.guidance.lastStage' : 'creditOrigination.stages.'
      );
      // The last stage has no following stage to block.
      expect(next.textContent?.includes('creditOrigination.guidance.whyLast')).toBe(code === 'RECOVERY');
    });

    it('hides a workflow link the user may not open and says so', async () => {
      const rbac = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
      try {
        await setup(of(approvedAhead), '87', { permissions: ['READ_LOAN'] });

        expect(card().querySelector('.next-action-workflow a')).toBeNull();
        expect(card().textContent).toContain('creditOrigination.guidance.workflowUnavailable');
        expect(fixture.componentInstance.workflowLink('FILE_INTEGRATION')).toBeNull();
        expect(fixture.componentInstance.workflowLink('APPROVAL')?.route).toEqual(['../general']);
      } finally {
        environment.productionModeEnableRBAC = rbac;
      }
    });

    it('grants read workflows through ALL_FUNCTIONS_READ', async () => {
      const rbac = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
      try {
        await setup(of(approvedAhead), '87', { permissions: ['ALL_FUNCTIONS_READ'] });

        expect(fixture.componentInstance.workflowLink('COMPLIANCE')?.route).toEqual([
          '/clients',
          90,
          'general'
        ]);
        expect(fixture.componentInstance.workflowLink('FILE_INTEGRATION')?.route).toEqual(['../loan-documents']);
      } finally {
        environment.productionModeEnableRBAC = rbac;
      }
    });

    it.each<CreditOriginationStageStatus>([
      'REJECTED',
      'LOST'
    ])('states a %s outcome instead of a next action', async (status) => {
      await setup(
        of({
          ...approvedAhead,
          currentStage: 'COMPLIANCE',
          stages: approvedAhead.stages.map((stage, index) => (index === 1 ? { ...stage, status } : stage))
        })
      );

      expect(card().textContent).toContain('creditOrigination.guidance.terminal');
      expect(card().querySelector('.next-action-facts')).toBeNull();
      expect(card().querySelector('.sequence-warning')).toBeNull();
      expect(fixture.nativeElement.querySelector(`.stage.co-status-${status.toLowerCase()}`)).not.toBeNull();
    });

    it.each([
      null,
      'FUTURE_STAGE'
    ])('does not claim completion when the current stage is %p and stages remain open', async (currentStage) => {
      await setup(of({ ...board, currentStage, currentStageAging: null }));

      expect(fixture.componentInstance.completedCount).toBe(2);
      expect(card().textContent).toContain('creditOrigination.guidance.currentUnknown');
      expect(card().textContent).not.toContain('creditOrigination.guidance.allCompleted');
      expect(card().querySelector('.next-action-facts')).toBeNull();
    });

    it('reports that every stage is completed only when the backend says so', async () => {
      await setup(
        of({
          ...board,
          currentStage: null,
          currentStageAging: null,
          stages: board.stages.map((stage) => ({ ...stage, status: 'COMPLETED' }))
        })
      );

      expect(card().textContent).toContain('creditOrigination.guidance.allCompleted');
      expect(card().textContent).not.toContain('creditOrigination.guidance.currentUnknown');
      expect(fixture.componentInstance.sequence.outOfSequence).toEqual([]);
    });
  });

  describe('CRM prospect without a Mifos X loan', () => {
    const card = () => fixture.nativeElement.querySelector('.next-action-card') as HTMLElement;
    const prospectBoard: CreditOriginationBoard = {
      ...board,
      creditApplicationId: null,
      loanId: null,
      applicationId: 'CRM-0003',
      clientId: null,
      currentStage: 'FILE_INTEGRATION',
      stages: board.stages.map((stage, index): CreditOriginationStage => ({
        ...stage,
        status: index < 3 ? 'COMPLETED' : index === 3 ? 'CURRENT' : 'PENDING',
        pendingRequirements: null,
        details: null
      }))
    };

    it('requests the prospect board by CRM Application ID and never as a loan', async () => {
      await setup(of(prospectBoard), null, { applicationId: 'CRM-0003' });

      expect(getCreditProspectOriginationBoard).toHaveBeenCalledWith('CRM-0003');
      expect(getCreditOriginationBoard).not.toHaveBeenCalled();
      expect(query('.stage')).toHaveLength(9);
      expect(fixture.componentInstance.mode).toBe('prospect');
      // No loan or client exists, so loan-relative workflows are never offered.
      expect(query('.quick-actions a')).toHaveLength(0);
      expect(text()).toContain('creditOrigination.actions.prospectOnly');
      expect(card().querySelector('.next-action-workflow a')).toBeNull();
      expect(card().textContent).toContain('creditOrigination.guidance.workflowUnavailable');
    });

    it('links a prospect that already has a loan to that loan board', async () => {
      await setup(of({ ...board, applicationId: 'SOL-0102' }), null, { applicationId: 'SOL-0102' });

      expect(query('.quick-actions a').map((link) => link.getAttribute('href'))).toEqual([
        '/clients/90/general',
        '/clients/90/loans-accounts/87/origination-status'
      ]);
      expect(text()).not.toContain('creditOrigination.actions.prospectOnly');
    });

    it('rejects a prospect response for another application', async () => {
      await setup(of(prospectBoard), null, { applicationId: 'CRM-0004' });

      expect(text()).toContain('creditOrigination.errors.invalid');
      expect(query('.stage')).toHaveLength(0);
    });

    it.each([
      '   ',
      'C'.repeat(257)
    ])('does not request the invalid CRM Application ID %#', async (applicationId) => {
      await setup(of(prospectBoard), null, { applicationId });

      expect(getCreditProspectOriginationBoard).not.toHaveBeenCalled();
      expect(query('.stage')).toHaveLength(0);
    });

    it('explains an unavailable or stale CRM projection', async () => {
      await setup(
        throwError(() => new HttpErrorResponse({ status: 503 })),
        null,
        { applicationId: 'CRM-0003' }
      );

      expect(text()).toContain('creditOrigination.errors.crmUnavailable');
      expect(query('.stage')).toHaveLength(0);
    });
  });

  describe('v1.4 origination data', () => {
    const renewal = {
      ...board,
      applicationId: 'SOL-0044',
      application: {
        type: 'RENEWAL',
        submittedOn: '2026-12-10T09:20:00Z',
        maskedIdHash: '5e20…c1a7',
        officeName: 'Synthetic Branch',
        productName: 'Synthetic Loan',
        previousLoan: { loanId: 71, accountNo: '000000071' }
      },
      currentStageAging: { ...board.currentStageAging, trafficLight: 'YELLOW', daysSinceLastAction: 4 },
      parametricScore: {
        state: 'FILTERS_PENDING',
        maxPoints: 100,
        satisfiedFilters: 3,
        requiredFilters: 4,
        evaluatedBlocks: 0,
        totalBlocks: 4,
        provisionalPoints: 55,
        pendingRequirements: ['UPDATED_BUREAU'],
        projection: {
          minimumPoints: 55,
          maximumPoints: 95,
          provisional: true,
          possibleOutcomes: [
            'PRE_APPROVED',
            'HUMAN_REVIEW',
            'REJECTED'
          ],
          pendingComponents: ['CREDIT_BUREAU'],
          scenarios: [] as unknown[]
        }
      },
      stages: board.stages.map((stage) =>
        stage.code === 'PARAMETRIC_SCORE' ? { ...stage, pendingRequirements: ['UPDATED_BUREAU'] } : stage
      ),
      regulatory: {
        updatedBureau: {
          status: 'MISSING_CONSULTATION',
          reason: 'CONSULTED_BEFORE_APPLICATION',
          applicationSubmittedOn: '2026-12-10T09:20:00Z',
          consultedOn: '2026-06-14T10:00:00Z',
          responsibleOfficer: 'Synthetic Originator',
          blocks: 'PROPOSAL'
        }
      }
    };

    it('identifies the application, its type and the loan it renews', async () => {
      await setup(of(renewal));

      const facts = query('.application-facts')[0].textContent;
      for (const value of [
        'SOL-0044',
        '5e20…c1a7',
        'Synthetic Loan',
        'Synthetic Branch',
        'creditOrigination.application.types.RENEWAL'
      ]) {
        expect(facts).toContain(value);
      }
      expect(query('.application-facts a')[0].getAttribute('href')).toBe('/clients/90/loans-accounts/71/general');
    });

    it('blocks a renewal with an obsolete Bureau consultation and names who must act', async () => {
      await setup(of(renewal));

      const alert = query('[data-alert="bureau"]')[0];
      expect(alert.textContent).toContain('creditOrigination.bureau.missingConsultation');
      expect(alert.textContent).toContain('creditOrigination.regulatory.blocksProposal');
      expect(alert.textContent).toContain('creditOrigination.bureau.reasons.CONSULTED_BEFORE_APPLICATION');
      expect(alert.textContent).toContain('14 June 2026');
      expect(alert.textContent).toContain('10 December 2026');
      expect(alert.textContent).toContain('creditOrigination.bureau.officerAction');

      const [row] = query('.bureau-row');
      expect(row.classList).toContain('missing');
      expect(row.querySelector('.score-status')?.classList).toContain('co-status-rejected');
      const [requirement] = query('.next-action-requirements li');
      expect(requirement.textContent).toContain('creditOrigination.bureau.title');
      expect(requirement.textContent).toContain('Synthetic Originator');
      expect(requirement.textContent).toContain('creditOrigination.bureau.reasons.CONSULTED_BEFORE_APPLICATION');
    });

    it('shows hypothetical points as provisional and never as accumulated or final', async () => {
      await setup(of(renewal));

      const [result] = query('.score-result');
      expect(result.textContent).toContain('creditOrigination.scoring.filtersPending');
      expect(result.textContent).toContain('creditOrigination.scoring.provisional');
      expect(result.textContent).toContain('55/100');
      expect(result.textContent).not.toContain('creditOrigination.scoring.accumulatedPoints');
      expect(result.textContent).not.toContain('creditOrigination.scoring.finalScore');
      expect(query('.score-counters')[0].textContent).toContain('3/4');
      expect(query('mifosx-credit-origination-projection')[0].textContent).toContain('55–95');
      expect(fixture.componentInstance.securedOutcome).toBeNull();
    });

    it('states a secured outcome next to the inactivity without a final score', async () => {
      await setup(
        of({
          ...renewal,
          regulatory: { updatedBureau: { status: 'NOT_APPLICABLE' } },
          currentStageAging: { ...board.currentStageAging, trafficLight: 'ORANGE', daysSinceLastAction: 6 },
          parametricScore: {
            state: 'IN_PROGRESS',
            maxPoints: 100,
            accumulatedPoints: 80,
            projectedOutcome: 'PRE_APPROVED',
            pendingRequirements: [
              'SYNTAGE',
              'SAT'
            ],
            projection: {
              minimumPoints: 80,
              maximumPoints: 100,
              provisional: false,
              possibleOutcomes: ['PRE_APPROVED'],
              guaranteedOutcome: 'PRE_APPROVED'
            }
          }
        })
      );

      expect(query('[data-alert]').map((alert) => alert.dataset['alert'])).toEqual(['inactivity']);
      expect(query('[data-alert]')[0].textContent).toContain('creditOrigination.aging.inactivity: 6');
      expect(query('[data-alert]')[0].textContent).toContain('creditOrigination.alerts.secured');
      expect(query('.score-result')[0].textContent).toContain('80/100');
      expect(text()).not.toContain('creditOrigination.scoring.finalScore');
    });

    it.each([
      [
        'YELLOW',
        5,
        []
      ],
      [
        'ORANGE',
        10,
        ['inactivity']
      ],
      [
        'RED',
        11,
        ['inactivity']
      ]
    ])('warns about %s inactivity of %d days as %j', async (trafficLight, days, alerts) => {
      await setup(
        of({
          ...board,
          currentStage: 'COMPLIANCE',
          currentStageAging: { ...board.currentStageAging, trafficLight, daysSinceLastAction: days }
        })
      );

      expect(query('[data-alert]').map((alert) => alert.dataset['alert'])).toEqual(alerts);
      expect(query('.tracker-header .pill')[0].classList).toContain(`co-status-${String(trafficLight).toLowerCase()}`);
      expect(text().includes('creditOrigination.stageRules.attention: ')).toBe(false);
      expect(query('.alerts .co-status-red')).toHaveLength(trafficLight === 'RED' ? 1 : 0);
    });

    it('warns about inactivity of unknown length without calling it zero days', async () => {
      await setup(
        of({
          ...board,
          currentStage: 'COMPLIANCE',
          currentStageAging: { ...board.currentStageAging, trafficLight: 'RED', daysSinceLastAction: null }
        })
      );

      const [alert] = query('[data-alert="inactivity"]');
      expect(alert.textContent).toContain('creditOrigination.aging.inactivity: creditOrigination.aging.unknownDays');
      expect(alert.textContent).not.toMatch(/inactivity:\s*0/);
    });

    it('shows a stage date without a time only when its record holds a date', async () => {
      const midnight = '2026-09-02T00:00:00Z';
      const shown = (source: string) =>
        of({
          ...board,
          stages: board.stages.map((stage, index) =>
            index === 1
              ? { ...stage, completedOn: midnight, details: { source } }
              : index === 2
                ? { ...stage, enteredOn: midnight }
                : stage
          )
        });
      const details = () =>
        [
          1,
          2
        ].map((position) => {
          query('.stage-button')[position].click();
          fixture.detectChanges();
          return query('.stage-detail')[0].textContent;
        });

      await setup(shown('m_client.status_enum,m_client.activation_date'));
      for (const detail of details()) expect(detail).toMatch(/02 September 2026(?! \d{2}:)/);

      TestBed.resetTestingModule();
      await setup(shown('m_credit_origination_stage_event'));
      for (const detail of details()) expect(detail).not.toMatch(/02 September 2026(?! \d{2}:)/);
    });

    it('keeps an application without inactivity neutral and an unreported one unknown', async () => {
      await setup(
        of({
          ...board,
          currentStageAging: { ...board.currentStageAging, trafficLight: 'NONE', daysSinceLastAction: 0 }
        })
      );
      expect(query('.tracker-header .pill')[0].textContent).toContain('creditOrigination.aging.inactivity: 0');
      expect(query('[data-alert="inactivity"]')).toHaveLength(0);

      TestBed.resetTestingModule();
      await setup(of({ ...board, currentStageAging: { ...board.currentStageAging, trafficLight: 'UNKNOWN' } }));
      expect(query('.tracker-header .pill')).toHaveLength(0);
      expect(query('.aging-card')[0].textContent).toContain('creditOrigination.aging.unknownDays');
    });

    it('reports incomplete regulatory data and a stale CRM without touching the score', async () => {
      await setup(
        of({
          ...board,
          currentStage: 'LEGAL_INSTRUMENTATION',
          crmSync: { status: 'STALE', observedAt: '2026-12-10T09:20:00Z' },
          regulatory: { c0441: { status: 'INCOMPLETE', reason: 'DATA_INCOMPLETE', blocks: 'WON' } }
        })
      );

      expect(query('[data-alert]').map((alert) => alert.dataset['alert'])).toEqual([
        'regulatory',
        'stale'
      ]);
    });

    it('says that the stage may be incomplete while the CRM cannot be read', async () => {
      await setup(
        of({ ...board, currentStage: 'COMPLIANCE', crmSync: { status: 'UNAVAILABLE' }, currentStageAging: null })
      );

      const [alert] = query('[data-alert="offline"]');
      expect(alert.textContent).toContain('operations.syncStates.unavailable');
      expect(alert.textContent).toContain('operations.syncWarning.unavailable');
    });

    it('shows a completion without a recorded date and the decisions of the stage with their reasons', async () => {
      await setup(
        of({
          ...board,
          stages: board.stages.map((stage, index) => (index === 1 ? { ...stage, completedOn: null } : stage)),
          humanDecisions: [
            {
              type: 'AML_DECISION',
              stage: 'COMPLIANCE',
              decision: 'Cleared',
              reason: 'No matches',
              responsibleUser: 'Synthetic analyst',
              decidedAt: '2026-09-03T10:40:00Z'
            }
          ]
        })
      );
      query('.stage-button')[1].click();
      fixture.detectChanges();

      const [detail] = query('.stage-detail');
      expect(detail.textContent).toContain('creditOrigination.fields.notRecorded');
      expect(detail.textContent).toContain('creditOrigination.guidance.departments.COMPLIANCE');
      const [decision] = query('.stage-decisions li');
      expect(decision.textContent).toContain('creditOrigination.timeline.amlDecision');
      expect(decision.textContent).toContain('No matches');
      expect(decision.textContent).toContain('Synthetic analyst');
    });

    it('states a paused application and its recorded offer without a result', async () => {
      await setup(
        of({
          ...board,
          parametricScore: {
            state: 'PAUSED',
            maxPoints: 100,
            pauseReason: 'COMMITMENTS_AT_OR_ABOVE_30_PERCENT_OF_INCOME',
            depositOfferEvent: { occurredOn: '2026-12-10T09:20:00Z', sourceReference: 'offer-9' },
            pendingRequirements: ['PAYMENT_CAPACITY']
          }
        })
      );

      const [alert] = query('[data-alert="evaluation"]');
      expect(alert.textContent).toContain('creditOrigination.scoring.paused');
      expect(alert.textContent).not.toContain('creditOrigination.alerts.evaluation');

      const [result] = query('.score-result');
      expect(result.textContent).toContain('creditOrigination.scoring.capacityPause');
      expect(result.textContent).toContain('creditOrigination.scoring.offerRecorded');
      expect(result.textContent).toContain('offer-9');
      expect(query('mifosx-credit-origination-projection')[0].textContent).toContain(
        'creditOrigination.projection.paused'
      );
    });

    it('never reads the audited file index while the board refreshes', async () => {
      const fileIndexSummary = { status: 'MISSING_ITEMS', indexedCount: 5, requiredCount: 7, missingCount: 2 };
      await setup(of({ ...board, fileIndexSummary }));
      for (let refresh = 0; refresh < 3; refresh++) {
        TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
        fixture.detectChanges();
      }

      expect(getCreditOriginationBoard).toHaveBeenCalledTimes(4);
      expect(getFileIndex).not.toHaveBeenCalled();
      expect(commands()).toEqual([
        'refreshcreditOrigination.refresh',
        'visibilitycreditOrigination.fileIndex.open'
      ]);
    });

    it('says what an older plugin does not report', async () => {
      await setup(of(legacyBoard));

      expect(query('mifosx-credit-origination-projection, mifosx-credit-origination-regulatory')).toHaveLength(0);
      expect(query('.regulatory-unavailable')[0].textContent).toContain('creditOrigination.unavailable');
      expect(query('.file-index-card')[0].textContent).toContain('creditOrigination.fileIndex.unavailable');
      expect(query('.alerts, .bureau-row, .score-counters')).toHaveLength(0);
    });
  });

  it('cancels a stale board request when the route moves to another application', async () => {
    const first = new Subject<CreditOriginationBoard>();
    const second = new Subject<CreditOriginationBoard>();
    await setup(first);
    getCreditOriginationBoard.mockReturnValue(second);

    params.next(convertToParamMap({ loanId: '88' }));
    second.next({ ...board, creditApplicationId: 88, loanId: 88 });
    first.next(board);
    fixture.detectChanges();

    expect(getCreditOriginationBoard).toHaveBeenLastCalledWith('88');
    expect(fixture.componentInstance.board?.creditApplicationId).toBe(88);
  });

  it('shows the empty state when the backend returns no stages', async () => {
    await setup(of({ ...board, stages: [] }));

    expect(text()).toContain('creditOrigination.empty');
  });

  it('rejects a response without valid identifiers instead of rendering it', async () => {
    await setup(of({ ...board, clientId: 'x' }));

    expect(text()).toContain('creditOrigination.errors.invalid');
    expect(query('.stage')).toHaveLength(0);
  });

  it.each([
    [
      401,
      'creditOrigination.errors.unauthorized'
    ],
    [
      403,
      'creditOrigination.errors.forbidden'
    ],
    [
      404,
      'creditOrigination.errors.notFound'
    ],
    [
      0,
      'creditOrigination.errors.network'
    ],
    [
      500,
      'creditOrigination.errors.generic'
    ]
  ])('shows the specific error state for HTTP %s', async (status, message) => {
    await setup(throwError(() => new HttpErrorResponse({ status: status as number })));

    expect(text()).toContain(message);
    expect(query('.stage')).toHaveLength(0);
  });

  it('retries the real request after an API failure', async () => {
    await setup(throwError(() => new HttpErrorResponse({ status: 500 })));
    getCreditOriginationBoard.mockReturnValueOnce(of(board));

    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();

    expect(getCreditOriginationBoard).toHaveBeenCalledTimes(2);
    expect(query('.stage')).toHaveLength(9);
  });
});

describe('Credit Origination Status catalogs', () => {
  it('provides the same origination keys and interpolation parameters in all 14 catalogs', () => {
    const keysAndParameters = (branch: Record<string, unknown>, prefix = ''): Record<string, string[]> =>
      Object.assign(
        {},
        ...Object.entries(branch).map(
          ([
            key,
            value
          ]) => {
            const path = prefix + key;
            if (typeof value !== 'string') return keysAndParameters(value as Record<string, unknown>, `${path}.`);
            expect(value.trim()).not.toBe('');
            return { [path]: Array.from(value.matchAll(/{{\s*(\w+)\s*}}/g), (match) => match[1]).sort() };
          }
        )
      );
    const locales = readdirSync(translationDirectory).filter((file) => file.endsWith('.json'));
    expect(locales).toHaveLength(14);
    const reference = keysAndParameters(catalog('en-US').creditOrigination);
    for (const file of locales) {
      expect(keysAndParameters(catalog(file.slice(0, -5)).creditOrigination)).toEqual(reference);
    }
  });
});

describe('normalizeCreditOriginationBoard', () => {
  it('accepts Jackson array dates and epoch timestamps without inventing values', () => {
    const normalized = normalizeCreditOriginationBoard({
      creditApplicationId: 1,
      clientId: 2,
      loanId: 1,
      currentStage: 'ONBOARDING',
      stages: [{ code: 'ONBOARDING', displayName: 'Onboarding', status: 'CURRENT', enteredOn: 1788000000 }],
      currentStageAging: {
        stage: 'ONBOARDING',
        businessDate: [
          2026,
          9,
          4
        ],
        daysInStage: 'n/a',
        status: 'UNKNOWN',
        thresholdDays: 7,
        unit: 'CALENDAR_DAYS'
      }
    });

    expect(normalized?.stages[0].enteredOn).toBe(new Date(1788000000 * 1000).toISOString());
    expect(normalized?.currentStageAging?.businessDate).toBe('2026-09-04');
    expect(normalized?.currentStageAging?.daysInStage).toBeNull();
  });

  it('preserves unknown codes and statuses from newer plugins instead of discarding them', () => {
    const normalized = normalizeCreditOriginationBoard({
      creditApplicationId: 1,
      clientId: 2,
      currentStage: 'NEW_STAGE',
      stages: [
        {
          code: 'NEW_STAGE',
          status: 'ON_HOLD',
          scoreComponents: [{ code: 'NEW_PROVIDER', required: false, status: 'EXPIRED' }]
        }
      ],
      currentStageAging: { stage: 'NEW_STAGE', status: 'PAUSED', thresholdDays: 7, unit: 'CALENDAR_DAYS' }
    });

    expect(normalized?.currentStage).toBe('NEW_STAGE');
    expect(normalized?.stages[0].code).toBe('NEW_STAGE');
    expect(normalized?.stages[0].status).toBe('ON_HOLD');
    expect(normalized?.stages[0].scoreComponents?.[0]).toMatchObject({ code: 'NEW_PROVIDER', status: 'EXPIRED' });
    expect(normalized?.currentStageAging).toMatchObject({ stage: 'NEW_STAGE', status: 'PAUSED' });
  });

  it('treats an out-of-range epoch timestamp as unavailable', () => {
    expect(normalizeTimestamp(1e20)).toBeNull();
    expect(normalizeTimestamp(1788000000)).toBe(new Date(1788000000 * 1000).toISOString());
  });

  it('rejects malformed score components', () => {
    expect(
      normalizeCreditOriginationBoard({
        creditApplicationId: 1,
        clientId: 2,
        stages: [{ code: 'PARAMETRIC_SCORE', status: 'CURRENT', scoreComponents: [{ code: 'SAT' }] }]
      })
    ).toBeNull();
  });
});
