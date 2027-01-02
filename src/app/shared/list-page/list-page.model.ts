/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Params } from '@angular/router';
import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { Observable } from 'rxjs';

/** Anything a list page can show. The ID opens its View and Edit pages. */
export interface ListItem {
  id: number;
}

/** Colour of a badge. */
export type ListBadge = 'active' | 'pending' | 'inactive';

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
  /** What the search also finds, besides the text of the cell, such as an amount without its separators. */
  searchBy?: (item: T) => string | number | null | undefined;
  /** Shows the value as a badge of this tone, also in the details panel. */
  badge?: (item: T) => ListBadge;
  /** Hides the column while the details panel is beside the table, so the others fit. */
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

/** A fact in the details panel. */
export interface ListFact {
  label: string;
  value: string | null | undefined;
  /** Offers to copy the value, for external IDs. */
  copy?: boolean;
}

/** A titled group of facts in the details panel. Facts without a value are left out. */
export interface ListDetailSection {
  /** Translation key of the title. */
  title: string;
  items: ListFact[];
}

/** Another page of an item, besides View and Edit. */
export interface ListLink {
  /** Translation key of its name. */
  label: string;
  icon: IconProp;
  /** Path of the page, after the path of the item. */
  path: string;
  /** Leave it out when every user of the list may open the page. */
  permission?: string;
}

/** Deletes an item, after the user confirms it. */
export interface ListDelete<T> {
  /** Translation key of the kind of item, shown before its name in the confirmation. */
  label: string;
  permission: string;
  run: (item: T) => Observable<unknown>;
}

/** What a list page shows. Create, View and Edit open the `create`, `:id` and `:id/edit` routes of the page. */
export interface ListPageConfig<T extends ListItem> {
  /** Translation key of the title. */
  title: string;
  /** Translation key of a line that explains what the items are for. */
  description?: string;
  icon: IconProp;
  /** Loads the items. It is called again by Retry and after an item is deleted. */
  load: () => Observable<T[]>;
  /** Leave it out when the items have no Create page, and the permission when every user of the list may create items. */
  create?: { label: string; permission?: string };
  /** Leave it out when the items have no Edit page. */
  editPermission?: string;
  /** Whether this item can be edited. Defaults to every item. */
  canEdit?: (item: T) => boolean;
  /** Where the View page of an item is, when it is not at its ID. */
  viewLink?: (item: T) => { path: (string | number)[]; queryParams?: Params };
  links?: ListLink[];
  delete?: ListDelete<T>;
  columns: ListColumn<T>[];
  filters?: ListFilter<T>[];
  details: (item: T) => ListDetailSection[];
}
