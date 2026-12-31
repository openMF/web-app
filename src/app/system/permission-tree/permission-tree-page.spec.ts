/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subject, throwError } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { PermissionData, PermissionTreeNode, PermissionTreePage } from './permission-tree-page';

interface TestRow {
  key: string;
  label: string;
  expanded: boolean;
  codes: string[];
  checked: boolean;
}

/** The smallest page on the shared tree: one check box per row. */
class TestPage extends PermissionTreePage<TestRow> {
  protected readonly savedMessage = 'Saved';
  response: Observable<unknown> = new Subject<unknown>();

  load(permissions: PermissionData[]): void {
    this.setPermissions(permissions);
  }

  toggle(row: TestRow): void {
    this.setSelected(row.codes, !row.checked);
  }

  saveChanges(): void {
    this.save();
  }

  protected saveRequest(): Observable<unknown> {
    return this.response;
  }

  protected parentRow(node: PermissionTreeNode): TestRow {
    return this.row(
      node,
      node.items.flatMap((item) => this.shownCodes(item))
    );
  }

  protected itemRow(node: PermissionTreeNode): TestRow {
    return this.row(node, node.codes);
  }

  private row(node: PermissionTreeNode, codes: string[]): TestRow {
    return { key: node.key, label: node.label, expanded: node.expanded, ...this.checkBox(codes) };
  }
}

describe('PermissionTreePage', () => {
  /**
   * Portfolio
   *   Client: Activate, Create
   *   Loan: Approve, Disburse
   */
  const permissions: PermissionData[] = [
    { grouping: 'portfolio', code: 'CREATE_CLIENT', entityName: 'CLIENT', selected: false },
    { grouping: 'portfolio', code: 'ACTIVATE_CLIENT', entityName: 'CLIENT', selected: true },
    { grouping: 'portfolio', code: 'APPROVE_LOAN', entityName: 'LOAN', selected: false },
    { grouping: 'portfolio', code: 'DISBURSE_LOAN', entityName: 'LOAN', selected: false }
  ];

  function setup() {
    // In German, Loan is called Darlehen, and Client is called Kunde.
    const german: Record<string, string> = {
      'labels.permissions.entities.CLIENT': 'Kunde',
      'labels.permissions.entities.LOAN': 'Darlehen'
    };
    const translateService = {
      currentLang: 'en-US',
      onLangChange: new Subject<unknown>(),
      instant: (key: string) => (translateService.currentLang === 'de-DE' && german[key]) || key
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: TranslateService, useValue: translateService },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn().mockReturnValue(false) } }
      ]
    });
    const page = TestBed.runInInjectionContext(() => new TestPage());
    page.load(permissions.map((permission) => ({ ...permission })));

    const changeLanguage = (lang: string) => {
      translateService.currentLang = lang;
      translateService.onLangChange.next({ lang });
    };
    return { page, changeLanguage };
  }

  const row = (page: TestPage, label: string) => page.rows.find((r) => r.label === label);
  const rowNames = (page: TestPage) => page.rows.map((r) => r.label);

  afterEach(() => jest.useRealTimers());

  it('keeps a row closed by hand during a search when the language changes, and opens rows that match only in the new language', () => {
    jest.useFakeTimers();
    const { page, changeLanguage } = setup();
    const scrollToIndex = jest.fn();
    page.viewport = { scrollToIndex } as unknown as PermissionTreePage<TestRow>['viewport'];

    // "d" matches Disburse in both languages, and Kunde (Client) only in German.
    page.searchControl.setValue('d');
    jest.advanceTimersByTime(200);
    expect(rowNames(page)).toEqual([
      'Portfolio',
      'Loan',
      'Disburse'
    ]);
    page.toggleRow(row(page, 'Loan'));
    scrollToIndex.mockClear();

    changeLanguage('de-DE');

    // Darlehen (Loan) still matches and stays closed; Kunde (Client) now matches and opens.
    expect(row(page, 'Darlehen').expanded).toBe(false);
    expect(row(page, 'Kunde').expanded).toBe(true);
    expect(rowNames(page)).toEqual([
      'Portfolio',
      'Darlehen',
      'Kunde',
      'Activate',
      'Create'
    ]);
    expect(scrollToIndex).not.toHaveBeenCalled();
  });

  it('closes the rows opened by a search again when it is cleared, even if the language changed before the search was applied', () => {
    jest.useFakeTimers();
    const { page, changeLanguage } = setup();
    expect(rowNames(page)).toEqual(['Portfolio']);

    // "kunde" matches Client only in German, and the language changes before the search is applied.
    page.searchControl.setValue('kunde');
    changeLanguage('de-DE');
    jest.advanceTimersByTime(200);
    expect(rowNames(page)).toEqual([
      'Portfolio',
      'Kunde',
      'Activate',
      'Create'
    ]);

    page.searchControl.setValue('');
    jest.advanceTimersByTime(200);

    expect(rowNames(page)).toEqual(['Portfolio']);
  });

  it('does not ask before leaving while the changes are being saved, and asks again when the save fails', () => {
    const { page } = setup();
    const response = new Subject<unknown>();
    page.response = response;
    page.expandAll();
    page.startEditing();
    page.toggle(row(page, 'Approve'));
    expect(page.hasUnsavedChanges()).toBe(true);

    page.saveChanges();
    expect(page.saving).toBe(true);
    expect(page.hasUnsavedChanges()).toBe(false);

    response.error(new Error('Save failed'));
    expect(page.saving).toBe(false);
    expect(page.hasUnsavedChanges()).toBe(true);
  });

  it('does not apply a save to permissions loaded while it was running', () => {
    const { page } = setup();
    const response = new Subject<unknown>();
    page.response = response;
    page.expandAll();
    page.startEditing();
    page.toggle(row(page, 'Approve'));
    page.saveChanges();

    page.load(permissions.map((permission) => ({ ...permission })));
    response.next({});
    response.complete();

    expect(page.selected.has('APPROVE_LOAN')).toBe(false);
    expect(page.changedCount).toBe(0);
  });

  it('stays in edit mode when the save fails', () => {
    const { page } = setup();
    page.response = throwError(() => new Error('Save failed'));
    page.expandAll();
    page.startEditing();
    page.toggle(row(page, 'Approve'));

    page.saveChanges();

    expect(page.editing).toBe(true);
    expect(page.changedCount).toBe(1);
  });
});
