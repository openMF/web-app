/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { environment } from 'environments/environment';
import { Subject, of, throwError } from 'rxjs';
import { ListPageHarness, createListPage } from './list-page-testing';
import { ListPageComponent, SEARCH_DEBOUNCE_MS } from './list-page.component';
import { ListPageConfig } from './list-page.model';

interface Fruit {
  id: number;
  name: string;
  price: number;
  color: string;
  fresh: boolean;
  note?: string;
}

const FRUITS: Fruit[] = [
  { id: 1, name: 'Pear', price: 9, color: 'green', fresh: true, note: 'Sweet and soft' },
  { id: 2, name: 'apple', price: 10, color: 'red', fresh: true },
  { id: 3, name: 'Cherry', price: 100, color: 'red', fresh: false }
];

const load = jest.fn();

@Component({
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
class FruitsComponent {
  private translateService = inject(TranslateService);

  readonly config: ListPageConfig<Fruit> = {
    title: 'Fruits',
    icon: 'tags',
    load,
    create: { label: 'Create Fruit', permission: 'CREATE_FRUIT' },
    editPermission: 'UPDATE_FRUIT',
    columns: [
      { id: 'name', label: 'Name', value: (fruit) => fruit.name, secondary: (fruit) => fruit.color },
      { id: 'price', label: 'Price', value: (fruit) => `$${fruit.price}`, sortBy: (fruit) => fruit.price },
      { id: 'note', label: 'Note', value: (fruit) => fruit.note ?? '', hideWithDetails: true },
      {
        id: 'status',
        label: 'Status',
        value: (fruit) => this.translateService.instant(fruit.fresh ? 'fresh' : 'old'),
        badge: (fruit) => (fruit.fresh ? 'active' : 'inactive')
      }
    ],
    filters: [
      { id: 'color', label: 'Color', kind: 'select', value: (fruit) => fruit.color },
      {
        id: 'status',
        label: 'Status',
        kind: 'chips',
        value: (fruit) => (fruit.fresh ? 'fresh' : 'old'),
        options: [
          'fresh',
          'old'
        ]
      }
    ],
    details: (fruit) => [
      {
        title: 'About',
        items: [
          { label: 'Price', value: `$${fruit.price}` },
          { label: 'Note', value: fruit.note }
        ]
      },
      { title: 'Notes', items: [{ label: 'Note', value: fruit.note }] }
    ]
  };
}

describe('ListPageComponent', () => {
  let page: ListPageHarness;
  const enableRBAC = environment.productionModeEnableRBAC;

  const create = (permissions?: string[]) => (page = createListPage(FruitsComponent, [], permissions));
  const component = () => page.fixture.debugElement.children[0].componentInstance as ListPageComponent<Fruit>;
  const chips = () => Array.from(page.element.querySelectorAll<HTMLElement>('mat-chip-option'));
  const chipTexts = () => chips().map((chip) => page.text(chip));
  const selectedChip = () => page.text(page.element.querySelector('.mat-mdc-chip-selected'));
  const clickChip = (index: number) => page.click(chips()[index].querySelector('button')!);
  const search = (text: string) => {
    component().searchControl.setValue(text);
    tick(SEARCH_DEBOUNCE_MS);
    page.fixture.detectChanges();
  };
  const chooseColor = (color: string) => {
    component()
      .filters()
      .find((filter) => filter.id === 'color')!
      .control.setValue(color);
    page.fixture.detectChanges();
  };

  beforeEach(() => {
    load.mockReset().mockReturnValue(of(FRUITS));
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  it('shows the total and the items', () => {
    create();
    expect(page.text(page.element.querySelector('.list-page-summary-count'))).toBe('labels.inputs.Total: 3');
    expect(page.rows()).toEqual([
      [
        'Pear green',
        '$9',
        'Sweet and soft',
        'fresh'
      ],
      [
        'apple red',
        '$10',
        '–',
        'fresh'
      ],
      [
        'Cherry red',
        '$100',
        '–',
        'old'
      ]
    ]);
  });

  it('sorts by the text of a column without case, or by what the column gives', () => {
    create();
    page.sort('Name');
    expect(page.names()).toEqual([
      'apple',
      'Cherry',
      'Pear'
    ]);
    page.sort('Price');
    expect(page.names()).toEqual([
      'Pear',
      'apple',
      'Cherry'
    ]);
  });

  it('searches the columns and the details', fakeAsync(() => {
    create();
    search('RED $100');
    expect(page.names()).toEqual(['Cherry']);
    search('soft');
    expect(page.names()).toEqual(['Pear']);
  }));

  it('combines the filters, and counts what each chip would show', () => {
    create();
    expect(chipTexts()).toEqual([
      'labels.text.All 3',
      'fresh 2',
      'old 1'
    ]);
    chooseColor('red');
    expect(chipTexts()).toEqual([
      'labels.text.All 2',
      'fresh 1',
      'old 1'
    ]);
    clickChip(1);
    expect(page.names()).toEqual(['apple']);
    expect(chipTexts()).toEqual([
      'labels.text.All 2',
      'fresh 1',
      'old 1'
    ]);
  });

  it('selects All again when the selected chip is clicked', () => {
    create();
    clickChip(1);
    clickChip(1);
    expect(selectedChip()).toBe('labels.text.All 3');
    clickChip(0);
    expect(selectedChip()).toBe('labels.text.All 3');
    expect(page.names()).toHaveLength(3);
  });

  it('leaves out a filter with a single option', () => {
    load.mockReturnValue(of(FRUITS.slice(1)));
    create();
    expect(page.element.querySelector('.list-page-toolbar mat-select')).toBeNull();
    expect(
      component()
        .filters()
        .map((filter) => filter.id)
    ).toEqual(['status']);
  });

  it('offers to clear the filters when nothing matches', fakeAsync(() => {
    create();
    chooseColor('green');
    search('nothing like this');
    expect(page.text(page.element.querySelector('.list-page-message p'))).toBe(
      'labels.inputs.No records match the selected filter'
    );
    page.click(page.button('labels.buttons.Clear filters'));
    tick(SEARCH_DEBOUNCE_MS);
    page.fixture.detectChanges();
    expect(page.names()).toHaveLength(3);
  }));

  it('returns to the first page when the filters change', () => {
    load.mockReturnValue(of(Array.from({ length: 60 }, (_, index) => ({ ...FRUITS[index % 3], id: index + 1 }))));
    create();
    component().paginator.nextPage();
    clickChip(1);
    expect(component().paginator.pageIndex).toBe(0);
  });

  it('says so when there are no items', () => {
    load.mockReturnValue(of([]));
    create();
    expect(page.text(page.element.querySelector('.list-page-message'))).toBe('labels.text.No data found');
  });

  it('shows progress while loading', () => {
    const items = new Subject<Fruit[]>();
    load.mockReturnValue(items);
    create();
    expect(page.element.querySelector('mat-progress-bar')).not.toBeNull();
    expect(page.element.querySelector('.list-page-message')).toBeNull();
    items.next(FRUITS);
    page.fixture.detectChanges();
    expect(page.element.querySelector('mat-progress-bar')).toBeNull();
    expect(page.names()).toHaveLength(3);
  });

  it('offers to try again when the items cannot be loaded', () => {
    load.mockReturnValueOnce(throwError(() => new Error('500')));
    create();
    expect(page.text(page.element.querySelector('[role="alert"] p'))).toBe('labels.text.Failed to load');
    expect(page.text(page.element.querySelector('.list-page-summary-count'))).toBe('labels.inputs.Total: –');
    page.click(page.button('labels.buttons.Retry'));
    expect(page.element.querySelector('[role="alert"]')).toBeNull();
    expect(page.names()).toHaveLength(3);
  });

  it('opens the details beside the table, without empty facts or sections', () => {
    create();
    page.select('apple');
    expect(page.text(page.panel()!.querySelector('h3'))).toBe('apple');
    expect(page.text(page.panel()!.querySelector('.list-page-badge'))).toBe('fresh');
    expect(page.details()).toEqual(['Price: $10']);
    expect(page.panel()!.querySelectorAll('h4')).toHaveLength(1);
    expect(page.headers()).not.toContain('Note');
    page.select('apple');
    expect(page.panel()).toBeNull();
    expect(page.headers()).toContain('Note');
  });

  it('closes the details when the search or filters hide the item, and keeps them closed when it is back', fakeAsync(() => {
    create();
    page.select('Pear');
    chooseColor('green');
    expect(page.panel()).not.toBeNull();
    chooseColor('red');
    expect(page.panel()).toBeNull();
    chooseColor('');
    expect(page.names()).toContain('Pear');
    expect(page.panel()).toBeNull();
    page.select('Pear');
    search('cherry');
    expect(page.panel()).toBeNull();
    search('');
    expect(page.names()).toContain('Pear');
    expect(page.panel()).toBeNull();
  }));

  it('opens the details with Enter and Space, and closes them with the button', () => {
    create();
    for (const key of [
      'Enter',
      ' '
    ]) {
      page.rowElements()[0].dispatchEvent(new KeyboardEvent('keydown', { key }));
      page.fixture.detectChanges();
      expect(page.details()).toEqual([
        'Price: $9',
        'Note: Sweet and soft',
        'Note: Sweet and soft'
      ]);
      page.click(page.button('labels.buttons.Close'));
      expect(page.panel()).toBeNull();
    }
  });

  it('opens the Create, View and Edit pages', () => {
    create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.click(page.button('labels.buttons.Edit apple'));
    expect(page.panel()).toBeNull();
    page.select('Pear');
    page.click(page.button('labels.buttons.View'));
    page.click(page.button('labels.buttons.Edit'));
    page.click(page.button('Create Fruit'));
    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/2/edit',
      '/1',
      '/1/edit',
      '/create'
    ]);
  });

  it('hides Create and Edit from users without the permissions', () => {
    environment.productionModeEnableRBAC = true;
    create(['READ_FRUIT']);
    page.select('Pear');
    expect(page.button('Create Fruit')).toBeUndefined();
    expect(page.button('labels.buttons.Edit Pear')).toBeUndefined();
    expect(page.button('labels.buttons.Edit')).toBeUndefined();
    expect(page.button('labels.buttons.View')).toBeDefined();
  });

  it('translates the rows again when the language changes', () => {
    create();
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('es', { fresh: 'fresco', old: 'viejo' });
    translateService.use('es');
    page.fixture.detectChanges();
    expect(page.rows().map((row) => row[3])).toEqual([
      'fresco',
      'fresco',
      'viejo'
    ]);
  });
});
