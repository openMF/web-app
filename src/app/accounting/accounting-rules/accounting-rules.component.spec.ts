/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { environment } from '../../../environments/environment';
import { AccountingRule } from './accounting-rule-presentation';
import { AccountingRulesComponent, SEARCH_DEBOUNCE_MS, STACKED_LAYOUT_QUERY } from './accounting-rules.component';

const CASH = { id: 1, name: 'Cash on Hand', glCode: '91001' };
const LOANS = { id: 2, name: 'Loans Receivable', glCode: '91003' };
const tag = (id: number, name: string) => ({ id, tag: { id, name } });

const RULES: AccountingRule[] = [
  {
    id: 1,
    name: 'Tagged deposits',
    description: 'Paid at the branch',
    officeId: 1,
    officeName: 'Head Office',
    allowMultipleDebitEntries: true,
    debitTags: [
      tag(1, 'Bank Tag'),
      tag(2, 'Cash Tag')
    ],
    creditAccounts: [CASH]
  },
  {
    id: 2,
    name: 'loan disbursement',
    officeId: 2,
    officeName: 'Branch',
    debitAccounts: [LOANS],
    creditAccounts: [CASH]
  },
  {
    id: 3,
    name: 'Utility',
    officeId: 1,
    officeName: 'Head Office',
    debitTags: [tag(3, 'Bank Tag')],
    creditTags: [tag(4, 'Cash Tag')]
  }
];

