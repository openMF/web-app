/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRouteSnapshot, RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, defer, finalize, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import azAz from 'assets/translations/az-AZ.json';
import csCs from 'assets/translations/cs-CS.json';
import deDe from 'assets/translations/de-DE.json';
import enUs from 'assets/translations/en-US.json';
import esCl from 'assets/translations/es-CL.json';
import esMx from 'assets/translations/es-MX.json';
import frFr from 'assets/translations/fr-FR.json';
import itIt from 'assets/translations/it-IT.json';
import koKo from 'assets/translations/ko-KO.json';
import ltLt from 'assets/translations/lt-LT.json';
import lvLv from 'assets/translations/lv-LV.json';
import neNe from 'assets/translations/ne-NE.json';
import ptPt from 'assets/translations/pt-PT.json';
import swSw from 'assets/translations/sw-SW.json';
import { AcquisitionBoard, AcquisitionStage, AcquisitionStageCode } from '../../models/acquisition-board.model';
import { SavingsService } from '../../savings.service';
import {
  boardOf,
  completedDashboard,
  pendingDashboard,
  pendingFileIndex,
  withoutCrm
} from './acquisition-dashboard.fixtures';
import { AcquisitionStatusComponent } from './acquisition-status.component';

@Component({ selector: 'mifosx-test-account', imports: [RouterOutlet], template: '<router-outlet />' })
class AccountShellComponent {}

const accounts: Record<string, { id?: number; clientId?: number }> = {
  '87': { id: 87, clientId: 90 },
  '88': { id: 88, clientId: 90 },
  '89': { id: 89 }
};

function stage(code: AcquisitionStageCode, changes: Partial<AcquisitionStage> = {}): AcquisitionStage {
  return { code, name: `backend ${code}`, status: 'PENDING', completedOn: null, details: null, ...changes };
}

const board: AcquisitionBoard = {
  clientId: 90,
  accountId: 87,
  prospectId: 12,
  currentStage: 'APPROVAL',
  stages: [
    stage('ONBOARDING', {
      status: 'COMPLETED',
      completedOn: '2026-09-01T10:30:00Z',
      details: {
        source: 'm_prospect_stage_event:API',
        sourceStatus: 'COMPLETED',
        actorId: 4,
        actorName: 'Lucía Torres',
        sourceReference: '12',
        reason: null,
        transactionId: null,
        amount: null,
        currencyCode: null,
        accountStatus: null
      }
    }),
    stage('COMPLIANCE', {
      status: 'COMPLETED',
      completedOn: '2026-09-03T16:00:00Z',
      details: { source: 'm_prospect_stage_event:API', sourceStatus: 'COMPLETED', actorName: null }
    }),
    stage('APPROVAL', {
      status: 'CURRENT',
      details: {
        source: 'm_savings_account.status_enum,m_savings_account.approvedon_date',
        sourceStatus: 'SUBMITTED_AND_PENDING_APPROVAL',
        actorId: null,
        actorName: null,
        currencyCode: 'USD',
        accountStatus: 'SUBMITTED_AND_PENDING_APPROVAL'
      }
    }),
    stage('ACTIVATION', {
      details: {
        source: 'm_savings_account.status_enum,m_savings_account.activatedon_date',
        sourceStatus: 'PENDING',
        currencyCode: 'USD',
        accountStatus: 'SUBMITTED_AND_PENDING_APPROVAL'
      }
    }),
    stage('DEPOSIT', {
      details: { source: 'm_savings_account_transaction', sourceStatus: 'NOT_POSTED', sourceReference: 'DEPOSIT' }
    }),
    stage('WITHDRAWAL', {
      details: { source: 'm_savings_account_transaction', sourceStatus: 'NOT_POSTED', sourceReference: 'WITHDRAWAL' }
    })
  ]
};

const activeBoard: AcquisitionBoard = {
  ...board,
  currentStage: 'WITHDRAWAL',
  stages: [
    board.stages[0],
    board.stages[1],
    stage('APPROVAL', {
      status: 'COMPLETED',
      completedOn: '2026-09-05',
      details: { actorId: 7, actorName: 'Irene Ruiz', currencyCode: 'USD', accountStatus: 'ACTIVE' }
    }),
    stage('ACTIVATION', {
      status: 'COMPLETED',
      completedOn: '2026-09-06',
      details: { sourceStatus: 'ACTIVE', actorId: 8, actorName: 'Operations desk', accountStatus: 'ACTIVE' }
    }),
    stage('DEPOSIT', {
      status: 'COMPLETED',
      completedOn: '2026-09-07',
      details: {
        source: 'm_savings_account_transaction',
        sourceStatus: 'POSTED',
        transactionId: 501,
        amount: 1200,
        currencyCode: 'USD'
      }
    }),
    stage('WITHDRAWAL', {
      status: 'CURRENT',
      details: { source: 'm_savings_account_transaction', sourceStatus: 'NOT_POSTED' }
    })
  ]
};

