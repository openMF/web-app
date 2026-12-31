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
import { AddRoleComponent } from './add-role.component';

describe('AddRoleComponent', () => {
  const oidcServerEnabled = environment.OIDC.oidcServerEnabled;

  function submit(response: unknown) {
    const alert = jest.fn();
    const navigate = jest.fn();
    const createRole = jest.fn();
    const route = { data: of({ role: {} }) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
        { provide: SystemService, useValue: { createRole: () => of(response) } },
        { provide: AuthService, useValue: { createRole } },
        { provide: AlertService, useValue: { alert } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new AddRoleComponent());
    component.ngOnInit();
    component.roleForm.patchValue({ name: 'Teller', description: 'Handles cash' });
    component.submit();
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
    return { alert, createRole };
  }

  beforeEach(() => (environment.OIDC.oidcServerEnabled = true));
  afterEach(() => (environment.OIDC.oidcServerEnabled = oidcServerEnabled));

  it('adds a saved role to the identity provider', () => {
    const { alert, createRole } = submit({ resourceId: 5 });
    expect(createRole).toHaveBeenCalledWith(5, 'Teller', 'Handles cash');
    expect(alert).not.toHaveBeenCalled();
  });

  it('does not add a role that is waiting for approval to the identity provider', () => {
    const { alert, createRole } = submit({ commandId: 42, rollbackTransaction: true });
    expect(createRole).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
  });
});
