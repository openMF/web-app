/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { _ as extract } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Subject, catchError, map, of, startWith, switchMap } from 'rxjs';
import { LegalFigureRolesComponent } from './legal-figure-indicators.component';
import { actorName, figureLabels, figureReadError, removalReasonLabel } from './legal-figure-labels';
import { HistoryPage, LEGAL_FIGURE_MAX_OFFSET, LEGAL_FIGURE_PAGE_SIZE } from './legal-figures.models';
import { LegalFiguresService } from './legal-figures.service';

const historyLabels = new Map([
  [
    'CREATED',
    'created'
  ],
  [
    'UPDATED',
    'updated'
  ],
  [
    'REMOVED',
    'removed'
  ]
]);

const fieldLabels = new Map([
  [
    'roles',
    'labels.inputs.Roles'
  ],
  [
    'status',
    'labels.inputs.Status'
  ],
  [
    'personType',
    'labels.inputs.Type'
  ],
  [
    'identity.rfc',
    'RFC'
  ],
  [
    'identity.curp',
    'CURP'
  ],
  [
    'identity.email',
    'labels.inputs.Email'
  ],
  [
    'identity.phone',
    'labels.inputs.Phone'
  ],
  [
    'identity.genderId',
    'labels.inputs.Gender'
  ],
  [
    'identity.nationalityId',
    'labels.inputs.Nationality'
  ],
  [
    'identification.idTypeId',
    'labels.inputs.Type'
  ],
  [
    'shareholding.shares',
    'labels.legalFigures.shares'
  ],
  [
    'controlCriteria',
    'labels.legalFigures.control'
  ],
  [
    'powerOfAttorney.deedNumber',
    'labels.legalFigures.deed'
  ],
  [
    'identification.folio',
    'labels.legalFigures.folio'
  ],
  [
    'address.street',
    'labels.inputs.Address'
  ]
]);

interface HistoryState {
  value?: HistoryPage;
  error?: string;
}

@Component({
  selector: 'mifosx-figure-history',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatPaginator,
    MatProgressBar,
    LegalFigureRolesComponent
  ],
  templateUrl: './legal-figure-history.component.html',
  styleUrls: [
    './legal-figures.shared.scss',
    './legal-figure-history.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureHistoryComponent implements OnInit {
  readonly companyId = input.required<number>();
  readonly figureId = input.required<number>();
  private readonly api = inject(LegalFiguresService);
  private readonly requests = new Subject<void>();
  private pageIndex = 0;
  readonly pageSize = LEGAL_FIGURE_PAGE_SIZE;
  readonly noValue = extract('labels.legalFigures.noValue');
  readonly actorName = actorName;
  readonly reasonLabel = removalReasonLabel;
  readonly fieldLabel = (field: string) => fieldLabels.get(field) ?? field;
  readonly state = toSignal(
    this.requests.pipe(
      switchMap(() =>
        this.api.history(this.companyId(), this.figureId(), this.pageIndex * this.pageSize, this.pageSize).pipe(
          map((value): HistoryState => ({ value })),
          catchError((error) => of<HistoryState>({ error: figureReadError(error) })),
          startWith<HistoryState>({})
        )
      )
    ),
    { initialValue: {} as HistoryState }
  );
  readonly paginatorLength = computed(() =>
    Math.min(this.state().value?.totalFilteredRecords ?? 0, LEGAL_FIGURE_MAX_OFFSET + this.pageSize)
  );

  ngOnInit() {
    this.reload();
  }

  reload() {
    this.requests.next();
  }

  changePage(event: PageEvent) {
    this.pageIndex = event.pageIndex;
    this.reload();
  }

  actionLabel(action: string) {
    return figureLabels[historyLabels.get(action) ?? 'unknownEvent'];
  }

  roles(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  displayValue(value: unknown): string | null {
    if (value == null) return null;
    if (Array.isArray(value)) return value.map((item) => this.displayValue(item)).join(', ');
    if (typeof value !== 'object') return String(value);
    if ('description' in value && typeof value.description === 'string') return value.description;
    if ('code' in value && typeof value.code === 'string') return value.code;
    if ('id' in value) return String(value.id);
    return JSON.stringify(value);
  }

  migrationSources(migration: Record<string, unknown>) {
    return Array.isArray(migration['sources'])
      ? migration['sources'].filter((source): source is string => typeof source === 'string').join(', ')
      : '';
  }
}
