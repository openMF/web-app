/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AlertService } from 'app/core/alert/alert.service';
import { environment } from 'environments/environment';
import { Subject, of, throwError } from 'rxjs';
import { ListPageHarness, createListPage } from './list-page-testing';
import { ListPageComponent, SEARCH_DEBOUNCE_MS, STACKED_LAYOUT_QUERY } from './list-page.component';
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
      {
        id: 'price',
        label: 'Price',
        value: (fruit) => `$${fruit.price}`,
        sortBy: (fruit) => fruit.price,
        searchBy: (fruit) => `${fruit.price} coins`
      },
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
    search('100 coins');
    expect(page.names()).toEqual(['Cherry']);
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
    page.select('apple');
    expect(page.panel()).toBeNull();
  });

  it('makes room for the details without replacing the rows, so the row keeps the focus', () => {
    create();
    const hidden = () =>
      Array.from(page.element.querySelectorAll('.list-page-table-compact th.list-page-hide-with-details')).map(
        (header) => page.text(header)
      );
    const row = page.rowElements()[1];
    row.focus();
    expect(hidden()).toEqual([]);
    page.click(row);
    expect(hidden()).toEqual(['Note']);
    expect(document.activeElement).toBe(row);
    page.click(row);
    expect(hidden()).toEqual([]);
    expect(document.activeElement).toBe(row);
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

  it('moves the focus back to the row when the details are closed', () => {
    create();
    page.select('apple');
    const close = page.button('labels.buttons.Close');
    close?.focus();
    expect(document.activeElement).toBe(close);
    page.click(close);
    expect(page.panel()).toBeNull();
    expect(document.activeElement).toBe(page.rowElements()[1]);
  });

  it('moves the focus to the table when the row of the closed details is on another page', () => {
    load.mockReturnValue(of(Array.from({ length: 26 }, (_, index) => ({ ...FRUITS[0], id: index + 1 }))));
    create();
    page.click(page.rowElements()[0]);
    component().paginator.nextPage();
    page.fixture.detectChanges();
    expect(page.element.querySelector('.list-page-row-selected')).toBeNull();
    const close = page.button('labels.buttons.Close');
    close?.focus();
    expect(document.activeElement).toBe(close);
    page.click(close);
    expect(page.panel()).toBeNull();
    expect(document.activeElement).toBe(page.element.querySelector('.list-page-table'));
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

    it('brings the panel into view when it is below the table', () => {
      stacked(true);
      create();
      page.select('Pear');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(page.panel());
      page.select('Pear');
      expect(page.panel()).toBeNull();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('leaves the page where it is when the panel is beside the table', () => {
      stacked(false);
      create();
      page.select('Pear');
      expect(page.panel()).not.toBeNull();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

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

  describe('with the other options', () => {
    const remove = jest.fn();
    const open = jest.fn();
    const alert = jest.fn();
    let confirmed: { delete: boolean } | undefined;

    const createBasket = (permissions?: string[]) =>
      (page = createListPage(
        BasketComponent,
        [
          { provide: MatDialog, useValue: { open } },
          { provide: AlertService, useValue: { alert } }
        ],
        permissions
      ));
    const manyFruits = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ ...FRUITS[0], id: index + 1, name: `Pear ${index + 1}` }));

    @Component({
      template: '<mifosx-list-page [config]="config" />',
      imports: [ListPageComponent],
      changeDetection: ChangeDetectionStrategy.OnPush
    })
    class BasketComponent {
      readonly config: ListPageConfig<Fruit> = {
        title: 'Basket',
        description: 'What is in the basket',
        icon: 'tags',
        load,
        create: { label: 'Add Fruit' },
        editPermission: 'UPDATE_FRUIT',
        canEdit: (fruit) => fruit.fresh,
        viewLink: (fruit) => ({ path: [
            'view',
            fruit.id
          ], queryParams: { color: fruit.color } }),
        links: [
          { label: 'Wash', icon: 'eye', path: 'wash', permission: 'WASH_FRUIT' },
          { label: 'Peel', icon: 'edit', path: 'peel' }
        ],
        delete: { label: 'Fruit', permission: 'DELETE_FRUIT', run: remove },
        columns: [
          { id: 'name', label: 'Name', value: (fruit) => fruit.name },
          { id: 'color', label: 'Color', value: (fruit) => fruit.color, badge: () => 'pending' }
        ],
        details: (fruit) => [{ title: 'About', items: [{ label: 'Note', value: fruit.note, copy: true }] }]
      };
    }

    beforeEach(() => {
      confirmed = { delete: true };
      remove.mockReset().mockReturnValue(of({ resourceId: 1 }));
      open.mockReset().mockImplementation(() => ({ afterClosed: () => of(confirmed) }));
      alert.mockReset();
    });

    it('shows the description and the colour of a pending badge', () => {
      createBasket();
      expect(page.text(page.element.querySelector('.list-page-summary-description'))).toBe('What is in the basket');
      expect(page.element.querySelectorAll('.list-page-badge-pending')).toHaveLength(3);
    });

    it('opens the pages of an item', () => {
      createBasket();
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      page.click(page.button('Wash Cherry'));
      expect(page.panel()).toBeNull();
      page.select('Pear');
      page.click(page.button('labels.buttons.View'));
      page.click(page.button('Peel'));
      page.click(page.button('labels.buttons.Edit'));
      expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
        '/view/3/wash',
        '/view/1?color=green',
        '/view/1/peel',
        '/view/1/edit'
      ]);
    });

    it('does not offer to edit an item that cannot be edited', () => {
      createBasket();
      expect(page.button('labels.buttons.Edit Cherry')).toBeUndefined();
      expect(page.button('labels.buttons.Edit Pear')).toBeDefined();
    });

    it('shows actions without a permission to everyone, and the others only to users with it', () => {
      environment.productionModeEnableRBAC = true;
      createBasket(['READ_FRUIT']);
      expect(page.button('Add Fruit')).toBeDefined();
      expect(page.button('Peel Pear')).toBeDefined();
      expect(page.button('Wash Pear')).toBeUndefined();
      expect(page.button('labels.buttons.Delete Pear')).toBeUndefined();
    });

    it('deletes an item after confirmation, without opening its details', () => {
      createBasket();
      load.mockReturnValue(of(FRUITS.slice(1)));
      page.click(page.button('labels.buttons.Delete Pear'));
      expect(open.mock.calls[0][1]).toEqual({ data: { deleteContext: 'Fruit Pear' } });
      expect(remove).toHaveBeenCalledWith(FRUITS[0]);
      expect(page.names()).toEqual([
        'apple',
        'Cherry'
      ]);
      expect(page.panel()).toBeNull();
    });

    it('closes the details of an item that is deleted from there', () => {
      createBasket();
      page.select('Pear');
      load.mockReturnValue(of(FRUITS.slice(1)));
      page.click(page.button('labels.buttons.Delete'));
      expect(page.panel()).toBeNull();
    });

    it('deletes nothing when the dialog is dismissed', () => {
      confirmed = undefined;
      createBasket();
      page.click(page.button('labels.buttons.Delete Pear'));
      expect(remove).not.toHaveBeenCalled();
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('says so when a checker has to approve the delete', () => {
      remove.mockReturnValue(of({ commandId: 7, rollbackTransaction: true }));
      createBasket();
      page.click(page.button('labels.buttons.Delete Pear'));
      expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('keeps the search, the sorting and the page after a delete', fakeAsync(() => {
      load.mockReturnValue(
        of([
          ...manyFruits(28),
          FRUITS[1]
        ])
      );
      createBasket();
      search('pear');
      tick();
      page.sort('Name');
      component().paginator.nextPage();
      page.fixture.detectChanges();
      const names = page.names();
      expect(names).toHaveLength(3);
      load.mockReturnValue(
        of(
          [
            ...manyFruits(28),
            FRUITS[1]
          ].filter((fruit) => fruit.name !== names[1])
        )
      );
      page.click(page.button(`labels.buttons.Delete ${names[1]}`));
      tick();
      page.fixture.detectChanges();
      expect(component().paginator.pageIndex).toBe(1);
      expect(page.names()).toEqual([
        names[0],
        names[2]
      ]);
    }));

    it('goes back a page when the only item on the last page is deleted', fakeAsync(() => {
      load.mockReturnValue(of(manyFruits(26)));
      createBasket();
      tick();
      component().paginator.nextPage();
      page.fixture.detectChanges();
      load.mockReturnValue(of(manyFruits(25)));
      page.click(page.button('labels.buttons.Delete Pear 26'));
      tick();
      page.fixture.detectChanges();
      expect(component().paginator.pageIndex).toBe(0);
      expect(page.names()).toHaveLength(25);
    }));

    it('offers to try again when the list cannot be loaded after a delete', () => {
      createBasket();
      load.mockReturnValue(throwError(() => new Error('500')));
      page.click(page.button('labels.buttons.Delete Pear'));
      expect(page.names()).toEqual([]);
      expect(page.button('labels.buttons.Retry')).toBeDefined();
    });

    it('offers to copy an external ID', () => {
      createBasket();
      page.select('Pear');
      expect(page.details()).toEqual(['Note: Sweet and soft']);
      expect(page.panel()!.querySelector('mifosx-external-identifier')).not.toBeNull();
    });
  });
});
