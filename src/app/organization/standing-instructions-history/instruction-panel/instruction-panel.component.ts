/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { EMPTY, Subject, merge } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { FineractDate, InstructionHistory, dateOfDay, toStretches } from '../run-history';

interface EnumOption {
  id: number;
  /** Such as `standingInstructionStatus.active`, which also names its label. */
  code: string;
  value?: string;
}

/** What a standing instruction is set up to do. */
export interface InstructionSetup {
  id: number;
  status?: EnumOption;
  priority?: EnumOption;
  transferType?: EnumOption;
  instructionType?: EnumOption;
  recurrenceType?: EnumOption;
  recurrenceFrequency?: EnumOption;
  recurrenceInterval?: number;
  amount?: number;
  validFrom?: FineractDate;
  validTill?: FineractDate;
}

const AS_PER_DUES_RECURRENCE = 2;
const DUES_INSTRUCTION = 2;

/**
 * Details of a standing instruction: why it fails, the two accounts, its setup and its runs.
 */
@Component({
  selector: 'mifosx-instruction-panel',
  templateUrl: './instruction-panel.component.html',
  styleUrl: './instruction-panel.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DateFormatPipe,
    FaIconComponent,
    FormatNumberPipe,
    MatIconButton,
    MatProgressBar,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InstructionPanelComponent {
  private accountTransfersService = inject(AccountTransfersService);

  readonly history = input.required<InstructionHistory>();
  readonly closed = output<void>();

  readonly dateOfDay = dateOfDay;
  readonly optionLabels = 'labels.selections.standingInstructions.';

  /** Shows each run on its own line, instead of one line for equal runs in a row. */
  readonly showEveryRun = signal(false);
  readonly stretches = computed(() => toStretches(this.history().runs));

  /** Whether any run moved money, in full or in part. */
  readonly hasMovedMoney = computed(() => this.history().failedCount < this.history().runs.length);

  /** Day of the first failure since the last run that moved money. */
  readonly failingSince = computed(() => {
    const { runs, failuresInARow } = this.history();
    return failuresInARow ? runs[failuresInARow - 1].day : null;
  });

  readonly setup = signal<InstructionSetup | null>(null);
  readonly setupFailed = signal(false);
  private readonly retry = new Subject<void>();

  readonly isAsPerDues = computed(() => this.setup()?.recurrenceType?.id === AS_PER_DUES_RECURRENCE);
  readonly isDuesAmount = computed(() => this.setup()?.instructionType?.id === DUES_INSTRUCTION);

  constructor() {
    const id$ = toObservable(this.history).pipe(
      map((history) => history.id),
      distinctUntilChanged()
    );
    merge(id$, this.retry.pipe(map(() => this.history().id)))
      .pipe(
        // Selecting another instruction drops the previous request, so a late answer cannot replace its setup.
        switchMap((id) => {
          this.setup.set(null);
          this.setupFailed.set(false);
          return this.accountTransfersService.getStandingInstructionsData(id).pipe(
            catchError(() => {
              // The error handler shows the error. The panel offers to try again.
              this.setupFailed.set(true);
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((setup: InstructionSetup) => this.setup.set(setup));
  }

  reloadSetup(): void {
    this.retry.next();
  }
}
