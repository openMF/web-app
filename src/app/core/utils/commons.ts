/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class Commons {
  constructor() {}

  public dynamicSort(property: string) {
    let sortOrder = 1;
    if (property[0] === '-') {
      sortOrder = -1;
      property = property.substring(1);
    }
    return (a: any, b: any) => {
      const valueA = a?.[property];
      const valueB = b?.[property];
      const aMissing = valueA === null || valueA === undefined;
      const bMissing = valueB === null || valueB === undefined;
      if (aMissing && bMissing) {
        return 0;
      }
      if (aMissing) {
        return 1;
      }
      if (bMissing) {
        return -1;
      }
      const result = valueA < valueB ? -1 : valueA > valueB ? 1 : 0;
      return result * sortOrder;
    };
  }
}
