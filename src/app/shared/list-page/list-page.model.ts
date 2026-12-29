/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { Observable } from 'rxjs';

/** Anything a list page can show. The ID opens its View and Edit pages. */
export interface ListItem {
  id: number;
}

/** A column of the table. The functions run again when the language of the page changes. */
export interface ListColumn<T> {
  id: string;
  /** Translation key of the header. */
  label: string;
  /** Text of the cell. The first column also names the item in the details panel. */
  value: (item: T) => string;
  /** Smaller text under the value. */
  secondary?: (item: T) => string;
  /** What to sort by, when it is not the text of the cell. */
  sortBy?: (item: T) => string | number;
  /** Shows the value as a badge of this tone, also in the details panel. */
  badge?: (item: T) => 'active' | 'inactive';
  /** Leaves the column out while the details panel is open, so the others fit beside it. */
  hideWithDetails?: boolean;
}

/** A filter above the table. It is only shown when there is more than one option to choose from. */
export interface ListFilter<T> {
  id: string;
  /** Translation key of its name. */
  label: string;
  /** Chips also show how many items each option has. */
  kind: 'chips' | 'select';
  /** Value of an item, which stays the same in every language. */
  value: (item: T) => string;
  /** Name of an option. Defaults to its value. */
  optionLabel?: (value: string) => string;
  /** Options to always offer, in this order. Defaults to the values of the items. */
  options?: string[];
}

/** A titled group of facts in the details panel. Facts without a value are left out. */
export interface ListDetailSection {
  /** Translation key of the title. */
  title: string;
  items: { label: string; value: string | null | undefined }[];
}

/** What a list page shows. Create, View and Edit open the `create`, `:id` and `:id/edit` routes of the page. */
export interface ListPageConfig<T extends ListItem> {
  /** Translation key of the title. */
  title: string;
  icon: IconProp;
  /** Loads the items. It is called again by Retry. */
  load: () => Observable<T[]>;
  create: { label: string; permission: string };
  editPermission: string;
  columns: ListColumn<T>[];
  filters?: ListFilter<T>[];
  details: (item: T) => ListDetailSection[];
}
