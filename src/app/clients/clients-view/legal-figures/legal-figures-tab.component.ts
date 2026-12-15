/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { _ as extract } from '@ngx-translate/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Subject, catchError, map, of, startWith, switchMap, tap, timer } from 'rxjs';
import { LegalFigureDocumentComponent, LegalFigureRolesComponent } from './legal-figure-indicators.component';
import { figureReadError, initials, personTypeLabel } from './legal-figure-labels';
import {
  LegalFigureDetailDrawerComponent,
  LegalFigureDrawerData,
  LegalFigureDrawerResult
} from './legal-figure-detail-drawer.component';
import { RemovalAttempt } from './legal-figure-removal.component';
import { LegalFigureSummaryComponent } from './legal-figure-summary.component';
import {
  FigurePage,
  FigureQuery,
  FigureRoleFilter,
  LEGAL_FIGURE_MAX_OFFSET,
  LEGAL_FIGURE_PAGE_SIZE,
  Template
} from './legal-figures.models';
import { LegalFiguresScope } from './legal-figures-scope';
import { LegalFiguresService } from './legal-figures.service';

interface ListRequest {
  query: FigureQuery;
  debounce?: boolean;
  refresh?: boolean;
}

interface ListResult {
  page: FigurePage | null;
  request: ListRequest;
  error: string | null;
}

interface TemplateState {
  value?: Template;
  error?: string;
}

