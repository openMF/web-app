/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { TreasuryService } from '../treasury/treasury.service';
import { FxBranchActivation, FxDraft, FxRateContext, FxRateRequest } from './foreign-currency.models';
import { ForeignCurrencyService, FxRevisionQuery } from './foreign-currency.service';
import { FX_REFRESH_MS, FxRatesComponent } from './fx-rates.component';
import { FxRateReviewData } from './fx-rate-review-dialog.component';

const TODAY = '2027-01-01';
const OPERATOR = 4;
const READ = 'READ_BASE_TELLER_FX_RATE';
const CREATE = 'CREATE_BASE_TELLER_FX_RATE';
const PUBLISH = 'PUBLISH_BASE_TELLER_FX_RATE';
const BRANCHES = [
  { id: 2, name: 'Matriz' },
  { id: 3, name: 'Silao' }
];
const domainError = (code: string) => ({
  status: 403,
  error: JSON.stringify({
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: `error.msg.base.teller.fx.${code}`, defaultUserMessage: 'SQL secret' }]
  })
});

describe('FxRatesComponent', () => {
  /** What the backend holds, newest first. */
  let revisions: FxDraft[];
  let activations: Record<number, Partial<FxBranchActivation>>;
  let context: Partial<FxRateContext>;
  let permissions: string[];
  let confirm: boolean;
  let reviewed: FxRateReviewData[];
  let nextId: number;
  let api: Record<string, jest.Mock>;
  let fixture: ComponentFixture<FxRatesComponent>;
  let page: FxRatesComponent;

  function revision(officeId: number, values: Partial<FxDraft> = {}): FxDraft {
    const version =
      1 +
      revisions.filter((r) => r.officeId === officeId && r.effectiveDate === (values.effectiveDate ?? TODAY)).length;
    return {
      id: nextId++,
      officeId,
      officeName: BRANCHES.find(({ id }) => id === officeId)!.name,
      effectiveDate: TODAY,
      baseCurrency: 'USD',
      quoteCurrency: 'MXN',
      dailyBaseRate: '18.10',
      buyPoints: '-0.45',
      sellPoints: '0.35',
      purchaseRate: '17.65',
      saleRate: '18.45',
      version,
      status: 'PUBLISHED',
      createdBy: OPERATOR,
      createdAt: `${TODAY}T08:00:00Z`,
      ...values
    };
  }
  const store = (officeId: number, values: Partial<FxDraft> = {}) => revisions.unshift(revision(officeId, values));
  function accept(request: FxRateRequest, status: FxDraft['status']) {
    request.branches.forEach(({ officeId, buyPoints, sellPoints }) =>
      store(officeId, { dailyBaseRate: request.dailyBaseRate, buyPoints, sellPoints, status })
    );
  }

  beforeEach(() => {
    nextId = 1;
    revisions = [];
    activations = {};
    context = {};
    permissions = [
      READ,
      CREATE,
      PUBLISH
    ];
    confirm = true;
    reviewed = [];
    api = {
      getAdminContext: jest.fn(() =>
        of({
          operatorId: OPERATOR,
          businessDate: TODAY,
          branches: BRANCHES,
          currencies: [
            { code: 'MXN', name: 'Peso', decimalPlaces: 2 },
            { code: 'USD', name: 'Dollar', decimalPlaces: 2 }
          ],
          nationalCurrency: 'MXN',
          rateConvention: 'MXN_PER_USD',
          pointsConvention: 'SIGNED_ADDITIVE',
          rateDisplayDecimals: 4,
          capabilities: {
            publicationEnabled: true,
            executionEnabled: false,
            checksSupported: false,
            vouchersSupported: false,
            blockers: []
          },
          branchActivations: BRANCHES.map(({ id, name }) => {
            const publishedRevision = revisions.find((r) => r.officeId === id && r.status === 'PUBLISHED');
            return {
              officeId: id,
              officeName: name,
              effectiveDate: TODAY,
              status: 'NO_PUBLISHED_RATE',
              activeSessions: 0,
              sessionsPendingRestart: 0,
              restartRequired: false,
              ...(publishedRevision?.effectiveDate === TODAY ? { publishedRevision, status: 'NO_ACTIVE_SESSION' } : {}),
              ...activations[id]
            };
          }),
          ...context
        })
      ),
      getRateRevisions: jest.fn(({ effectiveDate, status, officeId, offset = 0, limit = 100 }: FxRevisionQuery) =>
        of(
          revisions
            .filter((r) => !effectiveDate || r.effectiveDate === effectiveDate)
            .filter((r) => !status || r.status === status)
            .filter((r) => !officeId || r.officeId === officeId)
            .slice(offset, offset + limit)
        )
      ),
      getRateDraft: jest.fn((id: number) => of(revisions.find((r) => r.id === id))),
      getRateAudit: jest.fn(() => of([])),
      previewRateDraft: jest.fn((request: FxRateRequest) =>
        of({
          ...request,
          previewToken: 'token-' + api.previewRateDraft.mock.calls.length,
          changes: request.branches.map((proposed) => ({
            branch: BRANCHES.find(({ id }) => id === proposed.officeId),
            proposed,
            purchaseRate: '17.8',
            saleRate: '18.6'
          }))
        })
      ),
      createRateDraft: jest.fn((request: FxRateRequest) => {
        accept(request, 'DRAFT');
        return of([]);
      }),
      publishRates: jest.fn((request: FxRateRequest) => {
        accept(request, 'PUBLISHED');
        return of({ status: 'PUBLISHED', revisions: [], branchActivations: [] });
      }),
      getRequestResult: jest.fn(() => of({ processingResult: 'Awaiting Approval' }))
    };
    TestBed.configureTestingModule({
      imports: [
        FxRatesComponent,
        MatNativeDateModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ForeignCurrencyService, useValue: api },
        { provide: TreasuryService, useValue: { getUserName: () => NEVER } },
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => ({ permissions, userId: OPERATOR }),
            isAuthenticated$: of(true)
          }
        }
      ]
    });
    TestBed.inject(TranslateService).use('en-US');
  });

  afterEach(() => {
    jest.useRealTimers();
    fixture?.destroy();
  });

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  async function open() {
    fixture = TestBed.createComponent(FxRatesComponent);
    page = fixture.componentInstance;
    jest.spyOn(fixture.debugElement.injector.get(MatDialog), 'open').mockImplementation(((_: unknown, config: any) => {
      if (config.data) reviewed.push(config.data);
      return { afterClosed: () => of(confirm) };
    }) as never);
    fixture.detectChanges();
    await settle();
  }
  const row = (id: number) => page.rows.find(({ branch }) => branch.id === id)!;
  const cells = (id: number) =>
    Array.from(fixture.nativeElement.querySelectorAll(`tr[data-branch="${id}"] td`) as NodeListOf<HTMLElement>).map(
      (cell) => cell.textContent!.replace(/\s+/g, ' ').trim()
    );
  function type(id: number, buyPoints: string, sellPoints: string) {
    row(id).buyPoints.setValue(buyPoints);
    row(id).sellPoints.setValue(sellPoints);
    page.edit(row(id));
  }
  const text = () => fixture.nativeElement.textContent as string;
  const sent = (call = 0) => api.publishRates.mock.calls[call][0] as FxRateRequest;

  describe('values', () => {
    it('calculates 17.8000 and 18.6000 for the selected branch and keeps the published rate of the other', async () => {
      store(3);
      await open();
      page.dailyBaseRate.setValue('18.2500');
      type(2, '-0.4500', '+0.3500');
      fixture.detectChanges();
      expect(cells(2)).toEqual(
        expect.arrayContaining([
          '17.8000',
          '18.6000'
        ])
      );
      expect(cells(3)).toEqual(
        expect.arrayContaining([
          '17.6500',
          '18.4500'
        ])
      );
    });

    it('starts a new day from the points and the rate that were published last', async () => {
      store(2, { effectiveDate: '2026-12-29', dailyBaseRate: '18.05' });
      store(2, { effectiveDate: '2026-12-30', dailyBaseRate: '18.19', buyPoints: '-0.48', sellPoints: '0.38' });
      await open();
      expect(page.dailyBaseRate.value).toBe('');
      expect(page.previousRate?.dailyBaseRate).toBe('18.19');
      expect(row(2).buyPoints.value).toBe('-0.4800');
      expect(row(2).sellPoints.value).toBe('+0.3800');
      expect(row(2).version).toBe(0);
      expect(row(2).published).toBeUndefined();
      expect(row(3).buyPoints.value).toBe('');
      expect(page.hasUnsavedChanges()).toBe(false);
    });

    it('compares a new daily rate with the one in force', async () => {
      store(2, { effectiveDate: '2026-12-30', dailyBaseRate: '18.19' });
      store(2, { dailyBaseRate: '18.25' });
      await open();
      expect(page.previousRate?.dailyBaseRate).toBe('18.19');
      page.dailyBaseRate.setValue('18.40');
      expect(page.previousRate?.dailyBaseRate).toBe('18.25');
    });

    it('finds the last published rate of a branch that is not among the newest revisions', async () => {
      store(3, { effectiveDate: '2026-06-01', dailyBaseRate: '17.11' });
      for (let i = 0; i < 100; i++) store(2, { effectiveDate: '2026-12-30' });
      await open();
      expect(row(3).earlier?.dailyBaseRate).toBe('17.11');
    });

    it('reads every page of a day with more than 100 revisions', async () => {
      store(3, { dailyBaseRate: '17.50' });
      for (let i = 0; i < 120; i++) store(2);
      await open();
      expect(row(3).latest?.dailyBaseRate).toBe('17.50');
      expect(row(2).version).toBe(120);
    });

    it('warns about a purchase rate above the sale rate without refusing it', async () => {
      await open();
      page.dailyBaseRate.setValue('18.25');
      type(2, '0.45', '-0.35');
      fixture.detectChanges();
      expect(cells(2).join()).toContain('fx.rates.inverted');
      await page.review(true);
      expect(api.publishRates).toHaveBeenCalledTimes(1);
    });
  });

  describe('review and publication', () => {
    beforeEach(async () => {
      store(3);
      await open();
      page.dailyBaseRate.setValue('18.2500');
      type(2, '-0.4500', '+0.3500');
    });

    it('publishes only the selected branch, with the numbers and the token that were reviewed', async () => {
      await page.review(true);
      await settle();
      expect(sent()).toEqual({
        effectiveDate: TODAY,
        baseCurrency: 'USD',
        quoteCurrency: 'MXN',
        dailyBaseRate: '18.2500',
        branches: [{ officeId: 2, expectedVersion: 0, buyPoints: '-0.4500', sellPoints: '0.3500' }],
        previewToken: 'token-1'
      });
      expect(reviewed[0].publish).toBe(true);
      expect(page.outcome?.kind).toBe('PUBLISHED');
      expect(text()).toContain('fx.rates.outcome.PUBLISHED.title');
      expect(row(2).selected).toBe(false);
      expect(row(2).version).toBe(1);
      expect(page.hasUnsavedChanges()).toBe(false);
    });

    it('publishes several branches in one request', async () => {
      page.toggleAll(true);
      await page.review(true);
      expect(
        sent().branches.map(({ officeId, expectedVersion }) => [
          officeId,
          expectedVersion
        ])
      ).toEqual([
        [
          2,
          0
        ],
        [
          3,
          1
        ]
      ]);
    });

    it('sends nothing and keeps every value when the user cancels, and then needs a new token', async () => {
      confirm = false;
      await page.review(true);
      expect(api.publishRates).not.toHaveBeenCalled();
      expect(row(2).buyPoints.value).toBe('-0.4500');
      expect(row(2).selected).toBe(true);
      confirm = true;
      type(2, '-0.50', '+0.40');
      await page.review(true);
      expect(sent().previewToken).toBe('token-2');
      expect(sent().branches[0].buyPoints).toBe('-0.50');
    });

    it('ignores a second click while the first request is on its way', async () => {
      const answer = new Subject();
      api.publishRates.mockReturnValue(answer);
      const first = page.review(true);
      await settle();
      expect(page.phase).toBe('saving');
      expect(page.hasUnsavedChanges()).toBe(true);
      await page.review(true);
      await page.review(false);
      // Both stay focusable, or the focus could not come back from the dialog.
      const actions = fixture.nativeElement.querySelectorAll('.fx-header-actions [aria-disabled="true"]');
      expect(Array.from(actions as NodeListOf<HTMLButtonElement>).map(({ disabled }) => disabled)).toEqual([
        false,
        false
      ]);
      actions[1].click();
      api.getAdminContext.mockClear();
      await page.refreshStatus();
      expect(api.getAdminContext).not.toHaveBeenCalled();
      expect(api.previewRateDraft).toHaveBeenCalledTimes(1);
      answer.next({ status: 'PUBLISHED', revisions: [], branchActivations: [] });
      await first;
      expect(api.publishRates).toHaveBeenCalledTimes(1);
      expect(api.createRateDraft).not.toHaveBeenCalled();
    });

    it('saves a draft without calling it published', async () => {
      await page.review(false);
      await settle();
      expect(reviewed[0].publish).toBe(false);
      expect(api.publishRates).not.toHaveBeenCalled();
      expect(page.outcome?.kind).toBe('DRAFT');
      expect(row(2).published).toBeUndefined();
      expect(text()).not.toContain('fx.rates.outcome.PUBLISHED');
    });

    it('keeps the edits of a branch that was not published', async () => {
      type(3, '-0.60', '+0.50');
      page.toggle(row(3), false);
      await page.review(true);
      expect(sent().branches).toHaveLength(1);
      expect(row(3).buyPoints.value).toBe('-0.60');
      expect(row(3).selected).toBe(false);
      expect(page.hasUnsavedChanges()).toBe(true);
    });

    it('shows a refused publication as rejected, with its reason and no server text', async () => {
      api.publishRates.mockReturnValue(throwError(() => domainError('publication.date.unsupported')));
      await page.review(true);
      await settle();
      expect(page.outcome).toMatchObject({ kind: 'REJECTED', reason: 'fx.rates.errors.date' });
      expect(fixture.nativeElement.querySelector('[data-outcome="REJECTED"]').getAttribute('role')).toBe('alert');
      expect(text()).not.toContain('SQL secret');
      expect(row(2).buyPoints.value).toBe('-0.4500');
    });

    it('keeps the success of a publication whose new values cannot be read', async () => {
      const read = api.getAdminContext.getMockImplementation()!;
      api.publishRates.mockImplementation(() => {
        api.getAdminContext.mockReturnValue(throwError(() => ({ status: 500 })));
        return of({ status: 'PUBLISHED', revisions: [], branchActivations: [] });
      });
      await page.review(true);
      await settle();
      expect(page.outcome?.kind).toBe('PUBLISHED');
      expect(page.error).toBe('fx.rates.errors.refresh');
      expect(text()).toContain('fx.rates.session.UNAVAILABLE');
      api.getAdminContext.mockImplementation(read);
    });
  });

  describe('lost connection', () => {
    beforeEach(async () => {
      await open();
      page.dailyBaseRate.setValue('18.25');
      type(2, '-0.45', '+0.35');
    });

    it('reports the publication once the server shows exactly what was sent', async () => {
      api.publishRates.mockImplementation((request: FxRateRequest) => {
        accept(request, 'PUBLISHED');
        return throwError(() => ({ name: 'TimeoutError' }));
      });
      await page.review(true);
      expect(page.outcome?.kind).toBe('PUBLISHED');
      expect(row(2).selected).toBe(false);
      expect(api.publishRates).toHaveBeenCalledTimes(1);
    });

    it('stays undecided otherwise, and never takes the publication of somebody else for its own', async () => {
      api.publishRates.mockImplementation(() => {
        store(2, { createdBy: 99, dailyBaseRate: '18.25' });
        return throwError(() => ({ status: 0 }));
      });
      await page.review(true);
      await settle();
      expect(page.outcome?.kind).toBe('UNKNOWN');
      expect(row(2).buyPoints.value).toBe('-0.45');
      expect(page.stale(row(2))).toBe(true);
      await page.review(true);
      expect(page.error).toBe('fx.rates.errors.changed');
      expect(api.publishRates).toHaveBeenCalledTimes(1);
    });

    it('does not take an older publication with the same values for the lost one', async () => {
      store(2, { dailyBaseRate: '18.25' });
      await page.reload();
      type(2, '-0.45', '+0.35');
      api.publishRates.mockReturnValue(throwError(() => ({ status: 0 })));
      await page.review(true);
      expect(page.outcome?.kind).toBe('UNKNOWN');
      expect(row(2).selected).toBe(true);
    });

    it('can send the same values again when nothing was saved', async () => {
      api.publishRates.mockReturnValueOnce(throwError(() => ({ status: 503 })));
      await page.review(true);
      expect(page.outcome?.kind).toBe('UNKNOWN');
      await page.review(true);
      expect(sent(1).branches[0].expectedVersion).toBe(0);
      expect(page.outcome?.kind).toBe('PUBLISHED');
    });
  });

  describe('maker-checker', () => {
    beforeEach(async () => {
      await open();
      api.publishRates.mockReturnValue(
        of({ status: 'PENDING_APPROVAL', commandId: 54, revisions: [], branchActivations: [] })
      );
      page.dailyBaseRate.setValue('18.25');
      type(2, '-0.45', '+0.35');
    });

    it('does not report a pending request as published, and does so after the approval', async () => {
      await page.review(true);
      await settle();
      expect(page.outcome).toMatchObject({ kind: 'PENDING', commandId: 54 });
      expect(page.publishedCount).toBe(0);
      expect(row(2).selected).toBe(false);
      page.clearMessages();
      expect(page.outcome?.kind).toBe('PENDING');
      // Without permission to read audits, the published revision itself is the answer.
      accept(sent(), 'PUBLISHED');
      await page.refreshStatus();
      expect(page.outcome?.kind).toBe('PUBLISHED');
      expect(api.getRequestResult).not.toHaveBeenCalled();
    });

    it('shows a rejection to users who may read it', async () => {
      permissions.push('READ_AUDIT');
      await page.review(true);
      expect(page.outcome?.kind).toBe('PENDING');
      api.getRequestResult.mockReturnValue(of({ processingResult: 'Rejected' }));
      await page.refreshStatus();
      expect(api.getRequestResult).toHaveBeenLastCalledWith(54);
      expect(page.outcome).toMatchObject({ kind: 'REJECTED', reason: 'fx.rates.errors.requestRejected' });
      expect(page.publishedCount).toBe(0);
    });
  });

  describe('validation', () => {
    beforeEach(open);

    it.each([
      [
        'no daily rate',
        '',
        '-0.45',
        'fx.rates.errors.baseRate'
      ],
      [
        'a daily rate of zero',
        '0',
        '-0.45',
        'fx.rates.errors.baseRate'
      ],
      [
        'too many decimals',
        '18.2500000000001',
        '-0.45',
        'fx.rates.errors.baseRate'
      ],
      [
        'points that are no number',
        '18.25',
        '0,45',
        'fx.rates.errors.points'
      ],
      [
        'points that leave no positive rate',
        '18.25',
        '-18.25',
        'fx.rates.errors.effectiveRate'
      ]
    ])('refuses %s before any request', async (_name, rate, points, error) => {
      page.dailyBaseRate.setValue(rate);
      type(2, points, '0.35');
      await page.review(true);
      expect(page.error).toBe(error);
      expect(api.previewRateDraft).not.toHaveBeenCalled();
    });

    it('needs a selected branch', async () => {
      page.dailyBaseRate.setValue('18.25');
      await page.review(true);
      await settle();
      expect(page.error).toBe('fx.rates.errors.noBranch');
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('fx.rates.errors.noBranch');
    });
  });

  describe('changes of other users', () => {
    beforeEach(async () => {
      store(2);
      store(3);
      await open();
    });

    it('refreshes sessions without touching the edits, and marks the branch that moved on', async () => {
      page.dailyBaseRate.setValue('18.40');
      type(2, '-0.50', '+0.40');
      store(2, { buyPoints: '-0.60', createdBy: 99 });
      store(3, { buyPoints: '-0.70', createdBy: 99 });
      activations[3] = { status: 'RESTART_PENDING', activeSessions: 2, sessionsPendingRestart: 1 };
      await page.refreshStatus();
      await settle();
      expect(page.dailyBaseRate.value).toBe('18.40');
      expect(row(2).buyPoints.value).toBe('-0.50');
      expect(row(2).version).toBe(1);
      expect(cells(2).join()).toContain('fx.rates.changed');
      expect(row(3).buyPoints.value).toBe('-0.7000');
      expect(row(3).version).toBe(2);
      expect(cells(3).join()).toContain('fx.rates.session.RESTART_PENDING');
      await page.review(true);
      expect(page.error).toBe('fx.rates.errors.changed');
      page.useLatest(row(2));
      expect(row(2).buyPoints.value).toBe('-0.6000');
      expect(page.stale(row(2))).toBe(false);
    });

    it('keeps the daily rate that the edited branch was calculated with, until its latest values are wanted', async () => {
      type(2, '-0.55', '+0.45');
      fixture.detectChanges();
      expect(cells(2)).toContain('17.5500');
      store(2, { dailyBaseRate: '18.31', buyPoints: '-0.30', createdBy: 99 });
      await page.refreshStatus();
      await settle();
      expect(page.dailyBaseRate.value).toBe('18.1000');
      expect(cells(2)).toContain('17.5500');
      page.useLatest(row(2));
      expect(page.dailyBaseRate.value).toBe('18.3100');
      expect(page.hasUnsavedChanges()).toBe(false);
    });

    it('keeps a daily rate that the user typed when one branch takes its latest values', async () => {
      page.dailyBaseRate.setValue('18.40');
      page.dailyBaseRate.markAsDirty();
      type(2, '-0.55', '+0.45');
      store(2, { dailyBaseRate: '18.31', createdBy: 99 });
      await page.refreshStatus();
      page.useLatest(row(2));
      expect(page.dailyBaseRate.value).toBe('18.40');
    });

    it('marks the branch after the server refused a stale review', async () => {
      type(2, '-0.50', '+0.40');
      store(2, { status: 'DRAFT', createdBy: 99 });
      api.previewRateDraft.mockReturnValue(throwError(() => domainError('version.conflict')));
      await page.review(true);
      expect(page.error).toBe('fx.rates.errors.changed');
      expect(page.stale(row(2))).toBe(true);
      expect(row(2).buyPoints.value).toBe('-0.50');
    });

    it('never shows an old session status as current when it cannot be read', async () => {
      activations[2] = { status: 'SYNCHRONIZED', activeSessions: 1 };
      await page.refreshStatus();
      await settle();
      expect(cells(2).join()).toContain('fx.rates.session.SYNCHRONIZED');
      api.getAdminContext.mockReturnValue(throwError(() => ({ status: 0 })));
      await page.refreshStatus();
      await settle();
      expect(cells(2).join()).toContain('fx.rates.session.UNAVAILABLE');
      expect(page.checkedAt).toBeUndefined();
    });
  });

  it('refreshes on its own every minute, and stops with the page', async () => {
    jest.useFakeTimers();
    fixture = TestBed.createComponent(FxRatesComponent);
    page = fixture.componentInstance;
    await page.reload();
    api.getAdminContext.mockClear();
    await jest.advanceTimersByTimeAsync(FX_REFRESH_MS);
    expect(api.getAdminContext).toHaveBeenCalledTimes(1);
    fixture.destroy();
    await jest.advanceTimersByTimeAsync(FX_REFRESH_MS);
    expect(api.getAdminContext).toHaveBeenCalledTimes(1);
  });

  describe('dates', () => {
    it('opens a past date as a read-only record of that day', async () => {
      store(2, { effectiveDate: '2026-12-30', dailyBaseRate: '18.19', purchaseRate: '17.74', saleRate: '18.54' });
      await open();
      // The calendar hands over a local day, which must not move to another one in any time zone.
      await page.selectDate(new Date(2026, 11, 30));
      await settle();
      expect(api.getRateRevisions).toHaveBeenCalledWith({ effectiveDate: '2026-12-30', offset: 0 });
      expect(page.canCreate || page.canPublish).toBe(false);
      expect(fixture.nativeElement.querySelector('.fx-branch-table input')).toBeNull();
      expect(cells(2)).toEqual(
        expect.arrayContaining([
          '17.7400',
          '18.5400'
        ])
      );
      expect(text()).toContain('fx.rates.notice.pastDate');
      await page.review(true);
      expect(api.previewRateDraft).not.toHaveBeenCalled();
    });

    it('asks before another date replaces unsaved values', async () => {
      await open();
      page.dailyBaseRate.setValue('18.25');
      confirm = false;
      await page.selectDate(new Date(2026, 11, 30));
      expect(page.effectiveDate).toBe(TODAY);
      expect(page.dailyBaseRate.value).toBe('18.25');
    });

    it('follows the business date of the server when nobody is editing', async () => {
      await open();
      context.businessDate = '2027-01-02';
      await page.refreshStatus();
      await settle();
      expect(page.effectiveDate).toBe('2027-01-02');
      expect(page.canPublish).toBe(true);
    });
  });

  describe('permissions', () => {
    const buttons = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.fx-header-actions button') as NodeListOf<HTMLElement>).map(
        (button) => button.textContent!.trim()
      );

    it('offers no publication to a user who may only create', async () => {
      permissions = [
        READ,
        CREATE
      ];
      await open();
      expect(buttons()).toEqual([
        'fx.rates.discard',
        'fx.rates.saveDraft'
      ]);
      type(2, '-0.45', '0.35');
      await page.review(true);
      expect(api.previewRateDraft).not.toHaveBeenCalled();
    });

    it('lets a user who may only publish release the unchanged draft of somebody else', async () => {
      permissions = [
        READ,
        PUBLISH
      ];
      store(3);
      store(2, { status: 'DRAFT', dailyBaseRate: '18.25', createdBy: 6 });
      await open();
      expect(buttons()).toEqual([
        'fx.rates.discard',
        'fx.rates.publish'
      ]);
      expect(fixture.nativeElement.querySelector('.fx-branch-table input[matInput]')).toBeNull();
      page.toggleAll(true);
      expect(page.selectedRows.map(({ branch }) => branch.id)).toEqual([2]);
      expect(page.hasUnsavedChanges()).toBe(false);
      await page.review(true);
      expect(sent()).toMatchObject({
        dailyBaseRate: '18.2500',
        branches: [{ officeId: 2, expectedVersion: 1, buyPoints: '-0.4500', sellPoints: '0.3500' }]
      });
    });

    it('shows a reader the rates and nothing to change them with', async () => {
      permissions = [
        READ,
        'ALL_FUNCTIONS_READ'
      ];
      store(2);
      await open();
      expect(buttons()).toEqual([]);
      expect(fixture.nativeElement.querySelector('.fx-branch-table input')).toBeNull();
      expect(cells(2)).toContain('17.6500');
      expect(text()).toContain('fx.rates.notice.readOnly');
    });
  });

  describe('without publication', () => {
    const capabilities = {
      publicationEnabled: false,
      executionEnabled: false,
      checksSupported: false,
      vouchersSupported: false,
      blockers: ['NATIONAL_CURRENCY_NOT_VERIFIED']
    };

    it('still saves drafts with an older plugin, and shows no calculated rate or session', async () => {
      context = {
        capabilities,
        nationalCurrency: undefined,
        rateDisplayDecimals: undefined,
        branchActivations: undefined,
        currencies: [
          { code: 'EUR', name: 'Euro', decimalPlaces: 2 },
          { code: 'USD', name: 'Dollar', decimalPlaces: 2 }
        ]
      };
      await open();
      expect(text()).toContain('fx.rates.notice.plugin');
      expect(page.columns).not.toContain('purchaseRate');
      expect(page.columns).not.toContain('activation');
      expect(page.canPublish).toBe(false);
      page.dailyBaseRate.setValue('0.92');
      type(2, '1', '2');
      await page.review(false);
      expect(api.createRateDraft.mock.calls[0][0].quoteCurrency).toBe('EUR');
    });

    it('tells which currencies are missing in a tenant that has not enabled them', async () => {
      context = { capabilities, nationalCurrency: undefined, branchActivations: [] };
      await open();
      expect(text()).toContain('fx.rates.notice.currencies');
      expect(page.canPublish).toBe(false);
      // With no currency to quote the dollar in, the server could only refuse the draft.
      context.currencies = [{ code: 'USD', name: 'Dollar', decimalPlaces: 2 }];
      await page.reload();
      page.dailyBaseRate.setValue('18.25');
      type(2, '-0.45', '0.35');
      await page.review(false);
      expect(page.error).toBe('fx.rates.errors.currencyDisabled');
      expect(api.previewRateDraft).not.toHaveBeenCalled();
    });
  });
});
