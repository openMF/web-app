/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteTrigger } from '@angular/material/autocomplete';

/** Custom Imports. */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { JournalAccount } from '../journal-lines';
import { accountLabel, findAccount, hasCells } from '../pasted-lines';

/** More options than this are hard to scan and slow to render for every line. */
const MAX_OPTIONS = 50;

/**
 * Picks a GL account by typing its code or its name.
 */
@Component({
  selector: 'mifosx-journal-account-input',
  templateUrl: './journal-account-input.component.html',
  styleUrls: ['./journal-account-input.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatAutocompleteModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JournalAccountInputComponent implements OnInit {
  private destroyRef = inject(DestroyRef);

  /** Holds the id of the picked account. */
  readonly control = input.required<FormControl<number | null>>();
  readonly accounts = input.required<readonly JournalAccount[]>();
  /** Accounts to offer first. */
  readonly suggestedIds = input<readonly number[]>([]);
  readonly inputId = input.required<string>();
  readonly isInvalid = input(false);

  /** Emits when the user picked an account and goes on to the amount. */
  readonly picked = output<void>();
  /** Emits text with several cells, which is for the whole entry instead of this account. */
  readonly cellsPasted = output<string>();

  /** The typed text, or the account after one was picked. */
  readonly searchControl = new FormControl<string | JournalAccount>('', { nonNullable: true });
  private readonly search = signal('');
  /** The first option is highlighted only for a search, so that Enter can't replace a picked account. */
  readonly hasSearch = computed(() => this.search().trim() !== '');

  readonly suggested = computed(() => {
    const ids = this.suggestedIds();
    return this.matching().filter((account) => ids.includes(account.id));
  });
  private readonly others = computed(() => {
    const ids = this.suggestedIds();
    return this.matching().filter((account) => !ids.includes(account.id));
  });
  readonly options = computed(() => this.others().slice(0, MAX_OPTIONS));
  readonly isTruncated = computed(() => this.others().length > MAX_OPTIONS);
  readonly isEmpty = computed(() => this.matching().length === 0);

  /** Accounts whose code starts with the text come first, as accountants usually type codes. */
  private readonly matching = computed(() => {
    const search = this.search().trim().toLowerCase();
    if (!search) {
      return this.accounts();
    }
    const startsWithSearch = (account: JournalAccount) => account.glCode.toLowerCase().startsWith(search);
    const matches = this.accounts().filter((account) => accountLabel(account).toLowerCase().includes(search));
    return [
      ...matches.filter(startsWithSearch),
      ...matches.filter((account) => !startsWithSearch(account))
    ];
  });

  readonly displayAccount = (value: string | JournalAccount | null): string =>
    typeof value === 'string' ? value : value ? accountLabel(value) : '';

  ngOnInit() {
    this.showPicked(this.control().value);
    this.control()
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((id) => this.showPicked(id));
    this.searchControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (typeof value === 'string') {
        this.search.set(value);
        if (this.control().value !== null) {
          this.setAccount(null);
        }
      }
    });
  }

  pick(account: JournalAccount) {
    this.setAccount(account);
    this.picked.emit();
  }

  /** Lists all the accounts again, so that a picked one can be replaced. */
  start(input: HTMLInputElement) {
    this.search.set('');
    input.select();
  }

  /** Keeps an account that was typed in full. Any other text is dropped, as it is not an account. */
  finish() {
    const value = this.searchControl.value;
    if (typeof value !== 'string') {
      return;
    }
    const account =
      findAccount(value, this.accounts()) ?? (value.trim() && this.matching().length === 1 ? this.matching()[0] : null);
    this.setAccount(account);
    this.showPicked(account?.id ?? null);
  }

  /** Enter picks the highlighted option. Without one it goes on to the amount and must not submit the form. */
  enter(event: Event, trigger: MatAutocompleteTrigger) {
    // This Enter only confirms the text of an input method editor. Safari reports it with key code 229.
    const { isComposing, keyCode } = event as KeyboardEvent;
    if (isComposing || keyCode === 229) {
      return;
    }
    if (trigger.panelOpen && trigger.activeOption) {
      return;
    }
    event.preventDefault();
    this.finish();
    trigger.closePanel();
    this.picked.emit();
  }

  paste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text') ?? '';
    if (hasCells(text)) {
      event.preventDefault();
      this.cellsPasted.emit(text);
    }
  }

  private setAccount(account: JournalAccount | null) {
    const id = account?.id ?? null;
    if (this.control().value !== id) {
      this.control().markAsDirty();
      this.control().setValue(id);
    }
  }

  private showPicked(id: number | null) {
    const value = this.searchControl.value;
    if (id === null) {
      // While the user types, no account is picked and the text must stay.
      if (typeof value !== 'string' || document.activeElement?.id !== this.inputId()) {
        this.searchControl.setValue('', { emitEvent: false });
        this.search.set('');
      }
      return;
    }
    const account = this.accounts().find((option) => option.id === id);
    if (account && account !== value) {
      this.searchControl.setValue(account, { emitEvent: false });
      this.search.set('');
    }
  }
}