describe('AcquisitionStatusComponent', () => {
  let harness: RouterTestingHarness;
  let getAcquisitionBoard: jest.Mock<(clientId: string | number, accountId: string | number) => Observable<unknown>>;
  let getAcquisitionFileIndex: typeof getAcquisitionBoard;

  beforeEach(async () => {
    getAcquisitionBoard = jest.fn<(clientId: string | number, accountId: string | number) => Observable<unknown>>(() =>
      of(board)
    );
    getAcquisitionFileIndex = jest.fn<(clientId: string | number, accountId: string | number) => Observable<unknown>>(
      () => of(pendingFileIndex)
    );
    TestBed.configureTestingModule({
      imports: [
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'yyyy-MM-dd',
            datetimeFormat: 'yyyy-MM-dd HH:mm',
            decimals: 2,
            language: { code: 'en', name: 'en-US' }
          }
        },
        { provide: SavingsService, useValue: { getAcquisitionBoard, getAcquisitionFileIndex } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        provideRouter([
          {
            path: 'savings-accounts/:savingAccountId',
            component: AccountShellComponent,
            resolve: {
              savingsAccountData: (route: ActivatedRouteSnapshot) => accounts[route.paramMap.get('savingAccountId')]
            },
            children: [
              { path: 'acquisition-status', component: AcquisitionStatusComponent },
              { path: 'transactions/:id', children: [] }
            ]
          },
          {
            path: 'fixed-deposits-accounts/:id',
            component: AccountShellComponent,
            resolve: {
              fixedDepositsAccountData: (route: ActivatedRouteSnapshot) => accounts[route.paramMap.get('id')]
            },
            children: [{ path: 'acquisition-status', component: AcquisitionStatusComponent }]
          }
        ])
      ]
    });
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => TestBed.resetTestingModule());

  async function open(account = '87'): Promise<HTMLElement> {
    await harness.navigateByUrl(`/savings-accounts/${account}/acquisition-status`);
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function text(element: Element | null): string {
    return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  function stageNode(root: HTMLElement, code: AcquisitionStageCode): HTMLElement {
    return root.querySelector(`[data-stage="${code}"]`) as HTMLElement;
  }

  function detail(node: HTMLElement, label: string): string | null {
    const term = Array.from(node.querySelectorAll('dt')).find((dt) => text(dt) === label);
    return term ? text(term.nextElementSibling) : null;
  }

  describe('loading and account isolation', () => {
    it('reads the board for the client and account of the savings account route', async () => {
      await open();

      expect(getAcquisitionBoard).toHaveBeenCalledTimes(1);
      expect(getAcquisitionBoard).toHaveBeenCalledWith('90', '87');
    });

    it('shows a terminal unavailable state without requesting or offering retry when the client is unknown', async () => {
      const root = await open('89');

      expect(getAcquisitionBoard).not.toHaveBeenCalled();
      expect(text(root)).toContain('acquisition.empty');
      expect(root.querySelector('button')).toBeNull();
    });

    it('shows loading until the backend responds', async () => {
      const response = new Subject<AcquisitionBoard>();
      getAcquisitionBoard.mockReturnValue(response);
      const root = await open();

      expect(root.querySelector('mat-spinner')).not.toBeNull();
      expect(text(root.querySelector('[role="status"]'))).toContain('acquisition.loading');

      response.next(board);
      response.complete();
      harness.detectChanges();

      expect(root.querySelector('mat-spinner')).toBeNull();
      expect(root.querySelectorAll('.stage-node')).toHaveLength(6);
    });

    it('cancels the previous account request and never renders its answer after switching accounts', async () => {
      const first = new Subject<AcquisitionBoard>();
      let firstCancelled = false;
      getAcquisitionBoard.mockImplementation((clientId, accountId) =>
        accountId === '87' ? first.pipe(finalize(() => (firstCancelled = true))) : of({ ...activeBoard, accountId: 88 })
      );
      await open('87');
      const root = await open('88');

      expect(firstCancelled).toBe(true);
      expect(getAcquisitionBoard).toHaveBeenLastCalledWith('90', '88');
      first.next(board);
      harness.detectChanges();

      expect(stageNode(root, 'WITHDRAWAL').getAttribute('aria-current')).toBe('step');
      expect(stageNode(root, 'APPROVAL').getAttribute('aria-current')).toBeNull();
    });

    it('refuses a board that belongs to another account', async () => {
      getAcquisitionBoard.mockReturnValue(of({ ...board, accountId: 999 }));
      const root = await open();

      expect(root.querySelectorAll('.stage-node')).toHaveLength(0);
      expect(text(root.querySelector('[role="alert"]'))).toContain('acquisition.errors.generic');
    });
  });

  describe('journey', () => {
    it('renders the six stages in business order regardless of the backend array order', async () => {
      getAcquisitionBoard.mockReturnValue(of({ ...board, stages: [...board.stages].reverse() }));
      const root = await open();

      const nodes = Array.from(root.querySelectorAll<HTMLElement>('ol.journey-track > li'));
      expect(nodes.map((node) => node.dataset['stage'])).toEqual([
        'ONBOARDING',
        'COMPLIANCE',
        'APPROVAL',
        'ACTIVATION',
        'DEPOSIT',
        'WITHDRAWAL'
      ]);
      expect(nodes.map((node) => text(node.querySelector('h3')))).toEqual([
        'acquisition.stages.ONBOARDING',
        'acquisition.stages.COMPLIANCE',
        'acquisition.stages.APPROVAL',
        'acquisition.stages.ACTIVATION',
        'acquisition.stages.DEPOSIT',
        'acquisition.stages.WITHDRAWAL'
      ]);
      expect(text(nodes[0].querySelector('.stage-step'))).toBe('acquisition.step');
    });

    it('maps completed, current and pending stages to their colour, icon and translated label', async () => {
      const root = await open();

      const expectations: [
        AcquisitionStageCode,
        string,
        string,
        string
      ][] = [
        [
          'ONBOARDING',
          'completed',
          'check',
          'acquisition.statuses.COMPLETED'
        ],
        [
          'APPROVAL',
          'current',
          'autorenew',
          'acquisition.statuses.CURRENT'
        ],
        [
          'ACTIVATION',
          'pending',
          'schedule',
          'acquisition.statuses.PENDING'
        ]
      ];
      for (const [
        code,
        tone,
        icon,
        label
      ] of expectations) {
        const node = stageNode(root, code);
        expect(node.dataset['tone']).toBe(tone);
        expect(node.querySelector('.stage-marker')?.classList).toContain(`tone-${tone}`);
        expect(text(node.querySelector('.stage-marker'))).toBe(icon);
        expect(node.querySelector('.stage-marker')?.getAttribute('aria-hidden')).toBe('true');
        expect(text(node.querySelector('.status-pill'))).toBe(`${icon} ${label}`);
      }
      expect(stageNode(root, 'ONBOARDING').classList).toContain('connector-completed');
      expect(stageNode(root, 'APPROVAL').classList).not.toContain('connector-completed');
    });

    it('uses currentStage as the single source of current-stage emphasis', async () => {
      getAcquisitionBoard.mockReturnValue(of({ ...board, currentStage: 'ACTIVATION' }));
      const root = await open();

      expect(root.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
      expect(root.querySelectorAll('.current-indicator')).toHaveLength(1);
      expect(stageNode(root, 'ACTIVATION').getAttribute('aria-current')).toBe('step');
      expect(stageNode(root, 'ACTIVATION').classList).toContain('current-stage');
      expect(stageNode(root, 'APPROVAL').classList).not.toContain('current-stage');
    });

    it('falls back to the stage reported as CURRENT when currentStage is missing', async () => {
      getAcquisitionBoard.mockReturnValue(of({ ...board, currentStage: undefined }));
      const root = await open();

      expect(stageNode(root, 'APPROVAL').getAttribute('aria-current')).toBe('step');
      expect(text(root.querySelector('.summary'))).toContain('acquisition.stages.APPROVAL');
    });

    it('maps blocked and failed backend statuses to the blocked state and explains the block', async () => {
      getAcquisitionBoard.mockReturnValue(
        of({
          ...board,
          stages: board.stages.map((item) =>
            item.code === 'APPROVAL'
              ? { ...item, status: 'REJECTED', details: { ...item.details, reason: 'Incomplete income proof' } }
              : item.code === 'DEPOSIT'
                ? { ...item, status: 'FAILED' }
                : item
          )
        })
      );
      const root = await open();

      const approval = stageNode(root, 'APPROVAL');
      expect(approval.dataset['tone']).toBe('blocked');
      expect(text(approval.querySelector('.status-pill'))).toBe('cancel acquisition.statuses.REJECTED');
      expect(detail(approval, 'acquisition.fields.reason')).toBe('Incomplete income proof');
      expect(detail(approval, 'acquisition.fields.requirement')).toBeNull();
      const deposit = stageNode(root, 'DEPOSIT');
      expect(deposit.dataset['tone']).toBe('blocked');
      expect(text(deposit.querySelector('.status-pill'))).toBe('error acquisition.statuses.FAILED');
      expect(detail(deposit, 'acquisition.fields.reason')).toBe('acquisition.messages.noReason');

      const notice = root.querySelector('.blocked-notice');
      expect(notice?.getAttribute('role')).toBe('alert');
      expect(text(notice)).toContain('acquisition.summary.blocked');
      expect(text(notice)).toContain('Incomplete income proof');
    });

    it('summarises the current stage, its status and the completed count', async () => {
      const root = await open();

      const summary = root.querySelector('.summary') as HTMLElement;
      expect(summary.getAttribute('role')).toBe('region');
      expect(text(summary)).toContain('acquisition.stages.APPROVAL');
      expect(text(summary.querySelector('.status-pill'))).toBe('autorenew acquisition.statuses.CURRENT');
      expect(text(summary)).toContain('acquisition.summary.completedCount');
      expect(summary.querySelector('mat-progress-bar')?.getAttribute('aria-valuenow')).toBe(String((2 / 6) * 100));
      expect(root.querySelector('.blocked-notice')).toBeNull();
    });

    it('reports a finished journey when every stage is completed', async () => {
      getAcquisitionBoard.mockReturnValue(
        of({
          ...activeBoard,
          currentStage: null,
          stages: activeBoard.stages.map((item) =>
            item.code === 'WITHDRAWAL'
              ? { ...item, status: 'COMPLETED', completedOn: '2026-09-08', details: { transactionId: 502, amount: 50 } }
              : item
          )
        })
      );
      const root = await open();

      expect(root.querySelectorAll('[aria-current="step"]')).toHaveLength(0);
      expect(text(root.querySelector('.summary'))).toContain('acquisition.summary.allCompleted');
      expect(root.querySelector('mat-progress-bar')?.getAttribute('aria-valuenow')).toBe('100');
    });
  });

  describe('stage information', () => {
    it('shows the responsible area and user, and a translated fallback when no user is recorded', async () => {
      const root = await open();

      const onboarding = stageNode(root, 'ONBOARDING');
      expect(detail(onboarding, 'acquisition.fields.area')).toBe('acquisition.areas.COMMERCIAL_OPERATIONS');
      expect(detail(onboarding, 'acquisition.fields.actor')).toBe('Lucía Torres');
      expect(detail(stageNode(root, 'COMPLIANCE'), 'acquisition.fields.area')).toBe('acquisition.areas.COMPLIANCE');
      expect(detail(stageNode(root, 'COMPLIANCE'), 'acquisition.fields.actor')).toBe('acquisition.notAvailable');
      expect(detail(stageNode(root, 'APPROVAL'), 'acquisition.fields.area')).toBe('acquisition.areas.INTERNAL_CONTROL');
      expect(detail(stageNode(root, 'DEPOSIT'), 'acquisition.fields.area')).toBeNull();
      expect(detail(stageNode(root, 'WITHDRAWAL'), 'acquisition.fields.area')).toBeNull();
      expect(detail(stageNode(root, 'DEPOSIT'), 'acquisition.fields.actor')).toBeNull();
    });

    it('formats completion dates and does not fabricate a missing one', async () => {
      const root = await open();

      const time = stageNode(root, 'ONBOARDING').querySelector('time');
      expect(time?.getAttribute('datetime')).toBe('2026-09-01T10:30:00Z');
      expect(text(time)).toMatch(/^2026-09-0[12] \d{2}:\d{2}$/);
      expect(detail(stageNode(root, 'APPROVAL'), 'acquisition.fields.approvedOn')).toBe('acquisition.notAvailable');
      expect(stageNode(root, 'APPROVAL').querySelector('time')).toBeNull();
    });

    it('lists the pending requirement of each unfinished stage', async () => {
      const root = await open();

      expect(detail(stageNode(root, 'ONBOARDING'), 'acquisition.fields.requirement')).toBeNull();
      expect(detail(stageNode(root, 'APPROVAL'), 'acquisition.fields.requirement')).toBe(
        'acquisition.requirements.APPROVAL'
      );
      expect(detail(stageNode(root, 'DEPOSIT'), 'acquisition.fields.requirement')).toBe(
        'acquisition.requirements.DEPOSIT'
      );
      expect(detail(stageNode(root, 'WITHDRAWAL'), 'acquisition.fields.requirement')).toBe(
        'acquisition.requirements.WITHDRAWAL'
      );
    });

    it('shows account activation details with a translated account status', async () => {
      getAcquisitionBoard.mockReturnValue(of(activeBoard));
      const root = await open();

      const activation = stageNode(root, 'ACTIVATION');
      expect(detail(activation, 'acquisition.fields.activatedOn')).toBe('2026-09-06');
      expect(detail(activation, 'acquisition.fields.actor')).toBe('Operations desk');
      expect(detail(activation, 'acquisition.fields.accountStatus')).toBe('acquisition.accountStatuses.ACTIVE');
      expect(detail(stageNode(root, 'APPROVAL'), 'acquisition.fields.approvedOn')).toBe('2026-09-05');
      expect(detail(stageNode(root, 'APPROVAL'), 'acquisition.fields.accountStatus')).toBeNull();
    });

    it('shows the first deposit amount, date and a read-only link to its transaction', async () => {
      getAcquisitionBoard.mockReturnValue(of(activeBoard));
      const root = await open();

      const deposit = stageNode(root, 'DEPOSIT');
      expect(detail(deposit, 'acquisition.fields.transactionDate')).toBe('2026-09-07');
      expect(detail(deposit, 'acquisition.fields.amount')).toBe('1,200.00 USD');
      const link = deposit.querySelector('a') as HTMLAnchorElement;
      expect(text(link)).toBe('#501');
      expect(link.getAttribute('href')).toBe('/savings-accounts/87/transactions/501');
      expect(link.getAttribute('aria-label')).toBe('acquisition.viewTransaction');
      expect(detail(deposit, 'acquisition.fields.requirement')).toBeNull();
    });

    it.each([
      [
        '1200.000000',
        1200,
        '1,200'
      ],
      [
        '1200.010200',
        1200.0102,
        '1,200.0102'
      ],
      [
        '9007199254740.123456',
        9007199254740.123,
        '9,007,199,254,740.123456'
      ]
    ])('groups the exact decimal %s and drops only trailing zeros', async (amountExact, amount, expected) => {
      getAcquisitionBoard.mockReturnValue(
        of({
          ...activeBoard,
          stages: activeBoard.stages.map((item) =>
            item.code === 'DEPOSIT'
              ? {
                  ...item,
                  details: { ...item.details, amount, amountExact }
                }
              : item
          )
        })
      );
      const root = await open();

      expect(detail(stageNode(root, 'DEPOSIT'), 'acquisition.fields.amount')).toBe(`${expected} USD`);
    });

    it('does not show transaction details for a withdrawal that has not been posted', async () => {
      getAcquisitionBoard.mockReturnValue(of(activeBoard));
      const root = await open();

      const withdrawal = stageNode(root, 'WITHDRAWAL');
      expect(withdrawal.getAttribute('aria-current')).toBe('step');
      expect(detail(withdrawal, 'acquisition.fields.amount')).toBeNull();
      expect(withdrawal.querySelector('a')).toBeNull();
      expect(detail(withdrawal, 'acquisition.fields.transactionDate')).toBe('acquisition.notAvailable');
      expect(detail(withdrawal, 'acquisition.fields.requirement')).toBe('acquisition.requirements.WITHDRAWAL');
    });

    it('uses translated fallbacks for a posted transaction without amount or identifier', async () => {
      getAcquisitionBoard.mockReturnValue(
        of({
          ...activeBoard,
          stages: activeBoard.stages.map((item) =>
            item.code === 'DEPOSIT' ? { ...item, details: { sourceStatus: 'POSTED' } } : item
          )
        })
      );
      const root = await open();

      const deposit = stageNode(root, 'DEPOSIT');
      expect(detail(deposit, 'acquisition.fields.amount')).toBe('acquisition.notAvailable');
      expect(detail(deposit, 'acquisition.fields.transaction')).toBe('acquisition.notAvailable');
    });
  });

  describe('missing and unexpected API fields', () => {
    it('keeps the six-stage journey and marks stages the backend left out as unavailable', async () => {
      getAcquisitionBoard.mockReturnValue(of({ ...board, stages: [board.stages[0]] }));
      const root = await open();

      expect(root.querySelectorAll('.stage-node')).toHaveLength(6);
      const compliance = stageNode(root, 'COMPLIANCE');
      expect(text(compliance.querySelector('.status-pill'))).toBe('help_outline acquisition.statuses.UNKNOWN');
      expect(detail(compliance, 'acquisition.fields.requirement')).toBeNull();
      expect(detail(compliance, 'acquisition.fields.actor')).toBe('acquisition.notAvailable');
      expect(detail(stageNode(root, 'ACTIVATION'), 'acquisition.fields.accountStatus')).toBeNull();
    });

    it('tolerates a board without identifiers, details or dates', async () => {
      getAcquisitionBoard.mockReturnValue(
        of({
          stages: [
            { code: 'ONBOARDING', status: 'CURRENT' },
            { code: 'ACTIVATION', status: 'PENDING' }
          ]
        })
      );
      const root = await open();

      expect(stageNode(root, 'ONBOARDING').getAttribute('aria-current')).toBe('step');
      expect(detail(stageNode(root, 'ONBOARDING'), 'acquisition.fields.completedOn')).toBe('acquisition.notAvailable');
      expect(detail(stageNode(root, 'ACTIVATION'), 'acquisition.fields.accountStatus')).toBe(
        'acquisition.statuses.UNKNOWN'
      );
    });

    it('uses a translated fallback instead of leaking unknown backend enums or technical values', async () => {
      getAcquisitionBoard.mockReturnValue(
        of({
          ...board,
          stages: board.stages.map((item) =>
            item.code === 'ONBOARDING'
              ? { ...item, status: 'MANUAL_REVIEW', name: 'INTERNAL_STAGE_NAME' }
              : item.code === 'ACTIVATION'
                ? { ...item, details: { sourceStatus: 'INTERNAL_SOURCE_STATUS', accountStatus: 'TECHNICAL_STATUS' } }
                : item
          )
        })
      );
      const root = await open();

      const onboarding = stageNode(root, 'ONBOARDING');
      expect(onboarding.dataset['tone']).toBe('pending');
      expect(text(onboarding.querySelector('.stage-marker'))).toBe('help_outline');
      expect(text(onboarding.querySelector('.status-pill'))).toContain('acquisition.statuses.UNKNOWN');
      expect(detail(stageNode(root, 'ACTIVATION'), 'acquisition.fields.accountStatus')).toBe(
        'acquisition.statuses.UNKNOWN'
      );
      for (const leaked of [
        'MANUAL_REVIEW',
        'INTERNAL_STAGE_NAME',
        'INTERNAL_SOURCE_STATUS',
        'TECHNICAL_STATUS',
        'SUBMITTED_AND_PENDING_APPROVAL',
        'NOT_POSTED',
        'm_savings_account'
      ]) {
        expect(text(root)).not.toContain(leaked);
      }
    });

    it('shows the empty state when the backend returns no stages', async () => {
      getAcquisitionBoard.mockReturnValue(of({ ...board, stages: [] }));
      const root = await open();

      expect(text(root.querySelector('[role="status"]'))).toContain('acquisition.empty');
      expect(root.querySelector('.journey')).toBeNull();
    });
  });

  describe('errors', () => {
    it.each([
      [
        403,
        'acquisition.errors.forbidden',
        false
      ],
      [
        404,
        'acquisition.errors.notFound',
        true
      ],
      [
        500,
        'acquisition.errors.generic',
        true
      ],
      [
        0,
        'acquisition.errors.generic',
        true
      ]
    ])('shows the specific error for HTTP %s', async (status, message, canRetry) => {
      getAcquisitionBoard.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      const root = await open();

      expect(text(root.querySelector('[role="alert"]'))).toContain(message);
      expect(root.querySelectorAll('.stage-node')).toHaveLength(0);
      expect(root.querySelector('button') !== null).toBe(canRetry);
    });

    it('retries the same account after an error and renders the recovered board', async () => {
      getAcquisitionBoard.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      const root = await open();

      (root.querySelector('button') as HTMLButtonElement).click();
      harness.detectChanges();

      expect(getAcquisitionBoard).toHaveBeenCalledTimes(2);
      expect(getAcquisitionBoard).toHaveBeenLastCalledWith('90', '87');
      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(root.querySelectorAll('.stage-node')).toHaveLength(6);
    });
  });

  describe('v1.3 dashboard', () => {
    const REFRESH = 30_000;
    let visibility: DocumentVisibilityState;

    beforeEach(() => {
      visibility = 'visible';
      jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
      jest.useFakeTimers({ doNotFake: [
          'queueMicrotask',
          'nextTick',
          'setImmediate'
        ] });
      getAcquisitionBoard.mockImplementation(() => of(boardOf(pendingDashboard)));
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    function setVisibility(state: DocumentVisibilityState): void {
      visibility = state;
      document.dispatchEvent(new Event('visibilitychange'));
      harness.detectChanges();
    }

    function wait(milliseconds: number): void {
      jest.advanceTimersByTime(milliseconds);
      harness.detectChanges();
    }

    function toggleFileIndex(root: HTMLElement): void {
      (root.querySelector('button.toggle') as HTMLButtonElement).click();
      harness.detectChanges();
    }

    it('shows the v1.3 journey when the backend sends it, for savings and fixed deposit accounts', async () => {
      getAcquisitionBoard.mockImplementation((_, accountId) =>
        of(boardOf(accountId === '88' ? completedDashboard : pendingDashboard, Number(accountId)))
      );
      const savings = await open();
      expect(savings.querySelector('mifosx-acquisition-dashboard')).not.toBeNull();
      expect(savings.querySelector('.legacy-notice')).toBeNull();
      expect(text(savings)).toContain('SOL-26-05031');

      await harness.navigateByUrl('/fixed-deposits-accounts/88/acquisition-status');
      harness.detectChanges();
      const deposits = harness.routeNativeElement as HTMLElement;
      expect(getAcquisitionBoard).toHaveBeenLastCalledWith('90', '88');
      expect(deposits.querySelector('mifosx-acquisition-dashboard')).not.toBeNull();
      expect(text(deposits)).toContain('SOL-26-04702');
      expect(deposits.querySelector('[role="alert"]')).toBeNull();
    });

    it('keeps the v1.2 journey for an older plugin and says that it was not verified against the CRM', async () => {
      getAcquisitionBoard.mockReturnValue(of(board));
      const root = await open();

      expect(root.querySelector('mifosx-acquisition-dashboard')).toBeNull();
      expect(root.querySelectorAll('.stage-node')).toHaveLength(6);
      expect(text(root.querySelector('.legacy-notice'))).toContain('acquisition.legacyNotice');
    });

    it('refreshes every 30 seconds without reading the file index', async () => {
      const root = await open();
      getAcquisitionBoard.mockImplementation(() => of(boardOf(completedDashboard)));

      wait(REFRESH - 1);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(1);
      wait(1);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(2);
      expect(text(root)).toContain('SOL-26-04702');
      wait(3 * REFRESH);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(5);
      expect(getAcquisitionFileIndex).not.toHaveBeenCalled();
    });

    it('does not start a refresh while another one is running, and stops when the tab is left', async () => {
      await open();
      const slow = new Subject<AcquisitionBoard>();
      let cancelled = false;
      getAcquisitionBoard.mockImplementation(() => slow.pipe(finalize(() => (cancelled = true))));

      wait(REFRESH);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(2);
      wait(REFRESH - 6_000);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(2);

      await harness.navigateByUrl('/savings-accounts/87/transactions/1');
      expect(cancelled).toBe(true);
      wait(5 * REFRESH);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(2);
    });

    it('pauses while the page is hidden and refreshes at once when the user returns', async () => {
      const root = await open();
      setVisibility('hidden');
      wait(10 * REFRESH);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(1);

      setVisibility('visible');
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(2);
      expect(root.querySelector('mat-spinner')).toBeNull();
    });

    it('replaces a read that is still running when the user returns, and keeps to one read at a time', async () => {
      const root = await open();
      let running = 0;
      const stuck = new Subject<AcquisitionBoard>();
      getAcquisitionBoard.mockImplementation(() =>
        defer(() => {
          running++;
          return stuck.pipe(finalize(() => running--));
        })
      );
      wait(REFRESH);
      setVisibility('hidden');
      wait(2_000);
      expect(running).toBe(1);

      setVisibility('visible');
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(3);
      expect(running).toBe(1);

      setVisibility('hidden');
      getAcquisitionBoard.mockImplementation(() => of(boardOf(completedDashboard)));
      setVisibility('visible');
      expect(running).toBe(0);
      expect(text(root)).toContain('SOL-26-04702');
      wait(REFRESH);
      expect(getAcquisitionBoard).toHaveBeenCalledTimes(5);
    });

    it('finishes the first read when the page is hidden meanwhile', async () => {
      const response = new Subject<AcquisitionBoard>();
      getAcquisitionBoard.mockReturnValue(response);
      const root = await open();
      setVisibility('hidden');
      response.next(boardOf(pendingDashboard));
      response.complete();
      harness.detectChanges();

      expect(text(root)).toContain('SOL-26-05031');
    });

    it.each([
      500,
      0
    ])('keeps the last data after HTTP %s, marks it, and recovers', async (status) => {
      const root = await open();
      getAcquisitionBoard.mockImplementation(() => throwError(() => new HttpErrorResponse({ status })));
      wait(REFRESH);
      expect(text(root)).toContain('SOL-26-05031');
      expect(text(root.querySelector('[role="alert"]'))).toContain('acquisition.sync.refreshFailed');

      getAcquisitionBoard.mockImplementation(() => of(boardOf(pendingDashboard)));
      wait(REFRESH);
      expect(root.querySelector('[role="alert"]')).toBeNull();
    });

    it('treats a request without an answer as a failed refresh', async () => {
      const root = await open();
      getAcquisitionBoard.mockImplementation(() => new Subject());
      wait(REFRESH);
      expect(root.querySelector('[role="alert"]')).toBeNull();
      wait(25_000);
      expect(text(root.querySelector('[role="alert"]'))).toContain('acquisition.sync.refreshFailed');
    });

    it.each([
      [
        403,
        'acquisition.errors.forbidden'
      ],
      [
        404,
        'acquisition.errors.notFound'
      ]
    ])('removes the data when a refresh answers %s', async (status, message) => {
      const root = await open();
      toggleFileIndex(root);
      getAcquisitionBoard.mockImplementation(() => throwError(() => new HttpErrorResponse({ status })));
      wait(REFRESH);

      expect(text(root)).toContain(message);
      expect(text(root)).not.toContain('SOL-26-05031');
      expect(text(root)).not.toContain('did_e81b07c4');
    });

    it('tells an account of another client apart from a missing permission', async () => {
      getAcquisitionBoard.mockImplementation(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 403,
              error: {
                errors: [{ userMessageGlobalisationCode: 'error.msg.acquisition.board.account.client.mismatch' }]
              }
            })
        )
      );
      const root = await open();

      expect(text(root.querySelector('[role="alert"]'))).toContain('acquisition.errors.mismatch');
      expect(root.querySelector('button')).toBeNull();
    });

    it('never shows the previous account while the next one loads', async () => {
      const root = await open('87');
      toggleFileIndex(root);
      getAcquisitionBoard.mockImplementation(() => new Subject());
      const next = await open('88');

      expect(text(next)).not.toContain('SOL-26-05031');
      expect(text(next)).not.toContain('did_e81b07c4');
      expect(next.querySelector('mat-spinner')).not.toBeNull();
    });

    describe('file index', () => {
      it('reads the index once per explicit opening, whatever the refreshes', async () => {
        const root = await open();
        toggleFileIndex(root);
        expect(getAcquisitionFileIndex).toHaveBeenCalledTimes(1);
        expect(getAcquisitionFileIndex).toHaveBeenCalledWith('90', '87');
        expect(text(root)).toContain('did_e81b07c4');

        wait(4 * REFRESH);
        expect(getAcquisitionBoard).toHaveBeenCalledTimes(5);
        expect(getAcquisitionFileIndex).toHaveBeenCalledTimes(1);
        expect(text(root)).toContain('did_e81b07c4');

        toggleFileIndex(root);
        expect(text(root)).not.toContain('did_e81b07c4');
        expect(getAcquisitionFileIndex).toHaveBeenCalledTimes(1);
        toggleFileIndex(root);
        expect(getAcquisitionFileIndex).toHaveBeenCalledTimes(2);
      });

      it.each([
        [
          'another Opportunity',
          boardOf(completedDashboard)
        ],
        [
          'no confirmed Opportunity',
          boardOf(withoutCrm('STALE'))
        ]
      ])('closes when a refresh brings %s', async (_, refreshed) => {
        const root = await open();
        toggleFileIndex(root);
        getAcquisitionBoard.mockImplementation(() => of(refreshed));
        wait(REFRESH);

        expect(text(root)).not.toContain('did_e81b07c4');
        expect(getAcquisitionFileIndex).toHaveBeenCalledTimes(1);
      });

      it('does not show the index of another Opportunity', async () => {
        getAcquisitionFileIndex.mockReturnValue(of({ ...pendingFileIndex, applicationId: 'SOL-26-99999' }));
        const root = await open();
        toggleFileIndex(root);

        expect(text(root)).not.toContain('did_e81b07c4');
        expect(text(root)).toContain('acquisition.fileIndex.error');
      });

      it.each([
        [
          403,
          'acquisition.errors.forbidden'
        ],
        [
          500,
          'acquisition.fileIndex.error'
        ]
      ])('explains HTTP %s and keeps the dashboard', async (status, message) => {
        getAcquisitionFileIndex.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
        const root = await open();
        toggleFileIndex(root);

        expect(text(root.querySelector('#acquisition-file-index-details'))).toContain(message);
        expect(text(root)).toContain('SOL-26-05031');
      });
    });
  });

  it('is read-only: a loaded board offers no buttons or form controls', async () => {
    const root = await open();

    expect(root.querySelectorAll('button, input, select, textarea, form')).toHaveLength(0);
  });

  describe('translations', () => {
    const catalogs: Record<string, typeof enUs> = {
      'az-AZ': azAz,
      'cs-CS': csCs,
      'de-DE': deDe,
      'es-CL': esCl,
      'es-MX': esMx,
      'fr-FR': frFr,
      'it-IT': itIt,
      'ko-KO': koKo,
      'lt-LT': ltLt,
      'lv-LV': lvLv,
      'ne-NE': neNe,
      'pt-PT': ptPt,
      'sw-SW': swSw
    };

    function flatten(value: unknown, prefix = ''): Record<string, string> {
      if (typeof value === 'string') return { [prefix]: value };
      return Object.entries(value as Record<string, unknown>).reduce(
        (entries, [
            key,
            child
          ]) => ({ ...entries, ...flatten(child, prefix ? `${prefix}.${key}` : key) }),
        {}
      );
    }

    const placeholders = (value: string) => (value.match(/{{\s*\w+\s*}}/g) ?? []).sort();
    const english = flatten(enUs.acquisition);

    it('defines every v1.2 string in English', () => {
      for (const key of [
        'description',
        'journey',
        'step',
        'viewTransaction',
        'summary.blocked',
        'summary.completedCount',
        'messages.noReason',
        'areas.INTERNAL_CONTROL',
        'fields.requirement',
        'requirements.WITHDRAWAL',
        'accountStatuses.ACTIVE',
        'statuses.CURRENT'
      ]) {
        expect(english[key]).toBeTruthy();
      }
      expect(english['statuses.CURRENT']).toBe('In progress');
    });

    it.each(Object.keys(catalogs))('%s has the same acquisition keys and placeholders as English', (language) => {
      const translated = flatten(catalogs[language].acquisition);

      expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
      for (const [
        key,
        value
      ] of Object.entries(english)) {
        expect(translated[key].trim()).not.toBe('');
        expect(placeholders(translated[key])).toEqual(placeholders(value));
      }
    });

    it('translates the Spanish catalogs', () => {
      expect(esMx.acquisition.statuses.CURRENT).toBe('En curso');
      expect(esCl.acquisition.requirements.DEPOSIT).toBe('Registrar el primer depósito en la cuenta.');
    });

    it('uses the terms of the specification in Mexican Spanish', () => {
      expect(esMx.acquisition.journeyStages).toEqual({
        ONBOARDING: 'Alta comercial',
        COMPLIANCE: 'Expediente',
        APPROVAL: 'Aprobación / Control interno',
        ACTIVATION: 'Activación',
        DEPOSIT: 'Primer depósito',
        WITHDRAWAL: 'Retiro'
      });
      expect(esMx.acquisition.fileIndex.title).toBe('Índice del expediente');
      expect(esMx.acquisition.actionRequired).toBe('Requiere acción');
    });
  });
});
