/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// The savings-plugin status endpoint returns a screening decision, not a posting
// authorization. Its native Fineract enforcement and atomic evidence binding
// are still pending. This release therefore holds all plugin-protected writes.
export const TELLER_AML_POSTING_AVAILABLE: boolean = false;