@Component({
  selector: 'mifosx-legal-figures-tab',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatIconButton,
    MatPaginator,
    MatProgressBar,
    LegalFigureSummaryComponent,
    LegalFigureRolesComponent,
    LegalFigureDocumentComponent
  ],
  templateUrl: './legal-figures-tab.component.html',
  styleUrls: [
    './legal-figures.shared.scss',
    './legal-figures-tab.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFiguresTabComponent {
  private readonly api = inject(LegalFiguresService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  readonly company = inject(LegalFiguresScope);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly requests = new Subject<ListRequest>();
  private readonly templateRetry = new Subject<void>();
  private drawer?: MatDialogRef<LegalFigureDetailDrawerComponent, LegalFigureDrawerResult>;
  private query: FigureQuery = { limit: LEGAL_FIGURE_PAGE_SIZE, offset: 0 };
  private openedHistoricalLink = false;
  private readonly attempts = new Map<number, RemovalAttempt>();

  readonly search = new FormControl('', { nonNullable: true });
  readonly filter = signal<FigureRoleFilter | undefined>(undefined);
  readonly page = signal<FigurePage | null>(null);
  readonly busy = signal(true);
  readonly listError = signal<string | null>(null);
  readonly removalNotice = signal<LegalFigureDrawerResult | null>(null);
  readonly refreshError = extract('errors.legalFigures.refresh');
  readonly empty = extract('labels.legalFigures.empty');
  readonly noMatches = extract('labels.legalFigures.noMatches');
  readonly initials = initials;
  readonly personTypeLabel = personTypeLabel;
  readonly filters = computed<readonly { key: string; count?: number; role?: FigureRoleFilter }[]>(() => {
    const summary = this.company.summary().value;
    return [
      { key: extract('labels.legalFigures.all'), count: summary?.totalActiveFigures, role: undefined },
      { key: 'labels.legalFigures.shareholders', count: summary?.roleCounts.shareholders, role: 'SHAREHOLDER' },
      {
        key: 'labels.legalFigures.beneficialOwners',
        count: summary?.roleCounts.beneficialOwners,
        role: 'BENEFICIAL_OWNER'
      },
      { key: 'labels.legalFigures.legalPower', count: summary?.figuresWithLegalPower, role: 'LEGAL_POWER' },
      { key: 'labels.legalFigures.governance', count: summary?.figuresWithGovernanceRole, role: 'GOVERNANCE' }
    ];
  });
  readonly template = toSignal(
    this.company.scope$.pipe(
      switchMap((scope) =>
        scope?.canRemove
          ? this.templateRetry.pipe(
              startWith(undefined),
              switchMap(() =>
                this.api.template(scope.companyId).pipe(
                  map((value): TemplateState => ({ value })),
                  catchError((error) => of<TemplateState>({ error: figureReadError(error, true) })),
                  startWith<TemplateState>({})
                )
              )
            )
          : of<TemplateState>({})
      )
    ),
    { initialValue: {} as TemplateState }
  );

  constructor() {
    this.company.scope$
      .pipe(
        switchMap((scope) => {
          this.drawer?.close();
          this.attempts.clear();
          this.drawer = undefined;
          this.page.set(null);
          this.listError.set(null);
          this.removalNotice.set(null);
          this.search.setValue('', { emitEvent: false });
          this.filter.set(undefined);
          this.query = { offset: 0, limit: LEGAL_FIGURE_PAGE_SIZE };
          if (!scope) return of(null);
          return this.requests.pipe(
            startWith({ query: this.query }),
            tap(() => {
              this.busy.set(true);
              this.listError.set(null);
            }),
            switchMap((request: ListRequest) =>
              (request.debounce ? timer(250) : of(0)).pipe(
                switchMap(() => this.api.list(scope.companyId, request.query)),
                map((page): ListResult => ({ page, request, error: null })),
                catchError((error) => of({ page: null, request, error: figureReadError(error, true) }))
              )
            )
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (result?.page && result.page.offset && result.page.offset >= result.page.totalFilteredRecords) {
          const lastPage = Math.max(0, Math.ceil(result.page.totalFilteredRecords / result.page.limit) - 1);
          this.load({ offset: lastPage * result.page.limit }, false, result.request.refresh);
          return;
        }
        if (result?.page || !result?.request.refresh) this.page.set(result?.page ?? null);
        this.listError.set(result?.error ?? null);
        this.busy.set(false);
      });

    this.search.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      const q = value.trim();
      if (q !== (this.query.q ?? '')) this.load({ q, offset: 0 }, true);
    });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = Number(params.get('legalFigure'));
      if (!this.openedHistoricalLink && Number.isSafeInteger(id) && id > 0 && this.company.scope()) {
        this.openedHistoricalLink = true;
        this.openDrawer(id, false);
      }
    });

    this.destroyRef.onDestroy(() => this.drawer?.close());
  }

  setFilter(role?: FigureRoleFilter) {
    if (this.filter() === role) return;
    this.filter.set(role);
    this.load({ role, offset: 0 });
  }

  changePage(event: PageEvent) {
    this.load({ offset: event.pageIndex * event.pageSize, limit: event.pageSize });
  }

  paginatorLength(page: FigurePage) {
    return Math.min(page.totalFilteredRecords, (Math.floor(LEGAL_FIGURE_MAX_OFFSET / page.limit) + 1) * page.limit);
  }

  retry() {
    if (this.company.summary().error) this.company.refreshSummary();
    if (this.listError()) this.load({}, false, !!this.page());
    if (this.template().error) this.templateRetry.next();
  }

  openDrawer(figureId: number, startRemoval: boolean) {
    const scope = this.company.scope();
    const template = this.template().value;
    if (!scope || this.drawer || (startRemoval && (!scope.canRemove || !template?.permissions.canRemove))) return;
    const drawer = this.dialog.open<LegalFigureDetailDrawerComponent, LegalFigureDrawerData, LegalFigureDrawerResult>(
      LegalFigureDetailDrawerComponent,
      {
        width: 'min(100vw, 680px)',
        height: '100dvh',
        maxWidth: '100vw',
        maxHeight: '100dvh',
        position: { top: '0', right: '0' },
        panelClass: 'legal-figure-drawer',
        ariaLabelledBy: 'legal-figure-drawer-title',
        autoFocus: 'first-heading',
        data: {
          companyId: scope.companyId,
          figureId,
          startRemoval,
          template: () => (scope.canRemove ? this.template().value : undefined),
          previousAttempt: this.attempts.get(figureId),
          onAttemptChange: (attempt) => {
            if (this.company.scope()?.key !== scope.key) return;
            if (attempt) this.attempts.set(figureId, attempt);
            else this.attempts.delete(figureId);
          }
        }
      }
    );
    this.drawer = drawer;
    drawer
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (this.drawer !== drawer) return;
        this.drawer = undefined;
        if (!result || this.company.scope()?.key !== scope.key) return;
        this.removalNotice.set(result);
        if (result === 'committed') {
          this.heading()?.nativeElement.focus();
          this.company.refreshSummary();
          this.load({}, false, true);
        }
      });
  }

  private load(changes: Partial<FigureQuery>, debounce = false, refresh = false) {
    this.query = { ...this.query, ...changes };
    this.requests.next({ query: this.query, debounce, refresh });
  }
}
