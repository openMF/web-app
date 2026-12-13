/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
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
import { SettingsService } from 'app/settings/settings.service';
import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditOriginationBoard,
  CreditOriginationScoreComponent,
  CreditOriginationStageStatus,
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

  async function setup(response: Observable<unknown> = of(board), loanId: string | null = '87'): Promise<void> {
    getCreditOriginationBoard = jest.fn(() => response);
    params = new BehaviorSubject(convertToParamMap(loanId ? { loanId } : {}));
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
        { provide: ActivatedRoute, useValue: { parent: { paramMap: params } } },
        { provide: LoansService, useValue: { getCreditOriginationBoard } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: settings }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CreditOriginationStatusComponent);
    fixture.detectChanges();
  }

  const text = () => fixture.nativeElement.textContent as string;
  const query = (selector: string) => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(selector));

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
      query('.stage-detail dd')
        .slice(0, 3)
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
    'WRITTEN_OFF'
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
      'creditOrigination.scoring.components.SAT',
      'creditOrigination.scoring.components.CREDIT_BUREAU',
      'creditOrigination.scoring.components.RUG',
      'creditOrigination.scoring.components.RPC',
      'creditOrigination.scoring.components.SYNTAGE'
    ]);
    expect(items.map((item) => item.querySelector('.pill')?.textContent?.trim())).toEqual([
      'creditOrigination.scoring.required',
      'creditOrigination.scoring.required',
      'creditOrigination.scoring.optional',
      'creditOrigination.scoring.optional',
      'creditOrigination.scoring.required'
    ]);
    expect(items[0].querySelector('.score-status')?.classList).toContain('co-status-completed');
    expect(items[1].querySelector('.score-status')?.classList).toContain('co-status-failed');
    expect(items[2].querySelector('.score-status')?.classList).toContain('co-status-in-progress');
    expect(items[4].querySelector('.score-status')?.textContent).toContain(
      'creditOrigination.scoring.statuses.UNAVAILABLE'
    );
    expect(items[0].textContent).toContain('sat-77');
    expect(items[1].textContent).toContain('Provider timeout');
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
        stages: board.stages.map((stage) =>
          stage.code === 'PARAMETRIC_SCORE' ? { ...stage, pendingRequirements: [] } : stage
        )
      })
    );
    expect(fixture.nativeElement.querySelector('.requirements-none').textContent).toContain(
      'creditOrigination.requirements.none'
    );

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

  it('keeps the existing board working against a plugin without the WEB-1412 fields', async () => {
    await setup(of(legacyBoard));

    expect(query('.stage')).toHaveLength(9);
    expect(text()).toContain('creditOrigination.scoring.unavailable');
    expect(text()).toContain('creditOrigination.aging.unavailable');
    expect(text()).toContain('creditOrigination.staff.unavailable');
    expect(text()).not.toContain('creditOrigination.staff.none');
  });

  it('states that no loan officer is assigned when the backend reports none', async () => {
    await setup(of({ ...board, responsibleStaffId: null, responsibleStaffName: null }));

    expect(fixture.nativeElement.querySelector('.staff-card').textContent).toContain('creditOrigination.staff.none');
  });

  it('lists only recorded stage timestamps, newest first', async () => {
    await setup();

    const entries = query('.timeline li');
    // Two completed stages (entered + completed) and the current stage's entry.
    expect(entries).toHaveLength(5);
    expect(entries[0].textContent).toContain('creditOrigination.timeline.entered');
    expect(entries[entries.length - 1].textContent).toContain('creditOrigination.timeline.entered');
  });

  it('links quick actions only to existing workflows and offers no workflow commands', async () => {
    await setup();

    // Relative sibling-tab links are resolved against the real loan route in the browser suite.
    const links = query('.quick-actions a');
    expect(links).toHaveLength(4);
    expect(links[0].getAttribute('href')).toBe('/clients/90/general');
    // Besides stage selection, the only button is a read-only refresh.
    expect(query('button:not(.stage-button)').map((button) => button.textContent?.trim())).toEqual([
      'refreshcreditOrigination.refresh'
    ]);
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
