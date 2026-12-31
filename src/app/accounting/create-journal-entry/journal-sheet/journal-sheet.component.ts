/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  input,
  output
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports. */
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { JournalAccountInputComponent } from '../journal-account-input/journal-account-input.component';
import {
  JOURNAL_SIDES,
  JournalAccount,
  JournalLineForm,
  JournalSide,
  JournalTotals,
  createLineForm,
  hasAmount,
  increases,
  isBlank,
  sideOf
} from '../journal-lines';

/**
 * The lines of a journal entry, as a sheet with a debit and a credit column.
 *
 * A blank line is always kept at the end to type the next one, and blank lines are not part of the entry.
 */
@Component({
  selector: 'mifosx-journal-sheet',
  templateUrl: './journal-sheet.component.html',
  styleUrls: ['./journal-sheet.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    JournalAccountInputComponent,
    MatIconButton,
    MatTooltip
  ],
  providers: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JournalSheetComponent implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private element: ElementRef<HTMLElement> = inject(ElementRef);
  private injector = inject(Injector);

  readonly lines = input.required<FormArray<JournalLineForm>>();
  readonly accounts = input.required<ReadonlyMap<number, JournalAccount>>();
  readonly accountList = input.required<readonly JournalAccount[]>();
  readonly totals = input.required<JournalTotals>();
  readonly decimals = input.required<number>();

  /** Emits when the user wants the difference to be put on the side that is short. */
  readonly balance = output<void>();
  /** Emits the text that was pasted from a spreadsheet, with the line it was pasted on. */
  readonly cellsPasted = output<{ text: string; index: number }>();

  readonly sides = JOURNAL_SIDES;
  readonly sideLabels: Record<JournalSide, string> = { debit: 'Debit', credit: 'Credit' };

  /** Lines the user has left. What is missing on a line is shown only then. */
  private readonly leftLines = new WeakSet<JournalLineForm>();

  ngOnInit() {
    this.lines()
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.keepBlankLine();
        this.cdr.markForCheck();
      });
    this.keepBlankLine();
  }

  accountOf(line: JournalLineForm): JournalAccount | undefined {
    const id = line.controls.glAccountId.value;
    return id === null ? undefined : this.accounts().get(id);
  }

  /** What the line does to the balance of its account, or null while the side is not known. */
  effectOf(line: JournalLineForm): 'increase' | 'decrease' | null {
    const account = this.accountOf(line);
    const side = sideOf(line.getRawValue());
    if (!account?.type || !side) {
      return null;
    }
    return increases(account, side) ? 'increase' : 'decrease';
  }

  /** The side an accounting rule wants the amount of this line on, until an amount is entered. */
  isExpected(line: JournalLineForm, side: JournalSide): boolean {
    const { debit, credit } = line.getRawValue();
    return line.controls.side.value === side && !hasAmount(debit) && !hasAmount(credit);
  }

  hasError(line: JournalLineForm, error: 'accountRequired' | 'amountRequired'): boolean {
    return (this.leftLines.has(line) || !!line.controls.unreadText.value) && line.hasError(error);
  }

  /** A line has its amount on one side only, so an amount on the other side replaces it. */
  clearOtherSide(line: JournalLineForm, side: JournalSide) {
    const other = line.controls[side === 'debit' ? 'credit' : 'debit'];
    if (hasAmount(line.controls[side].value) && hasAmount(other.value)) {
      other.setValue(null);
    }
  }

  addLine() {
    this.lines().push(createLineForm());
    this.focus(this.lines().length - 1, 'account');
  }

  removeLine(index: number) {
    this.lines().removeAt(index);
    this.lines().markAsDirty();
    this.focus(Math.min(index, this.lines().length - 1), 'account');
  }

  isBlankLine(line: JournalLineForm): boolean {
    return isBlank(line.getRawValue());
  }

  /** Moves on from a picked account to its amount, on the side a rule or the difference asks for. */
  goToAmount(index: number) {
    const line = this.lines().at(index);
    this.focus(index, sideOf(line.getRawValue()) ?? this.totals().shortSide ?? 'debit');
  }

  /** Enter goes to the next line, as in a spreadsheet, and must not submit the form. */
  goToNextLine(event: Event, index: number) {
    event.preventDefault();
    if (index + 1 < this.lines().length) {
      this.focus(index + 1, 'account');
    }
  }

  leave(event: FocusEvent, line: JournalLineForm) {
    const row = event.currentTarget as HTMLElement;
    if (!row.contains(event.relatedTarget as Node | null)) {
      this.leftLines.add(line);
    }
  }

  focus(index: number, cell: 'account' | JournalSide) {
    afterNextRender(
      () => this.element.nativeElement.querySelector<HTMLInputElement>(`#journal-${cell}-${index}`)?.focus(),
      { injector: this.injector }
    );
    this.cdr.markForCheck();
  }

  private keepBlankLine() {
    const last = this.lines().controls.at(-1);
    if (!last || !this.isBlankLine(last) || last.controls.suggestedIds.value.length) {
      this.lines().push(createLineForm(), { emitEvent: false });
    }
  }
}
