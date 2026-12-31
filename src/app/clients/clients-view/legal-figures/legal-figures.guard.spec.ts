/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Data,
  Router,
  RouterStateSnapshot,
  UrlTree,
  convertToParamMap,
  provideRouter
} from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Observable, firstValueFrom, isObservable, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Credentials } from 'app/core/authentication/credentials.model';
import { environment } from 'environments/environment';
import { ClientsService } from '../../clients.service';
import { LegalFormId } from '../../models/legal-form.enum';
import {
  LegalFigurePermission,
  hasLegalFigurePermission,
  legalFigureCompanyId,
  legalFiguresGuard
} from './legal-figures.guard';

type LegalFormClient = { id?: number; legalForm?: { id?: number } };

const ALL_LEGAL_FIGURE_PERMISSIONS: readonly LegalFigurePermission[] = [
  'READ_LEGALFIGURE',
  'CREATE_LEGALFIGURE',
  'UPDATE_LEGALFIGURE',
  'DELETE_LEGALFIGURE',
  'UPDATE_LEGALFIGURECAPITAL'
];

const WRITE_LEGAL_FIGURE_PERMISSIONS: readonly LegalFigurePermission[] = [
  'CREATE_LEGALFIGURE',
  'UPDATE_LEGALFIGURE',
  'DELETE_LEGALFIGURE',
  'UPDATE_LEGALFIGURECAPITAL'
];

describe('hasLegalFigurePermission', () => {
  it.each(ALL_LEGAL_FIGURE_PERMISSIONS)('grants exact %s permission', (permission) => {
    expect(hasLegalFigurePermission([permission], permission)).toBe(true);
  });

  it.each(ALL_LEGAL_FIGURE_PERMISSIONS)('grants %s when ALL_FUNCTIONS is present', (permission) => {
    expect(hasLegalFigurePermission(['ALL_FUNCTIONS'], permission)).toBe(true);
  });

  it('grants READ_LEGALFIGURE when ALL_FUNCTIONS_READ is present', () => {
    expect(hasLegalFigurePermission(['ALL_FUNCTIONS_READ'], 'READ_LEGALFIGURE')).toBe(true);
  });

  it.each(WRITE_LEGAL_FIGURE_PERMISSIONS)('denies %s when only ALL_FUNCTIONS_READ is present', (permission) => {
    expect(hasLegalFigurePermission(['ALL_FUNCTIONS_READ'], permission)).toBe(false);
  });

  it.each(ALL_LEGAL_FIGURE_PERMISSIONS)('denies %s when the permission is missing', (permission) => {
    expect(hasLegalFigurePermission(['READ_CLIENT'], permission)).toBe(false);
    expect(hasLegalFigurePermission([], permission)).toBe(false);
  });
});

describe('legalFigureCompanyId', () => {
  it('returns the client id for a valid entity client', () => {
    expect(legalFigureCompanyId({ id: 42, legalForm: { id: LegalFormId.ENTITY } })).toBe(42);
  });

  it.each<{ label: string; client: LegalFormClient | undefined }>([
    { label: 'undefined client', client: undefined },
    { label: 'empty client object', client: {} },
    { label: 'missing legalForm', client: { id: 42 } },
    { label: 'missing legalForm id', client: { id: 42, legalForm: {} } },
    { label: 'person legalForm', client: { id: 42, legalForm: { id: LegalFormId.PERSON } } },
    { label: 'missing id', client: { legalForm: { id: LegalFormId.ENTITY } } },
    { label: 'zero id', client: { id: 0, legalForm: { id: LegalFormId.ENTITY } } },
    { label: 'negative id', client: { id: -5, legalForm: { id: LegalFormId.ENTITY } } },
    { label: 'non-integer id', client: { id: 1.5, legalForm: { id: LegalFormId.ENTITY } } },
    { label: 'unsafe integer id', client: { id: Number.MAX_SAFE_INTEGER + 1, legalForm: { id: LegalFormId.ENTITY } } },
    { label: 'NaN id', client: { id: Number.NaN, legalForm: { id: LegalFormId.ENTITY } } }
  ])('returns null for $label', ({ client }) => {
    expect(legalFigureCompanyId(client)).toBeNull();
  });
});

