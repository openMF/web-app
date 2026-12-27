/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** The part of a GL account that an accounting rule returns. */
export interface RuleAccount {
  id: number;
  name: string;
  glCode?: string;
}

/** A tag of an accounting rule, which stands for every GL account with that tag. */
export interface RuleTag {
  id: number;
  tag: { id: number; name: string };
}

/** An accounting rule, as `GET /accountingrules` returns it. */
export interface AccountingRule {
  id: number;
  name: string;
  description?: string;
  officeId?: number;
  officeName?: string;
  allowMultipleDebitEntries?: boolean;
  allowMultipleCreditEntries?: boolean;
  debitAccounts?: RuleAccount[];
  creditAccounts?: RuleAccount[];
  debitTags?: RuleTag[];
  creditTags?: RuleTag[];
}

/** What a rule debits or credits: fixed accounts, or the accounts with any of its tags. */
export interface RuleSide {
  accounts: RuleAccount[];
  tags: string[];
  multipleEntries: boolean;
}

/** Which rules are shown, by how their accounts are chosen. */
export type RuleTypeFilter = 'ALL' | 'FIXED' | 'LIST';

export const RULE_TYPE_LABELS: Record<RuleTypeFilter, string> = {
  ALL: 'labels.buttons.All',
  FIXED: 'labels.inputs.Fixed Account',
  LIST: 'labels.inputs.List of Accounts'
};

export function debitSide(rule: AccountingRule): RuleSide {
  return toSide(rule.debitAccounts, rule.debitTags, rule.allowMultipleDebitEntries);
}

export function creditSide(rule: AccountingRule): RuleSide {
  return toSide(rule.creditAccounts, rule.creditTags, rule.allowMultipleCreditEntries);
}

function toSide(accounts?: RuleAccount[], tags?: RuleTag[], multipleEntries?: boolean): RuleSide {
  return {
    accounts: accounts ?? [],
    tags: (tags ?? []).map(({ tag }) => tag.name),
    multipleEntries: !!multipleEntries
  };
}

/** A rule is a list of accounts when at least one of its sides uses tags. */
export function ruleTypeOf(debit: RuleSide, credit: RuleSide): RuleTypeFilter {
  return debit.tags.length || credit.tags.length ? 'LIST' : 'FIXED';
}

/** Names, GL codes and tags of a side, to search and sort by. */
export function sideText(side: RuleSide): string {
  return [
    ...side.accounts.map(({ name, glCode }) => `${name} ${glCode ?? ''}`),
    ...side.tags
  ].join(' ');
}

/** Whether a text has every word of the search. */
export function matchesSearch(text: string, search: string): boolean {
  const searched = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => searched.includes(word));
}
