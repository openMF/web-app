/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { CheckerInboxCountService } from '../checker-inbox-count.service';
import { InvalidMakerCheckerResponse, TasksService } from '../tasks.service';
import { GetMakerCheckers, ResolvedMakerCheckers } from './getmakercheckers.resolver';
import { MakerCheckerTemplate } from './makerCheckerTemplate.resolver';

describe('Checker inbox route resolvers', () => {
  let getMakerCheckerData: jest.Mock;
  let getMakerCheckerTemplate: jest.Mock;

  beforeEach(() => {
    getMakerCheckerData = jest.fn();
    getMakerCheckerTemplate = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        GetMakerCheckers,
        MakerCheckerTemplate,
        { provide: TasksService, useValue: { getMakerCheckerData, getMakerCheckerTemplate } },
        { provide: CheckerInboxCountService, useValue: { scope: () => 'session-one' } }
      ]
    });
  });

  function resolved<T>(source: Observable<T>): T {
    let value: T;
    source.subscribe((result) => (value = result));
    return value;
  }

  it('reads every pending request once, without filters, for the current session scope', () => {
    const rows = [{ id: 23, actionName: 'UPDATE', entityName: 'CLIENT' }];
    getMakerCheckerData.mockReturnValue(of(rows));
    expect(resolved(TestBed.inject(GetMakerCheckers).resolve())).toEqual({ scope: 'session-one', rows });
    expect(getMakerCheckerData).toHaveBeenCalledTimes(1);
    expect(getMakerCheckerData).toHaveBeenCalledWith();
  });

  it.each([
    [
      'load',
      { status: 503 }
    ],
    [
      'load',
      { status: 0 }
    ],
    [
      'forbidden',
      { status: 403 }
    ],
    [
      'invalid',
      new InvalidMakerCheckerResponse()
    ]
  ])(
    'opens the inbox with a %s failure instead of cancelling the navigation or showing it as empty',
    (failure, error) => {
      getMakerCheckerData.mockReturnValue(throwError(() => error));
      const result: ResolvedMakerCheckers = resolved(TestBed.inject(GetMakerCheckers).resolve());
      expect(result).toEqual({ scope: 'session-one', rows: [], failure });
    }
  );

  it('keeps the inbox reachable with unrestricted filters when the search template fails', () => {
    getMakerCheckerTemplate.mockReturnValue(throwError(() => ({ status: 500 })));
    expect(resolved(TestBed.inject(MakerCheckerTemplate).resolve())).toEqual({});
  });
});
