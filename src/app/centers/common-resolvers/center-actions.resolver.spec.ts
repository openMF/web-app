/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { CentersService } from '../centers.service';
import { CenterActionsResolver } from './center-actions.resolver';

describe('CenterActionsResolver', () => {
  let resolver: CenterActionsResolver;
  let centersService: jest.Mocked<CentersService>;

  const routeWithAction = (action: string) =>
    ({ paramMap: convertToParamMap({ action, centerId: '31' }) }) as unknown as ActivatedRouteSnapshot;

  beforeEach(() => {
    centersService = {
      getCenterCommandTemplate: jest.fn(() => of({ closureReasons: [{ id: 64, name: 'Moved away' }] }))
    } as any;

    TestBed.configureTestingModule({
      providers: [
        CenterActionsResolver,
        { provide: CentersService, useValue: centersService }
      ]
    });

    resolver = TestBed.inject(CenterActionsResolver);
  });

  it('loads the close template with the closure reasons for the Close action', () => {
    const emitted: any[] = [];

    resolver.resolve(routeWithAction('Close')).subscribe((data) => emitted.push(data));

    expect(centersService.getCenterCommandTemplate).toHaveBeenCalledWith('close');
    expect(emitted).toEqual([{ closureReasons: [{ id: 64, name: 'Moved away' }] }]);
  });
});
