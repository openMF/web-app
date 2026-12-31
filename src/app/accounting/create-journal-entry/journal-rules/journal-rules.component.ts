/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports. */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { JournalRule } from '../journal-lines';

/** With fewer rules than this, a search only takes space. */
const MIN_RULES_TO_SEARCH = 6;

/** Lists the accounting rules, to start a journal entry with the accounts of one of them. */
@Component({
  selector: 'mifosx-journal-rules',
  templateUrl: './journal-rules.component.html',
  styleUrls: ['./journal-rules.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JournalRulesComponent {
  readonly rules = input.required<readonly JournalRule[]>();
  readonly picked = output<JournalRule>();

  readonly search = signal('');
  readonly hasSearch = computed(() => this.rules().length >= MIN_RULES_TO_SEARCH);
  readonly rows = computed(() => {
    const search = this.search().trim().toLowerCase();
    return this.rules()
      .map((rule) => ({
        rule,
        debit: this.namesOf(rule.debitAccounts),
        credit: this.namesOf(rule.creditAccounts)
      }))
      .filter(({ rule, debit, credit }) => [
          rule.name,
          rule.officeName,
          rule.description,
          debit,
          credit
        ].some((text) => text?.toLowerCase().includes(search)));
  });

  private namesOf(accounts: JournalRule['debitAccounts']): string {
    return (accounts ?? []).map((account) => account.name).join(', ');
  }
}
