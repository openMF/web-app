/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Validators } from '@angular/forms';

/**
 * For names: the first character must be a letter of any alphabet, so "Ángel" and "कुमारी" are accepted,
 * and "1st" and "_x" are not. The error key is `pattern`.
 */
export const startsWithLetterValidator = Validators.pattern(/^\p{L}/u);
