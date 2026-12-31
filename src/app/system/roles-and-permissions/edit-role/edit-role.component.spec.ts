/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthService } from 'app/zitadel/auth.service';
import { environment } from '../../../../environments/environment';
import { SystemService } from '../../system.service';
import { EditRoleComponent } from './edit-role.component';

describe('EditRoleComponent', () => {
  const oidcServerEnabled = environment.OIDC.oidcServerEnabled;

  function submit(response: unknown) {
    const alert = jest.fn();
    const navigate = jest.fn();
    const updateRole = jest.fn();
    const route = { data: of({ role: { id: 5, name: 'Teller', description: 'Old' } }) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
        { provide: SystemService, useValue: { updateRole: () => of(response) } },
        { provide: AuthService, useValue: { updateRole } },
        { provide: AlertService, useValue: { alert } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditRoleComponent());
    component.ngOnInit();
    component.roleForm.patchValue({ name: 'Teller', description: 'Handles cash' });
    component.submit();
    expect(navigate).toHaveBeenCalledWith(['../../'], { relativeTo: route });
    return { alert, updateRole };
  }

  beforeEach(() => (environment.OIDC.oidcServerEnabled = true));
  afterEach(() => (environment.OIDC.oidcServerEnabled = oidcServerEnabled));

  it('updates a saved role in the identity provider', () => {
    const { alert, updateRole } = submit({ resourceId: 5 });
    expect(updateRole).toHaveBeenCalledWith(5, 'Teller', 'Handles cash');
    expect(alert).not.toHaveBeenCalled();
  });

  it('does not update a role in the identity provider while the change is waiting for approval', () => {
    const { alert, updateRole } = submit({ commandId: 42, rollbackTransaction: true });
    expect(updateRole).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
  });
});
