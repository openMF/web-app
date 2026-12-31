/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Subject, filter, forkJoin, fromEvent, interval, map, merge, of, switchMap } from 'rxjs';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { CreditOriginationFileIndexComponent } from 'app/loans/loans-view/credit-origination-status/credit-origination-file-index.component';
import {
  CUSTOMER_PROFILE_LABELS,
  loanStatusLabel,
  sourceStatusLabel
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { isCreditCustomerProfile } from 'app/loans/models/credit-origination-board.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  Failure,
  Loaded,
  OperationsDataService,
  REFRESH_INTERVAL_MS
} from '../operations-dashboard/operations-data.service';
import { PanelHistory, PanelTransition, isHumanDecision } from '../operations-dashboard/operations-task.model';
import { CreditFileRetentionComponent } from './credit-file-retention.component';
import { RegulatoryFile, validFileKey } from './regulatory-file.model';
import { applicationTypeLabel, eventLabel, fileBadge, shownName } from './regulatory-labels';

type LoadState = 'loading' | 'ready' | Failure;

/**
 * One credit file (WEB-1841). Opening this page reads its regulatory state and its timeline, which is not logged. The
 * index of documents is read only when the user opens it, because the backend records that consultation.
 */
@Component({
  selector: 'mifosx-credit-file-detail',
  templateUrl: './credit-file-detail.component.html',
  styleUrls: [
    './regulatory-shared.scss',
    './credit-file-detail.component.scss'
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CreditFileRetentionComponent,
    CreditOriginationFileIndexComponent,
    DatetimeFormatPipe,
    MatIcon,
    MatProgressSpinner
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditFileDetailComponent {
  private readonly data = inject(OperationsDataService);
  private readonly document = inject(DOCUMENT);
  private readonly fileKey = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('fileKey') ?? '')),
    { requireSync: true }
  );

  protected readonly fileBadge = fileBadge;
  protected readonly shownName = shownName;
  protected readonly loanStatusLabel = loanStatusLabel;
  protected readonly sourceStatusLabel = sourceStatusLabel;
  protected readonly applicationTypeLabel = applicationTypeLabel;
  protected readonly isHumanDecision = isHumanDecision;

  private readonly scopeChange = toSignal(this.data.scopeChanges());
  /** The file, user, tenant and business date on this page. Any other combination is another page. */
  protected readonly view = computed(() => {
    this.scopeChange();
    return JSON.stringify([
      this.fileKey(),
      this.data.scope()
    ]);
  });

  readonly file = signal<RegulatoryFile | null>(null);
  readonly state = signal<LoadState>('loading');
  readonly history = signal<PanelHistory | null>(null);
  readonly historyState = signal<LoadState>('loading');

  protected readonly today = computed(() => {
    // Read the file too, so that a refresh after midnight moves the date with the figures.
    this.file();
    return this.data.today();
  });
  protected readonly profileLabel = computed(() => {
    const profile = this.file()?.customerProfile;
    return isCreditCustomerProfile(profile) ? CUSTOMER_PROFILE_LABELS[profile] : null;
  });
  protected readonly indexTarget = computed(() => {
    const file = this.file();
    return file
      ? { creditApplicationId: file.loanId, applicationId: file.applicationId, fileIndexSummary: file.fileIndex }
      : null;
  });
  /** The existing customer file, only for a user who may open it. */
  protected readonly customerFile = computed(() => {
    const file = this.file();
    return file ? this.data.fileRoute(file) : null;
  });
  protected readonly timeline = computed(() => [...(this.history()?.transitions ?? [])].reverse());

  private readonly loads = new Subject<string>();

  constructor() {
    this.loads
      .pipe(
        switchMap((key) => {
          this.state.set('loading');
          this.historyState.set('loading');
          if (!validFileKey(key)) {
            const missing = { state: 'unavailable' } as const;
            return of([
              missing,
              missing
            ] as [
              Loaded<RegulatoryFile>,
              Loaded<PanelHistory>
            ]);
          }
          return forkJoin([
            this.data.regulatoryFile(key),
            this.data.history(key)
          ]);
        }),
        takeUntilDestroyed()
      )
      .subscribe(
        ([
          file,
          history
        ]) => {
          // A failed refresh keeps the last figures, marked as stale. A refusal never does.
          if (file.state === 'ready') this.file.set(file.data);
          else if (file.state !== 'error') this.file.set(null);
          this.state.set(file.state);
          if (history.state === 'ready') this.history.set(history.data);
          else if (history.state !== 'error') this.history.set(null);
          this.historyState.set(history.state);
        }
      );

    effect(() => {
      this.view();
      const key = untracked(this.fileKey);
      this.file.set(null);
      this.history.set(null);
      this.loads.next(key);
    });

    merge(interval(REFRESH_INTERVAL_MS), fromEvent(this.document, 'visibilitychange'))
      .pipe(
        filter(() => !this.document.hidden && this.state() !== 'loading'),
        takeUntilDestroyed()
      )
      .subscribe(() => this.refresh());
  }

  protected refresh(): void {
    this.loads.next(this.fileKey());
  }

  protected eventTitle(event: PanelTransition): string {
    return eventLabel(event.type) ?? event.actionDescription ?? 'creditOrigination.timeline.recordedEvent';
  }

  /** The recorded text of an event, unless the title already says it. */
  protected eventNote(event: PanelTransition): string | null {
    return event.type.startsWith('LOAN_') || !eventLabel(event.type) ? null : event.actionDescription;
  }
}
