/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateModule } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { AccessMap, toOfficeRows } from '../entity-access';
import { AccessMatrixComponent } from './access-matrix.component';

describe('AccessMatrixComponent', () => {
  let fixture: ComponentFixture<AccessMatrixComponent>;

  const rows = toOfficeRows([
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'North', parentId: 1 },
    { id: 3, name: 'South', parentId: 1 }
  ]);
  const columns = Array.from({ length: 10 }, (_, index) => ({ id: index + 1, name: `Loan ${index + 1}` }));

  const page = (): HTMLElement => fixture.nativeElement;
  const cell = (row: number, column: number) =>
    page().querySelector<HTMLButtonElement>(`[data-cell="${row}-${column}"]`);
  const names = (selector: string) =>
    Array.from(page().querySelectorAll(selector)).map((item) => item.textContent.trim());
  const press = (row: number, column: number, key: string) => {
    cell(row, column).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        AccessMatrixComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } }
      ]
    });
    fixture = TestBed.createComponent(AccessMatrixComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('access', new AccessMap([{ fromId: 2, toId: 1 }]));
    fixture.componentRef.setInput('rowsLabel', 'Office');
    fixture.componentRef.setInput('stateLabels', {
      linked: 'Linked',
      inherited: 'Parent Office',
      open: 'All Offices',
      none: 'Not Available'
    });
    fixture.detectChanges();
  });

  it('should tell who can use each product', () => {
    expect(names('.matrix-head-count').slice(0, 2)).toEqual([
      'Linked: 1',
      'All Offices'
    ]);
    expect(cell(1, 0).getAttribute('aria-label')).toBe('North, Loan 1: Linked');
    expect(cell(2, 0).getAttribute('aria-label')).toBe('South, Loan 1: Not Available');
    expect(cell(2, 1).getAttribute('aria-label')).toBe('South, Loan 2: All Offices');
  });

  it('should tell when a mapping is not in its dates, unless it is being changed', () => {
    fixture.componentRef.setInput(
      'periods',
      new Map([
        [
          '2:1',
          'expired'
        ]
      ])
    );
    fixture.detectChanges();
    expect(cell(1, 0).getAttribute('aria-label')).toBe('North, Loan 1: Linked, labels.inputs.Expired');

    fixture.componentRef.setInput(
      'changes',
      new Map([
        [
          '2:1',
          { fromId: 2, toId: 1, type: 'remove' }
        ]
      ])
    );
    fixture.detectChanges();
    expect(cell(1, 0).getAttribute('aria-label')).toBe('North, Loan 1: Linked');
  });

  it('should page through the products', () => {
    expect(names('.matrix-head-name')).toHaveLength(8);

    fixture.componentInstance.showNextColumns();
    fixture.detectChanges();
    expect(names('.matrix-head-name')).toEqual([
      'Loan 9',
      'Loan 10'
    ]);

    fixture.componentInstance.showNextColumns();
    fixture.detectChanges();
    expect(names('.matrix-pager-count')).toEqual(['9–10 / 10']);
  });

  it('should go back to the first products when others are shown', () => {
    fixture.componentInstance.showNextColumns();
    fixture.componentRef.setInput('columns', columns.slice(0, 3));
    fixture.detectChanges();

    expect(names('.matrix-pager-count')).toEqual(['1–3 / 3']);
  });

  it('should hide the sub-offices of a closed office, but not while searching', () => {
    page().querySelector<HTMLButtonElement>('button.matrix-toggle').click();
    fixture.detectChanges();
    expect(names('.matrix-name-button')).toEqual(['Head Office']);

    fixture.componentRef.setInput('searching', true);
    fixture.detectChanges();
    expect(names('.matrix-name-button')).toHaveLength(3);
  });

  it('should show more offices on request', () => {
    const offices = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, name: `Office ${index + 1}` }));
    fixture.componentRef.setInput('rows', toOfficeRows(offices));
    fixture.detectChanges();
    expect(names('.matrix-name-button')).toHaveLength(50);

    page().querySelector<HTMLButtonElement>('.matrix-more button').click();
    fixture.detectChanges();
    expect(names('.matrix-name-button')).toHaveLength(60);
    expect(page().querySelector('.matrix-more')).toBeNull();
  });

  it('should mark the changed cells', () => {
    fixture.componentRef.setInput(
      'changes',
      new Map([
        [
          '3:2',
          { fromId: 3, toId: 2, type: 'add' }
        ],
        [
          '2:1',
          { fromId: 2, toId: 1, type: 'remove' }
        ]
      ])
    );
    fixture.detectChanges();

    expect(cell(2, 1).classList).toContain('matrix-add');
    expect(cell(1, 0).classList).toContain('matrix-remove');
  });

  it('should tell which cell, office or product was clicked', () => {
    const cellClick = jest.fn();
    const rowClick = jest.fn();
    const columnClick = jest.fn();
    fixture.componentInstance.cellClick.subscribe(cellClick);
    fixture.componentInstance.rowClick.subscribe(rowClick);
    fixture.componentInstance.columnClick.subscribe(columnClick);

    cell(1, 0).click();
    page().querySelectorAll<HTMLButtonElement>('.matrix-name-button')[2].click();
    page().querySelectorAll<HTMLButtonElement>('.matrix-head-button')[1].click();

    expect(cellClick).toHaveBeenCalledWith({ row: rows[1], column: columns[0] });
    expect(rowClick).toHaveBeenCalledWith(rows[2]);
    expect(columnClick).toHaveBeenCalledWith(columns[1]);
  });

  describe('keyboard', () => {
    const tabStops = () =>
      Array.from(page().querySelectorAll('[data-cell][tabindex="0"]')).map((item) => item.getAttribute('data-cell'));

    it('should have one cell to tab to, moved by the arrow keys', () => {
      expect(tabStops()).toEqual(['0-0']);

      press(0, 0, 'ArrowDown');
      press(1, 0, 'ArrowRight');

      expect(tabStops()).toEqual(['1-1']);
    });

    it('should stay inside the matrix', () => {
      press(0, 0, 'ArrowUp');
      expect(tabStops()).toEqual(['0-0']);

      press(0, 0, 'ArrowLeft');
      expect(tabStops()).toEqual(['0-0']);
    });

    it('should turn to the next products at the edge', () => {
      press(0, 0, 'End');
      expect(tabStops()).toEqual(['0-7']);

      press(0, 7, 'ArrowRight');
      expect(names('.matrix-pager-count')).toEqual(['9–10 / 10']);
      expect(tabStops()).toEqual(['0-0']);

      press(0, 0, 'ArrowLeft');
      expect(names('.matrix-pager-count')).toEqual(['1–8 / 10']);
      expect(tabStops()).toEqual(['0-7']);
    });

    it('should move back to the product before, also after the matrix became wider', () => {
      fixture.componentInstance.showNextColumns();
      fixture.componentInstance['width'].set(2000);
      fixture.detectChanges();
      expect(names('.matrix-pager-count')).toEqual(['9–10 / 10']);

      press(0, 0, 'ArrowLeft');
      expect(names('.matrix-pager-count')).toEqual(['1–10 / 10']);
      expect(tabStops()).toEqual(['0-7']);
    });
  });
});