describe('AccountingRulesComponent', () => {
  let component: AccountingRulesComponent;
  let harness: RouterTestingHarness;
  let permissions: string[];
  const rbacEnabled = environment.productionModeEnableRBAC;

  const create = async (accountingRules: AccountingRule[] | null = RULES) => {
    await TestBed.configureTestingModule({
      imports: [
        AccountingRulesComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([
          { path: 'rules', component: AccountingRulesComponent, data: { accountingRules } },
          { path: '**', children: [] }
        ]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/rules', AccountingRulesComponent);
    harness.detectChanges();
  };

  const element = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const panel = () => element().querySelector('.rules-detail');
  const shownIds = () => component.dataSource.filteredData.map((row) => row.rule.id);
  const search = (text: string) => {
    component.searchControl.setValue(text);
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
  });

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows the rules by name, whatever the case', async () => {
    await create();
    const names = Array.from(element().querySelectorAll('.rules-name'), (name) => name.textContent);
    expect(names).toEqual([
      'loan disbursement',
      'Tagged deposits',
      'Utility'
    ]);
  });

  it('sorts by every column, also when a rule has tags instead of accounts', async () => {
    await create();
    const sorted = (column: string) => {
      component.sort.active = column;
      component.sort.direction = 'asc';
      return component.dataSource.sortData([...component.dataSource.data], component.sort).map((row) => row.rule.id);
    };
    expect(sorted('officeName')).toEqual([
      2,
      1,
      3
    ]);
    expect(sorted('debit')).toEqual([
      3,
      1,
      2
    ]);
    expect(sorted('credit')).toEqual([
      1,
      2,
      3
    ]);
  });

  it('searches names, descriptions, offices, accounts, GL codes and tags', async () => {
    await create();
    jest.useFakeTimers();
    const found = [
      'UTILITY',
      'paid',
      'branch disbursement',
      'receivable',
      '91001',
      'bank tag',
      'nothing'
    ].map((text) => {
      search(text);
      return shownIds();
    });
    expect(found).toEqual([
      [3],
      [1],
      [2],
      [2],
      [
        1,
        2
      ],
      [
        1,
        3
      ],
      []
    ]);
  });

  it('filters by office and type, and counts the rules of each type', async () => {
    await create();
    expect(component.offices().map(({ name }) => name)).toEqual([
      'Branch',
      'Head Office'
    ]);
    expect(component.typeCounts()).toEqual({ ALL: 3, FIXED: 1, LIST: 2 });

    component.officeControl.setValue(1);
    component.typeControl.setValue('FIXED');
    harness.detectChanges();
    expect(component.typeCounts()).toEqual({ ALL: 2, FIXED: 0, LIST: 2 });
    expect(shownIds()).toEqual([]);

    element().querySelector<HTMLButtonElement>('.rules-message button')?.click();
    harness.detectChanges();
    expect(component.hasFilters).toBe(false);
    expect(shownIds()).toHaveLength(3);
  });

  it('selects All again when the selected chip is clicked', async () => {
    await create();
    component.typeControl.setValue('LIST');
    component.typeControl.setValue(null as never);
    harness.detectChanges();
    expect(component.typeControl.value).toBe('ALL');
    expect(shownIds()).toHaveLength(3);
  });

  it('shows the details when a row is clicked, and hides them on a second click', async () => {
    await create();
    const row = element().querySelectorAll<HTMLElement>('.rules-row')[1];
    row.click();
    harness.detectChanges();
    expect(panel()?.querySelector('h3')?.textContent).toBe('Tagged deposits');
    expect(panel()?.querySelector('.rules-entry-debit')?.textContent).toContain('Cash Tag');
    expect(panel()?.querySelector('.rules-entry-credit')?.textContent).toContain('91001');
    expect(row.isConnected).toBe(true);

    row.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
  });

  it('moves the focus back to the row when the details are closed', async () => {
    await create();
    const row = element().querySelectorAll<HTMLElement>('.rules-row')[1];
    row.click();
    harness.detectChanges();
    const close = panel()?.querySelector<HTMLButtonElement>('header button');
    close?.focus();
    expect(document.activeElement).toBe(close);

    close?.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(row);
  });

  it('moves the focus to the table when the row of the closed details is on another page', async () => {
    await create(Array.from({ length: 51 }, (_, index) => ({ ...RULES[1], id: index + 1 })));
    element().querySelector<HTMLElement>('.rules-row')?.click();
    component.paginator.nextPage();
    harness.detectChanges();
    expect(element().querySelector('.rules-row-selected')).toBeNull();
    const close = panel()?.querySelector<HTMLButtonElement>('header button');
    close?.focus();
    expect(document.activeElement).toBe(close);

    close?.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(element().querySelector('.rules-table'));
  });

  describe('details panel position', () => {
    const matchMedia = window.matchMedia;
    let scrollIntoView: jest.Mock;

    beforeEach(() => {
      scrollIntoView = jest.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
    });

    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
      window.matchMedia = matchMedia;
    });

    const stacked = (matches: boolean) =>
      (window.matchMedia = jest.fn(
        (query: string) =>
          ({
            matches: matches && query === STACKED_LAYOUT_QUERY,
            media: query,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn()
          }) as unknown as MediaQueryList
      ));

    it('brings the panel into view when it is below the table', async () => {
      stacked(true);
      await create();
      const row = element().querySelector<HTMLElement>('.rules-row');
      row?.click();
      harness.detectChanges();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(panel());

      row?.click();
      harness.detectChanges();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('leaves the page where it is when the panel is beside the table', async () => {
      stacked(false);
      await create();
      element().querySelector<HTMLElement>('.rules-row')?.click();
      harness.detectChanges();
      expect(panel()).not.toBeNull();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  it('closes the details when the filters hide the rule, and keeps them closed when it is back', async () => {
    await create();
    component.toggleDetails(2);
    harness.detectChanges();
    expect(panel()).not.toBeNull();
    component.typeControl.setValue('LIST');
    harness.detectChanges();
    expect(panel()).toBeNull();
    component.typeControl.setValue('ALL');
    harness.detectChanges();
    expect(shownIds()).toContain(2);
    expect(panel()).toBeNull();
  });

  it('opens the view and edit pages', async () => {
    await create();
    component.toggleDetails(1);
    harness.detectChanges();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    element()
      .querySelectorAll<HTMLButtonElement>('.rules-detail-actions button')
      .forEach((button) => button.click());
    element().querySelector<HTMLButtonElement>('.rules-actions-cell button')?.click();
    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/rules/view/1',
      '/rules/view/1/edit',
      '/rules/view/2/edit'
    ]);
    // The edit button of a row does not change the selected rule.
    expect(component.selectedId()).toBe(1);
  });

  it('hides the create and edit buttons without the permissions', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_ACCOUNTINGRULE'];
    await create();
    expect(element().querySelector('.rules-summary button')).toBeNull();
    expect(element().querySelector('.rules-actions-cell button')).toBeNull();

    component.toggleDetails(1);
    harness.detectChanges();
    const actions = Array.from(element().querySelectorAll('.rules-detail-actions button'), (button) =>
      button.textContent?.trim()
    );
    expect(actions).toEqual(['labels.buttons.View']);
  });

  it('says when there are no rules', async () => {
    await create(null);
    expect(element().querySelector('.rules-message')?.textContent).toContain('No data found');
    expect(element().querySelector('.rules-message button')).toBeNull();
  });
});
