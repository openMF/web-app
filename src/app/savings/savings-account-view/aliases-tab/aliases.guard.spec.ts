/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { hasAliasPermission } from './aliases.guard';

describe('hasAliasPermission', () => {
  const rbac = environment.productionModeEnableRBAC;
  const user = (...permissions: string[]) =>
    ({ getCredentials: () => ({ permissions }) }) as unknown as AuthenticationService;

  beforeEach(() => (environment.productionModeEnableRBAC = true));
  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  it('needs the permission itself or a grant that includes it', () => {
    expect(hasAliasPermission(user('READ_INTERID'), 'READ_INTERID')).toBe(true);
    expect(hasAliasPermission(user('ALL_FUNCTIONS'), 'DELETE_INTERID')).toBe(true);
    expect(hasAliasPermission(user('ALL_FUNCTIONS_READ'), 'READ_INTERID')).toBe(true);
    expect(hasAliasPermission(user('ALL_FUNCTIONS_READ'), 'CREATE_INTERID')).toBe(false);
    expect(hasAliasPermission(user('READ_INTERID'), 'CREATE_INTERID')).toBe(false);
  });

  it('refuses a user without credentials', () => {
    const nobody = { getCredentials: (): null => null } as unknown as AuthenticationService;
    expect(hasAliasPermission(nobody, 'READ_INTERID')).toBe(false);
  });

  it('allows everything while permissions are not enforced', () => {
    environment.productionModeEnableRBAC = false;
    expect(hasAliasPermission(user(), 'CREATE_INTERID')).toBe(true);
  });
});
