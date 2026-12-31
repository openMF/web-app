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

import { AlertService } from '../alert/alert.service';
import { AuthenticationService } from '../authentication/authentication.service';
import { isPendingApproval, PendingApprovalService } from './pending-approval.service';

describe('isPendingApproval', () => {
  it.each([
    [
      'a command queued for a checker (Fineract answer to a maker)',
      { commandId: 323, rollbackTransaction: true }
    ],
    [
      'a queued command that still names the resource',
      { commandId: 12, resourceId: 7, rollbackTransaction: true }
    ],
    [
      'a command ID without a resource',
      { commandId: 5 }
    ]
  ])('is true for %s', (_label, response) => {
    expect(isPendingApproval(response)).toBe(true);
  });

  it.each([
    [
      'a created record',
      { officeId: 1, clientId: 16, resourceId: 16 }
    ],
    [
      'a created record that also carries its command ID',
      { commandId: 9, resourceId: 3 }
    ],
    [
      'a data table created by name',
      { resourceIdentifier: 'm_extra' }
    ],
    [
      'an explicit rollbackTransaction false',
      { resourceId: 4, rollbackTransaction: false }
    ],
    [
      'an empty body',
      {}
    ],
    [
      'null',
      null
    ],
    [
      'undefined',
      undefined
    ],
    [
      'a string',
      'ok'
    ]
  ])('is false for %s', (_label, response) => {
    expect(isPendingApproval(response)).toBe(false);
  });
});

describe('PendingApprovalService', () => {
  let service: PendingApprovalService;
  let alert: jest.Mock;
  let navigate: jest.Mock;
  let instant: jest.Mock;
  let credentials: { authenticated: boolean; userId: number; permissions: string[] };

  beforeEach(() => {
    credentials = { authenticated: true, userId: 5, permissions: [] };
    alert = jest.fn();
    navigate = jest.fn().mockResolvedValue(true);
    instant = jest.fn((key: string, params?: { commandId?: unknown }) => (params ? `${key} ${params.commandId}` : key));
    TestBed.configureTestingModule({
      providers: [
        PendingApprovalService,
        { provide: AlertService, useValue: { alert } },
        { provide: Router, useValue: { navigate } },
        { provide: TranslateService, useValue: { instant } },
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } }
      ]
    });
    service = TestBed.inject(PendingApprovalService);
  });

  it('lets the caller open a created record', () => {
    expect(service.handle({ resourceId: 16 }, ['../'])).toBe(false);
    expect(alert).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('reports a queued command with its request number and opens the fallback route', () => {
    const route = {} as ActivatedRoute;

    expect(service.handle({ commandId: 323, rollbackTransaction: true }, ['../'], { relativeTo: route })).toBe(true);

    expect(instant).toHaveBeenCalledWith('labels.text.Request sent for approval', { commandId: 323 });
    expect(alert).toHaveBeenCalledWith({
      type: 'Pending Approval',
      message: 'labels.text.Request sent for approval 323'
    });
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });

  it('reports a queued command without a request number using the generic message', () => {
    expect(service.handle({ resourceId: 7, rollbackTransaction: true }, ['/groups'])).toBe(true);

    expect(alert).toHaveBeenCalledWith({ type: 'Pending Approval', message: 'labels.text.Sent for approval' });
    expect(navigate).toHaveBeenCalledWith(['/groups'], undefined);
  });

  it('stays on the page when no fallback route is given', () => {
    expect(service.handle({ commandId: 4, rollbackTransaction: true })).toBe(true);

    expect(alert).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('links a user who can read audit trails to their requests awaiting approval', () => {
    credentials.permissions = ['READ_AUDIT'];

    expect(service.handle({ commandId: 323, rollbackTransaction: true })).toBe(true);

    expect(alert).toHaveBeenCalledWith({
      type: 'Pending Approval',
      message: 'labels.text.Request sent for approval 323',
      action: {
        label: 'labels.buttons.View My Requests',
        commands: ['/system/audit-trails'],
        queryParams: { makerId: '5', status: '2' }
      }
    });
  });

  it('raises no alert and no link for a command that ran', () => {
    credentials.permissions = ['READ_AUDIT'];

    expect(service.handle({ commandId: 9, resourceId: 3 })).toBe(false);

    expect(alert).not.toHaveBeenCalled();
  });
});
