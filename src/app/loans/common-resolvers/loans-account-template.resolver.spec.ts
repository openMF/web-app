/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { LoansService } from '../loans.service';
import { LoansAccountTemplateResolver } from './loans-account-template.resolver';

describe('LoansAccountTemplateResolver', () => {
  let resolver: LoansAccountTemplateResolver;
  let loansService: {
    getLoansAccountTemplateResource: jest.Mock;
    getJlgLoansAccountTemplateResource: jest.Mock;
  };

  const snapshot = (params: Record<string, string>, query: Record<string, string> = {}) =>
    ({
      parent: { parent: { paramMap: convertToParamMap(params) } },
      queryParamMap: convertToParamMap(query)
    }) as unknown as ActivatedRouteSnapshot;

  beforeEach(() => {
    loansService = {
      getLoansAccountTemplateResource: jest.fn(() => of({})),
      getJlgLoansAccountTemplateResource: jest.fn(() => of({}))
    };
    TestBed.configureTestingModule({
      providers: [
        LoansAccountTemplateResolver,
        { provide: LoansService, useValue: loansService }
      ]
    });
    resolver = TestBed.inject(LoansAccountTemplateResolver);
  });

  it('loads the individual template for a client', () => {
    resolver.resolve(snapshot({ clientId: '1' }));
    expect(loansService.getLoansAccountTemplateResource).toHaveBeenCalledWith('1', false);
  });

  it('loads the group template for a group', () => {
    resolver.resolve(snapshot({ groupId: '2' }));
    expect(loansService.getLoansAccountTemplateResource).toHaveBeenCalledWith('2', true);
  });

  it('loads the jlg template for a member picked on the group page', () => {
    resolver.resolve(snapshot({ groupId: '2' }, { clientId: '1' }));
    expect(loansService.getJlgLoansAccountTemplateResource).toHaveBeenCalledWith('2', '1');
    expect(loansService.getLoansAccountTemplateResource).not.toHaveBeenCalled();
  });

  it('ignores a client id in the query string on a client route', () => {
    resolver.resolve(snapshot({ clientId: '1' }, { clientId: '9' }));
    expect(loansService.getLoansAccountTemplateResource).toHaveBeenCalledWith('1', false);
    expect(loansService.getJlgLoansAccountTemplateResource).not.toHaveBeenCalled();
  });
});
