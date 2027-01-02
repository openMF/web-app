/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { UntypedFormGroup } from '@angular/forms';

/** Fineract's PREFIX_SHORT_NAME account number prefix type. */
const PREFIX_SHORT_NAME = 401;

/** Enable the prefix text only when the selected type requires it. */
export function syncPrefixCharacter(form: UntypedFormGroup): void {
  const prefixType = form.get('prefixType');
  const prefixCharacter = form.get('prefixCharacter');
  const update = (type: number) => {
    if (type === PREFIX_SHORT_NAME) {
      prefixCharacter.enable();
    } else {
      prefixCharacter.reset('', { emitEvent: false });
      prefixCharacter.disable();
    }
  };
  update(prefixType.value);
  prefixType.valueChanges.subscribe(update);
}
