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
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { TreasuryService } from '../treasury/treasury.service';
import { FxDraft } from './foreign-currency.models';
import { ForeignCurrencyService } from './foreign-currency.service';
import { FX_HISTORY_PAGE_SIZE, FxRateHistoryComponent } from './fx-rate-history.component';

const revision = (id: number, values: Partial<FxDraft> = {}): FxDraft => ({
  id,
  officeId: 2,
  officeName: 'Matriz',
  effectiveDate: '2027-01-01',
  baseCurrency: 'USD',
  quoteCurrency: 'MXN',
  dailyBaseRate: '18.25',
  buyPoints: '-0.45',
  sellPoints: '0.35',
  purchaseRate: '17.8',
  saleRate: '18.6',
  version: id,
  status: 'PUBLISHED',
  createdBy: 4,
  createdAt: '2027-01-01T08:00:00Z',
  publishedBy: 7,
  publishedAt: '2027-01-01T08:30:00Z',
  ...(id > 1 ? { previousRevisionId: id - 1 } : {}),
  ...values
});

describe('FxRateHistoryComponent', () => {
  let api: Record<string, jest.Mock>;
  let fixture: ComponentFixture<FxRateHistoryComponent>;
  let history: FxRateHistoryComponent;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    api = {
      getRateRevisions: jest.fn(({ offset, limit }) =>
        of(
          Array.from({ length: 30 }, (_, index) => revision(30 - index, { dailyBaseRate: '18.' + (30 - index) })).slice(
            offset,
            offset + limit
          )
        )
      ),
      getRateDraft: jest.fn((id: number) => of(revision(id))),
      getRateAudit: jest.fn(() =>
        of([
          {
            id: 1,
            draftId: 1,
            operatorId: 6,
            action: 'DRAFT_CONFIRMED',
            recordedAt: '2027-01-01T08:30:00Z',
            proposed: revision(1)
          },
          {
            id: 2,
            draftId: 2,
            operatorId: 7,
            action: 'PUBLISHED',
            recordedAt: '2027-01-01T08:30:00Z',
            previous: revision(1),
            proposed: revision(2, { buyPoints: '-0.50', purchaseRate: '17.75' })
          }
        ])
      )
    };
    TestBed.configureTestingModule({
      imports: [
        FxRateHistoryComponent,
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
          useValue: { getCredentials: () => ({ permissions: [] as string[], userId: 7 }), isAuthenticated$: of(true) }
        }
      ]
    });
    fixture = TestBed.createComponent(FxRateHistoryComponent);
    history = fixture.componentInstance;
    fixture.componentRef.setInput('branches', [{ id: 2, name: 'Matriz' }]);
    fixture.componentRef.setInput('decimals', 4);
    fixture.componentRef.setInput('effectiveDate', '2027-01-01');
    fixture.detectChanges();
    await settle();
  });

  it('lists revisions with their rates, their previous revision and who published them', () => {
    const first = (fixture.nativeElement.querySelector('tbody tr') as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(first).toContain('Matriz');
    expect(first).toContain('18.3000');
    expect(first).toContain('-0.4500 / +0.3500');
    expect(first).toContain('17.8000 / 18.6000');
    expect(history.rows[0].previous?.id).toBe(29);
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(FX_HISTORY_PAGE_SIZE);
    expect(fixture.nativeElement.querySelector('table input')).toBeNull();
  });

  it('pages through the history and knows the last page', async () => {
    expect(history.more).toBe(true);
    await history.nextPage();
    expect(history.rows).toHaveLength(10);
    expect(history.more).toBe(false);
    await history.previousPage();
    expect(history.offset).toBe(0);
  });

  it('reads a previous revision that the page does not include', async () => {
    api.getRateRevisions.mockReturnValue(of([revision(9, { previousRevisionId: 3 })]));
    await history.load();
    expect(api.getRateDraft).toHaveBeenCalledWith(3);
    expect(history.rows[0].previous?.id).toBe(3);
  });

  it('filters by branch, status and the selected date', async () => {
    history.filters.setValue({ officeId: 2, status: 'PUBLISHED', allDates: false });
    await settle();
    expect(api.getRateRevisions).toHaveBeenLastCalledWith({
      offset: 0,
      limit: FX_HISTORY_PAGE_SIZE + 1,
      officeId: 2,
      status: 'PUBLISHED',
      effectiveDate: '2027-01-01'
    });
  });

  it('shows what changed in each revision, newest first', async () => {
    await history.inspect(revision(2));
    await settle();
    const entries = Array.from(fixture.nativeElement.querySelectorAll('.fx-audit-entry') as NodeListOf<HTMLElement>);
    expect(entries).toHaveLength(2);
    const latest = entries[0].textContent!.replace(/\s+/g, ' ');
    expect(latest).toContain('fx.buyPoints: -0.4500 → -0.5000');
    expect(latest).toContain('fx.rates.purchaseRate: 17.8000 → 17.7500');
    expect(latest).not.toContain('fx.sellPoints');
  });

  it('shows only the answer to the newest question', async () => {
    const slow = new Subject<FxDraft[]>();
    api.getRateRevisions.mockReturnValueOnce(slow);
    const first = history.load();
    api.getRateRevisions.mockReturnValueOnce(of([revision(5)]));
    await history.load();
    slow.next([revision(1)]);
    await first;
    expect(history.rows.map((row) => row.revision.id)).toEqual([5]);
  });

  it('explains a failed read without server text', async () => {
    api.getRateRevisions.mockReturnValue(throwError(() => ({ status: 500, error: 'SQL secret' })));
    await history.load();
    await settle();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('fx.unavailable');
    expect(fixture.nativeElement.textContent).not.toContain('SQL secret');
  });
});
