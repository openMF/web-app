/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'externalIdentifier' })
export class ExternalIdentifierPipe implements PipeTransform {
  transform(externalId: string): string {
    const limit = 20;
    if (!externalId || typeof externalId !== 'string') {
      return '';
    }

    const trimmedId = externalId.trim();
    if (!trimmedId) {
      return '';
    }

    const regexExp = /^[0-9a-fA-F]{8}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{12}$/i;

    if (regexExp.test(trimmedId)) {
      const values = trimmedId.split('-');
      return values[4];
    }

    const inputLen = trimmedId.length;
    return inputLen > limit ? trimmedId.substring(inputLen - limit, inputLen) : trimmedId;
  }
}
