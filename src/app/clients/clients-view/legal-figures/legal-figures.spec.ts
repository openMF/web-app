/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, firstValueFrom, isObservable, of } from 'rxjs';
import { environment } from 'environments/environment';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from '../../clients.service';
import { distribution, documentPresentation, figureErrorCodes, removalOutcome, roleLabel } from './legal-figure-labels';
import { hasLegalFigurePermission, legalFiguresGuard } from './legal-figures.guard';
import { Summary } from './legal-figures.models';
import { LegalFiguresScope } from './legal-figures-scope';
import { LegalFiguresService } from './legal-figures.service';

function summary(companyId = 7): Summary {
  return {
    companyId,
    businessDate: '2026-12-14',
    totalActiveFigures: 105,
    roleCounts: {
      shareholders: 105,
      beneficialOwners: 0,
      attorneys: 2,
      legalRepresentatives: 2,
      boardMembers: 2,
      executives: 2
    },
    figuresWithLegalPower: 2,
    figuresWithGovernanceRole: 2,
    positions: [],
    capital: {
      status: 'KNOWN',
      totalShares: 1000,
      assignedShares: 901,
      unassignedShares: 99,
      assignedPercentage: 90.1,
      unassignedPercentage: 9.9
    },
    shareholdingDistribution: [
      { figureId: 8, displayName: 'Sample owner', personType: 'NATURAL', shares: 333, ownershipPercentage: 33.3 }
    ],
    otherShareholders: { count: 104, shares: 568, ownershipPercentage: 56.8 },
    hasBeneficialOwner: false,
    complianceSignals: {
      hasBeneficialOwner: false,
      capitalStatus: 'KNOWN',
      capitalFullyAssigned: false,
      expiredIdentifications: 0,
      expiringIdentifications: 0,
      naturalFiguresWithoutIdentification: 0,
      revokedPowers: 0
    }
  };
}

describe('Legal Figures authorization and request scope', () => {
  const flag = environment.enableLegalFigures;
  const root = '/clients/7/legal-figures';
  let service: LegalFiguresService;
  let http: HttpTestingController;
  let auth: BehaviorSubject<boolean>;
  let changeScope: Subject<void>;
  let permissions: string[];
  let tenant: string;
  let serverUrl: string;
  let sessionId: string;
  let client: { id: number; legalForm: { id: number } };
  let getClientLegalForm: ReturnType<typeof jest.fn>;

  beforeEach(() => {
    environment.enableLegalFigures = true;
    auth = new BehaviorSubject(true);
    changeScope = new Subject();
    permissions = [
      'READ_LEGALFIGURE',
      'DELETE_LEGALFIGURE'
    ];
    tenant = 'blue';
    serverUrl = 'https://test.example/api/v1';
    sessionId = 'first';
    client = { id: 7, legalForm: { id: 2 } };
    getClientLegalForm = jest.fn(() => of(client));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        LegalFiguresScope,
        { provide: ClientsService, useValue: { getClientLegalForm } },
        {
          provide: AuthenticationService,
          useValue: {
            isAuthenticated$: auth,
            getCredentials: () => ({ userId: 5, sessionId, permissions })
          }
        },
        {
          provide: SettingsService,
          useValue: {
            get serverUrl() {
              return serverUrl;
            },
            get tenantIdentifier() {
              return tenant;
            },
            apiScopeChanged$: changeScope
          }
        }
      ]
    });
    service = TestBed.inject(LegalFiguresService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    environment.enableLegalFigures = flag;
    http.verify();
  });

  it('uses READ and entity eligibility for direct links', async () => {
    const route = { parent: { paramMap: convertToParamMap({ clientId: '7' }), data: {} } } as ActivatedRouteSnapshot;
    const router = TestBed.inject(Router);
    const run = async () => {
      const result = TestBed.runInInjectionContext(() => legalFiguresGuard(route, {} as RouterStateSnapshot));
      const value = isObservable(result) ? await firstValueFrom(result) : await result;
      return typeof value === 'boolean' ? value : router.serializeUrl(value as ReturnType<Router['createUrlTree']>);
    };
    expect(await run()).toBe(true);
    client = { ...client, legalForm: { id: 1 } };
    expect(await run()).toBe('/clients/7/general');
    expect(getClientLegalForm).toHaveBeenCalledTimes(2);
    permissions = ['DELETE_LEGALFIGURE'];
    expect(await run()).toBe('/clients/7/general');
    expect(getClientLegalForm).toHaveBeenCalledTimes(2);
    expect(hasLegalFigurePermission(['ALL_FUNCTIONS_READ'], 'READ_LEGALFIGURE')).toBe(true);
    expect(hasLegalFigurePermission(['ALL_FUNCTIONS_READ'], 'DELETE_LEGALFIGURE')).toBe(false);
    permissions = ['ALL_FUNCTIONS'];
    environment.enableLegalFigures = false;
    expect(await run()).toBe('/clients/7/general');
    expect(getClientLegalForm).toHaveBeenCalledTimes(2);
  });

  it('sends bounded query parameters, a DELETE body and the supplied idempotency key', () => {
    service.list(7, { q: 'RFC Ñ', role: 'LEGAL_POWER', offset: 20, limit: 20 }).subscribe();
    const list = http.expectOne((request) => request.url === root);
    expect(list.request.params.keys().sort()).toEqual([
      'limit',
      'offset',
      'q',
      'role'
    ]);
    expect(list.request.params.get('q')).toBe('RFC Ñ');
    expect(list.request.params.get('offset')).toBe('20');
    expect(list.request.params.get('role')).toBe('LEGAL_POWER');
    expect(list.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    list.flush({ totalFilteredRecords: 0, offset: 20, limit: 20, pageItems: [] });

    const body = { version: 3, reasonId: 42, note: 'Synthetic reason', confirmLastRepresentative: true };
    service.remove(7, 8, body, 'sample-key').subscribe();
    const removal = http.expectOne({ method: 'DELETE', url: root + '/8' });
    expect(removal.request.body).toEqual(body);
    expect(removal.request.headers.get('Idempotency-Key')).toBe('sample-key');
    removal.flush({ resourceId: 8, changes: { version: 4 } });
  });

  it('shares summary work and drops old data and requests on company, tenant, server and session changes', () => {
    const scope = TestBed.inject(LegalFiguresScope);
    scope.scope$.subscribe();
    const resolved = () => ({ serverUrl, tenantIdentifier: tenant });
    scope.setCompany(7, '', resolved());
    const first = http.expectOne(root + '/summary');
    scope.setCompany(8, '', resolved());
    expect(first.cancelled).toBe(true);
    const nextUrl = '/clients/8/legal-figures/summary';
    http.expectOne(nextUrl).flush(summary(8));
    expect(scope.summary().value?.companyId).toBe(8);
    const blueTarget = resolved();
    tenant = 'green';
    changeScope.next();
    expect(scope.summary().value).toBeUndefined();
    // The company resolved for the old tenant is not reused, even after returning to that tenant.
    http.expectNone(nextUrl);
    tenant = 'blue';
    changeScope.next();
    http.expectNone(nextUrl);
    scope.setCompany(8, '', resolved());
    const oldServer = http.expectOne(nextUrl);
    serverUrl = 'https://other.example/api/v1';
    changeScope.next();
    expect(oldServer.cancelled).toBe(true);
    http.expectNone(nextUrl);
    // A client read that started before the switch completes afterwards and is rejected.
    scope.setCompany(8, '', blueTarget);
    http.expectNone(nextUrl);
    scope.setCompany(8, '', undefined);
    http.expectNone(nextUrl);
    scope.setCompany(8, '', resolved());
    http.expectOne(nextUrl).flush(summary(8));
    sessionId = 'second';
    auth.next(true);
    const oldSession = http.expectOne(nextUrl);
    auth.next(false);
    expect(oldSession.cancelled).toBe(true);
    expect(scope.summary().value).toBeUndefined();
  });
});