describe('legalFiguresGuard', () => {
  const originalEnableLegalFigures = environment.enableLegalFigures;
  let credentials: Pick<Credentials, 'permissions'> | null;
  let getClientLegalForm: jest.Mock<(clientId: number) => Observable<LegalFormClient>>;
  let router: Router;

  beforeEach(() => {
    environment.enableLegalFigures = true;
    credentials = { permissions: ['READ_LEGALFIGURE'] };
    getClientLegalForm = jest.fn<(clientId: number) => Observable<LegalFormClient>>();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => credentials
          }
        },
        {
          provide: ClientsService,
          useValue: {
            getClientLegalForm
          }
        }
      ]
    });

    router = TestBed.inject(Router);
  });

  afterEach(() => {
    environment.enableLegalFigures = originalEnableLegalFigures;
  });

  function createRoute(clientId?: string, data: Data = {}): ActivatedRouteSnapshot {
    const params = clientId === undefined ? {} : { clientId };
    return {
      parent: {
        paramMap: convertToParamMap(params),
        data
      }
    } as unknown as ActivatedRouteSnapshot;
  }

  async function runGuard(route: ActivatedRouteSnapshot): Promise<boolean | string> {
    const result = TestBed.runInInjectionContext(() => legalFiguresGuard(route, {} as RouterStateSnapshot));
    const resolved = isObservable(result) ? await firstValueFrom(result) : await result;
    return typeof resolved === 'boolean' ? resolved : router.serializeUrl(resolved as UrlTree);
  }

  it('redirects to /clients when route has no parent', async () => {
    const route = { parent: null } as unknown as ActivatedRouteSnapshot;

    expect(await runGuard(route)).toBe('/clients');
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it.each<{ label: string; clientId?: string }>([
    { label: 'missing clientId', clientId: undefined },
    { label: 'zero clientId', clientId: '0' },
    { label: 'negative clientId', clientId: '-7' },
    { label: 'non-numeric clientId', clientId: 'abc' },
    { label: 'decimal clientId', clientId: '12.5' },
    { label: 'unsafe integer clientId', clientId: String(Number.MAX_SAFE_INTEGER + 1) }
  ])('redirects to /clients for $label', async ({ clientId }) => {
    expect(await runGuard(createRoute(clientId))).toBe('/clients');
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('redirects to client general tab when enableLegalFigures is disabled', async () => {
    environment.enableLegalFigures = false;

    expect(await runGuard(createRoute('12'))).toBe('/clients/12/general');
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('redirects to client general tab when credentials are null', async () => {
    credentials = null;

    expect(await runGuard(createRoute('12'))).toBe('/clients/12/general');
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('redirects to client general tab when READ_LEGALFIGURE permission is missing', async () => {
    credentials = { permissions: ['CREATE_LEGALFIGURE'] };

    expect(await runGuard(createRoute('12'))).toBe('/clients/12/general');
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('allows access when resolved clientViewData matches clientId and is an entity', async () => {
    const route = createRoute('12', {
      clientViewData: { id: 12, legalForm: { id: LegalFormId.ENTITY } }
    });

    expect(await runGuard(route)).toBe(true);
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('redirects to client general tab when resolved clientViewData matches clientId and is not an entity', async () => {
    const route = createRoute('12', {
      clientViewData: { id: 12, legalForm: { id: LegalFormId.PERSON } }
    });

    expect(await runGuard(route)).toBe('/clients/12/general');
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('allows access via ALL_FUNCTIONS_READ with resolved entity client', async () => {
    credentials = { permissions: ['ALL_FUNCTIONS_READ'] };
    const route = createRoute('12', {
      clientViewData: { id: 12, legalForm: { id: LegalFormId.ENTITY } }
    });

    expect(await runGuard(route)).toBe(true);
    expect(getClientLegalForm).not.toHaveBeenCalled();
  });

  it('calls ClientsService.getClientLegalForm when clientViewData is missing and allows entity client', async () => {
    getClientLegalForm.mockReturnValue(of({ id: 12, legalForm: { id: LegalFormId.ENTITY } }));

    expect(await runGuard(createRoute('12'))).toBe(true);
    expect(getClientLegalForm).toHaveBeenCalledTimes(1);
    expect(getClientLegalForm).toHaveBeenCalledWith(12);
  });

  it('calls ClientsService.getClientLegalForm when clientViewData id does not match clientId', async () => {
    getClientLegalForm.mockReturnValue(of({ id: 12, legalForm: { id: LegalFormId.ENTITY } }));
    const route = createRoute('12', {
      clientViewData: { id: 99, legalForm: { id: LegalFormId.ENTITY } }
    });

    expect(await runGuard(route)).toBe(true);
    expect(getClientLegalForm).toHaveBeenCalledTimes(1);
    expect(getClientLegalForm).toHaveBeenCalledWith(12);
  });

  it('redirects to client general tab when getClientLegalForm returns a non-entity client', async () => {
    getClientLegalForm.mockReturnValue(of({ id: 12, legalForm: { id: LegalFormId.PERSON } }));

    expect(await runGuard(createRoute('12'))).toBe('/clients/12/general');
    expect(getClientLegalForm).toHaveBeenCalledWith(12);
  });

  it('redirects to client general tab when getClientLegalForm returns a mismatched client id', async () => {
    getClientLegalForm.mockReturnValue(of({ id: 99, legalForm: { id: LegalFormId.ENTITY } }));

    expect(await runGuard(createRoute('12'))).toBe('/clients/12/general');
    expect(getClientLegalForm).toHaveBeenCalledWith(12);
  });

  it('redirects to client general tab when getClientLegalForm errors', async () => {
    getClientLegalForm.mockReturnValue(throwError(() => new Error('HTTP failure')));

    expect(await runGuard(createRoute('12'))).toBe('/clients/12/general');
    expect(getClientLegalForm).toHaveBeenCalledWith(12);
  });
});
