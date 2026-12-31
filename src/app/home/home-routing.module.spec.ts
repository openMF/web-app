/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ROUTES, ResolveFn, Route } from '@angular/router';
import { describe, expect, it } from '@jest/globals';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';

import { AccountingService } from '../accounting/accounting.service';
import { HomeRoutingModule } from './home-routing.module';

describe('HomeRoutingModule', () => {
  const offices = [{ id: 1, name: 'Synthetic office' }];
  const forbidden = () => throwError(() => new HttpErrorResponse({ status: 403 }));

  function resolved(filter: string, lookups: Partial<AccountingService>): Promise<unknown> {
    TestBed.configureTestingModule({
      imports: [HomeRoutingModule],
      providers: [{ provide: AccountingService, useValue: lookups }]
    });
    const route = (TestBed.inject(ROUTES).flat() as Route[])
      .flatMap((shell) => shell.children ?? [])
      .find(({ path }) => path === 'dashboard/origination');
    const resolver = route?.resolve?.[filter] as ResolveFn<unknown>;
    return firstValueFrom(
      runInInjectionContext(TestBed.inject(EnvironmentInjector), () =>
        (resolver as unknown as () => Observable<unknown>)()
      )
    );
  }

  it('opens the origination dashboard from the menu although a filter cannot be loaded', async () => {
    const lookups = { getOffices: () => of(offices), getLoanProducts: forbidden };

    await expect(resolved('offices', lookups)).resolves.toEqual(offices);
    TestBed.resetTestingModule();
    await expect(resolved('products', lookups)).resolves.toBeNull();
    TestBed.resetTestingModule();
    await expect(resolved('offices', { getOffices: forbidden })).resolves.toBeNull();
  });
});