describe('Legal figure response presentation', () => {
  it('uses authoritative share weights, separate aggregate and unassigned capital', () => {
    const data = summary();
    expect(
      distribution(data).segments.map(({ id, width }) => [
        id,
        width
      ])
    ).toEqual([
      [
        8,
        33.3
      ],
      [
        -1,
        56.8
      ],
      [
        -2,
        9.9
      ]
    ]);
    data.capital = { ...data.capital, status: 'UNKNOWN', totalShares: null };
    expect(
      distribution(data).segments.map(({ percentage, width }) => [
        percentage,
        width
      ])
    ).toEqual([
      [
        null,
        0
      ],
      [
        null,
        0
      ]
    ]);
  });

  it.each([
    [
      'IDENTIFICATION',
      'VALID',
      'OK',
      'identificationValid',
      'ok'
    ],
    [
      'IDENTIFICATION',
      'EXPIRING',
      'WARNING',
      'identificationExpiring',
      'warning'
    ],
    [
      'IDENTIFICATION',
      'EXPIRED',
      'CRITICAL',
      'identificationExpired',
      'critical'
    ],
    [
      'IDENTIFICATION',
      'NON_EXPIRING',
      'OK',
      'identificationNonExpiring',
      'ok'
    ],
    [
      'POWER_OF_ATTORNEY',
      'VALID',
      'OK',
      'powerValid',
      'ok'
    ],
    [
      'POWER_OF_ATTORNEY',
      'REVOKED',
      'CRITICAL',
      'powerRevoked',
      'critical'
    ],
    [
      'CONSTITUTION',
      'RECORDED',
      'INFO',
      'constitutionRecorded',
      'info'
    ],
    [
      'CONSTITUTION',
      'FUTURE',
      'OK',
      'documentUnknown',
      'info'
    ]
  ])('displays %s %s as supplied by the server', (type, statusCode, severity, key, tone) => {
    const result = documentPresentation({
      type,
      statusCode,
      severity,
      expiryDate: '2031-08-01',
      referenceDate: '2020-03-01',
      daysRemaining: 12,
      params: { idType: 'INE', deedNumber: 'AX-003' }
    });
    expect(result).toMatchObject({ key: 'labels.legalFigures.' + key, tone, days: 12, year: '2031', deed: 'AX-003' });
  });

  it('uses backend gender codes and falls back to a neutral description for unknown roles', () => {
    expect(roleLabel('BENEFICIAL_OWNER', { id: 9, code: 'Femenino' })).toBe(
      'labels.legalFigures.beneficialOwnerFemale'
    );
    expect(roleLabel('FUTURE_ROLE')).toBe('labels.legalFigures.unknownRole');
  });

  it('distinguishes pending, committed and unrecognized responses and reads stable validation codes', () => {
    expect(removalOutcome({ commandId: 421 }, 8)).toBe('pending');
    expect(removalOutcome({ commandId: 421, resourceId: 8, rollbackTransaction: true }, 8)).toBe('pending');
    expect(removalOutcome({ commandId: 421, resourceId: 9 }, 8)).toBe('uncertain');
    expect(removalOutcome({ commandId: 421, resourceId: 8, changes: { version: 4 } }, 8)).toBe('committed');
    expect(removalOutcome({ resourceId: 9 }, 8)).toBe('uncertain');
    const code = 'error.msg.legal.figure.removal.note.required';
    expect(
      figureErrorCodes(
        new HttpErrorResponse({ status: 400, error: { errors: [{ userMessageGlobalisationCode: code }] } })
      )
    ).toContain(code);
  });
});
