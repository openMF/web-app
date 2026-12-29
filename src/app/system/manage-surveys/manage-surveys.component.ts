/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { interval } from 'rxjs';
import { finalize, map } from 'rxjs/operators';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { SystemService } from '../system.service';
import { Survey } from './survey.model';
import { ScoreRange, isActiveSurvey, localToday, surveyRange, toPreviewQuestions } from './survey-presentation';

type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

/** What a card shows about a survey. */
interface SurveyCard {
  survey: Survey;
  active: boolean;
  /** The first questions of the survey. */
  firstQuestions: string[];
  questionCount: number;
  range: ScoreRange;
  /** Text that the search looks in, in lower case. */
  searchText: string;
}

/** Number of questions on a card. */
const QUESTIONS_ON_CARD = 3;
/** How often to check whether a new day has started, in milliseconds. */
const DAY_CHECK_INTERVAL = 60_000;

/**
 * Manage Surveys component.
 */
@Component({
  selector: 'mifosx-manage-surveys',
  templateUrl: './manage-surveys.component.html',
  styleUrls: ['./manage-surveys.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPaginator,
    MatPrefix,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageSurveysComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly systemService = inject(SystemService);

  readonly statuses: StatusFilter[] = [
    'ALL',
    'ACTIVE',
    'INACTIVE'
  ];
  readonly statusLabels: Record<StatusFilter, string> = {
    ALL: 'labels.inputs.All',
    ACTIVE: 'labels.inputs.Active',
    INACTIVE: 'labels.inputs.Inactive'
  };

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<StatusFilter>('ALL', { nonNullable: true });
  private readonly search = toSignal(this.searchControl.valueChanges, { initialValue: '' });
  // Clicking the selected chip clears the filter, which shows every status.
  private readonly status = toSignal(this.statusControl.valueChanges.pipe(map((status) => status ?? 'ALL')), {
    initialValue: 'ALL' as StatusFilter
  });

  private readonly surveys = signal<Survey[]>(this.route.snapshot.data['surveys'] ?? []);
  /** ID of the survey that is being activated or deactivated. */
  readonly changingId = signal<number | null>(null);
  /** Whether the cards show the surveys of the server after one was activated or deactivated. */
  readonly reloadState = signal<'loaded' | 'loading' | 'failed'>('loaded');
  /** False while a card may show an old status, which would send the wrong command. */
  readonly canToggle = computed(() => this.changingId() === null && this.reloadState() === 'loaded');

  /** The current day, as a survey can become active or inactive while the page is open. */
  private readonly today = toSignal(interval(DAY_CHECK_INTERVAL).pipe(map(() => localToday())), {
    initialValue: localToday()
  });

  readonly cards = computed(() =>
    this.surveys()
      .map((survey) => toCard(survey, this.today()))
      .sort((first, second) => first.survey.name.localeCompare(second.survey.name, undefined, { numeric: true }))
  );

  /** Cards that match the search, whatever their status. */
  private readonly found = computed(() => {
    const search = this.search().trim().toLowerCase();
    return this.cards().filter((card) => card.searchText.includes(search));
  });

  readonly counts = computed<Record<StatusFilter, number>>(() => {
    const active = this.found().filter((card) => card.active).length;
    return { ALL: this.found().length, ACTIVE: active, INACTIVE: this.found().length - active };
  });

  /** Cards that match the search and the status. */
  readonly matches = computed(() =>
    this.status() === 'ALL' ? this.found() : this.found().filter((card) => card.active === (this.status() === 'ACTIVE'))
  );

  readonly pageSize = signal(12);
  /** Page that was opened. A new search or status starts at the first page. */
  private readonly openedPage = linkedSignal({
    source: () => [
      this.search(),
      this.status()
    ],
    computation: () => 0
  });
  /** Page to show. Deactivating the only survey of the last page removes that page, so the one before it is shown. */
  readonly pageIndex = computed(() => {
    const lastPage = Math.max(0, Math.ceil(this.matches().length / this.pageSize()) - 1);
    return Math.min(this.openedPage(), lastPage);
  });
  readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.matches().slice(start, start + this.pageSize());
  });

  constructor() {
    this.statusControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((status) => {
      if (status == null) {
        this.statusControl.setValue('ALL');
      }
    });
  }

  get hasFilters(): boolean {
    return !!this.search().trim() || this.status() !== 'ALL';
  }

  clearFilters(): void {
    this.searchControl.setValue('');
    this.statusControl.setValue('ALL');
  }

  changePage(event: PageEvent): void {
    this.pageSize.set(event.pageSize);
    this.openedPage.set(event.pageIndex);
  }

  /** Activates or deactivates a survey. The server sets its dates, so the surveys are loaded again. */
  toggleActive({ survey, active }: SurveyCard): void {
    this.changingId.set(survey.id);
    const request = active
      ? this.systemService.deactivateSurvey(survey.id)
      : this.systemService.activateSurvey(survey.id);
    request.pipe(finalize(() => this.changingId.set(null))).subscribe(() => this.reload());
  }

  /** Loads the surveys again, without repeating the change that made it necessary. */
  reload(): void {
    this.reloadState.set('loading');
    this.systemService.getSurveys().subscribe({
      next: (surveys: Survey[]) => {
        this.surveys.set(surveys);
        this.reloadState.set('loaded');
      },
      error: () => this.reloadState.set('failed')
    });
  }
}

function toCard(survey: Survey, today: string): SurveyCard {
  const questions = toPreviewQuestions(survey.questionDatas);
  return {
    survey,
    active: isActiveSurvey(survey, today),
    firstQuestions: questions.slice(0, QUESTIONS_ON_CARD).map(({ text }) => text),
    questionCount: questions.length,
    range: surveyRange(questions),
    searchText: [
      survey.name,
      survey.key,
      survey.description,
      survey.countryCode
    ]
      .join('\n')
      .toLowerCase()
  };
}
