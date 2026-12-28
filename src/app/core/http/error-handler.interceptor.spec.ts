/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { OfficeDisabledService } from './office-disabled.service';
import { Subject, of, throwError } from 'rxjs';
import { HttpContext, HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { TranslateDefaultParser, TranslateService } from '@ngx-translate/core';

import { AlertService } from '../alert/alert.service';
import { AuthenticationService } from '../authentication/authentication.service';
import { currentSessionEpoch, nextSessionEpoch } from '../authentication/session-epoch';
import { ErrorHandlerInterceptor, HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from './error-handler.interceptor';
import { BRANDING_API_PATH } from 'app/shared/theme-picker/theme.model';
import { ACCOUNT_MANAGEMENT_REQUEST } from './account-management-request';
import { environment } from '../../../environments/environment';
import enTranslations from '../../../assets/translations/en-US.json';

describe('ErrorHandlerInterceptor', () => {
  let interceptor: ErrorHandlerInterceptor;
  let alert: jest.Mock;

  /**
   * Drives the interceptor's error path for the given URL.
   * @returns 'errored' when the failure is passed through silently, 'threw'
   * when the interceptor rethrows after alerting.
   */
  function intercept(
    url: string,
    status: number,
    method: 'GET' | 'PUT' | 'POST' = 'GET',
    error: unknown = { defaultUserMessage: 'boom' }
  ): string {
    const request = method === 'GET' ? new HttpRequest('GET', url) : new HttpRequest(method, url, {});
    const response = new HttpErrorResponse({ status, url, error });
    try {
      let outcome = 'none';
      (interceptor as any).handleError(response, request).subscribe({ error: () => (outcome = 'errored') });
      return outcome;
    } catch {
      return 'threw';
    }
  }

  it.each([
    400,
    403,
    404,
    409,
    422,
    500
  ])('keeps account-management status %s out of raw error alerts and logs', (status) => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(
      intercept('/savings/planned-savings/clients/7/pockets', status, 'GET', {
        defaultUserMessage: 'SQL private account details'
      })
    ).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
  it('preserves native account failures for safe scoped rendering and retains the 401 session alert', () => {
    const request = new HttpRequest('GET', '/savingsaccounts/18', {
      context: new HttpContext().set(ACCOUNT_MANAGEMENT_REQUEST, true)
    });
    const response = new HttpErrorResponse({ status: 401, error: { defaultUserMessage: 'private internals' } });
    let result: unknown;
    interceptor
      .intercept(request, { handle: () => throwError(() => response) })
      .subscribe({ error: (error) => (result = error) });
    expect(result).toBe(response);
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
  });
  it.each([
    '/savingsaccounts/42?command=activate',
    '/savingsaccounts/42/transactions/7?command=modify'
  ])('renders known BE-06 business errors safely for workflows without inline handling (%s)', (url) => {
    const error = {
      errors: [
        {
          userMessageGlobalisationCode: 'error.msg.savings.product.transaction.deposits.disabled',
          defaultUserMessage: 'private stack trace'
        }
      ]
    };
    expect(intercept(url, 403, 'POST', error)).toBe('errored');
    expect(alert).toHaveBeenCalledWith({
      type: 'FinancialControls.TransactionRejected',
      message: 'FinancialControls.Errors.deposits.disabled'
    });
  });
  it.each([
    '/savingsaccounts/42/transactions?command=deposit',
    '/fineract-provider/api/v1/savingsaccounts/42/transactions?command=withdrawal',
    '/base-teller/withdrawals',
    '/fineract-provider/api/v2/base-teller/account-transfers'
  ])('leaves known restrictions to the local transaction message for %s', (url) => {
    const request = new HttpRequest('POST', url, {});
    const response = new HttpErrorResponse({
      status: 403,
      url,
      error: {
        errors: [{ userMessageGlobalisationCode: 'error.msg.savings.product.transaction.withdrawals.disabled' }]
      }
    });
    const log = jest.spyOn(console, 'error');
    let received: unknown;
    interceptor
      .intercept(request, { handle: () => throwError(() => response) })
      .subscribe({ error: (error: unknown) => (received = error) });
    expect(received).toBe(response);
    expect(alert).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
  it('lets monthly diagnostics handle malformed backend errors without logging server messages', () => {
    const log = jest.spyOn(console, 'error');
    expect(intercept('/savings/monthly-fees/runs', 500, 'POST', 'private SQL')).toBe('errored');
    expect(log).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it.each([
    0,
    400,
    401,
    403,
    404,
    409,
    422,
    500,
    502,
    503
  ])('keeps ANPA exceptions local and sanitized (HTTP %s)', (status) => {
    const log = jest.spyOn(console, 'error');
    expect(
      intercept(
        '/fineract-provider/api/v1/loans/anpa-writeoff/loans/2/adjustment-proposals',
        status,
        'POST',
        'private Java exception'
      )
    ).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('reports only disabled-office write errors and preserves the local rejection', () => {
    const listener = jest.fn();
    const sub = TestBed.inject(OfficeDisabledService).rejections.subscribe(listener);
    const code = 'error.msg.office.disabled';
    for (const [
      method,
      body
    ] of [
      [
        'GET',
        { userMessageGlobalisationCode: code }
      ],
      [
        'POST',
        { userMessageGlobalisationCode: 'error.msg.office.active.children' }
      ],
      [
        'POST',
        { errors: [{ userMessageGlobalisationCode: code, defaultUserMessage: 'Office 7 is disabled.' }] }
      ]
    ] as const) {
      const request = new HttpRequest(method, '/v2/base-teller/test', null, {
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
      });
      const response = new HttpErrorResponse({ status: 403, error: body });
      const reject = jest.fn();
      interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({ error: reject });
      expect(reject).toHaveBeenCalledWith(response);
    }
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('7');
    sub.unsubscribe();
  });

  beforeEach(() => {
    alert = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        ErrorHandlerInterceptor,
        { provide: AlertService, useValue: { alert } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    interceptor = TestBed.inject(ErrorHandlerInterceptor);
  });

  it.each([
    0,
    400,
    401,
    403,
    404,
    500
  ])('keeps vault failures local and safe (HTTP %s)', (status) => {
    const log = jest.spyOn(console, 'error');
    expect(intercept('/fineract-provider/api/v2/base-teller/vault/context', status, 'GET', 'sensitive SQL')).toBe(
      'errored'
    );
    expect(log).not.toHaveBeenCalled();
    if (status !== 401) expect(alert).not.toHaveBeenCalled();
    else
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.error.auth.sessionExpired.type',
        message: 'errors.error.auth.sessionExpired.message'
      });
    log.mockRestore();
  });
  it.each([
    0,
    400,
    403,
    409,
    422,
    500
  ])('keeps vault preview diagnostics out of logs and global alerts (HTTP %s)', (status) => {
    const log = jest.spyOn(console, 'error');
    expect(
      intercept(
        '/fineract-provider/api/v2/base-teller/vault-cash-deposits/preview',
        status,
        'POST',
        'private SQL token'
      )
    ).toBe('errored');
    expect(log).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it.each([
    0,
    400,
    403,
    409,
    500
  ])('keeps pickup error bodies out of generic alerts and logging (HTTP %s)', (status) => {
    const log = jest.spyOn(console, 'error');
    const warn = jest.spyOn(console, 'warn');
    expect(
      intercept('/fineract-provider/api/v2/base-teller/cash-drawer-pickups', status, 'POST', {
        developerMessage: 'sensitive credential or SQL text'
      })
    ).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
  });

  it.each([
    '/v2/base-teller/cash-drawer-pickups/context',
    'https://gateway.example.test/custom/base-teller/cash-drawer-pickups'
  ])('shows a safe session-expired alert for pickup 401 at %s', (url) => {
    const log = jest.spyOn(console, 'error');
    expect(intercept(url, 401, 'POST', { developerMessage: 'sensitive server error' })).toBe('errored');
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it.each([
    { userMessageGlobalisationCode: 'authorization.invalid' },
    { errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.pickup.authorization.invalid' }] },
    JSON.stringify({ errors: [{ userMessageGlobalisationCode: 'authorization.invalid' }] })
  ])('keeps pickup authorization 401 failures local without a session-expired alert', (body) => {
    expect(intercept('/v2/base-teller/cash-drawer-pickups', 401, 'POST', body)).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
  });

  it.each([
    0,
    400,
    403,
    409,
    500
  ])('lets account transfers render safe local errors (HTTP %s)', (status) => {
    const log = jest.spyOn(console, 'error');
    expect(
      intercept(
        '/fineract-provider/api/v2/base-teller/account-transfers/preview',
        status,
        'POST',
        'java.sql private trace'
      )
    ).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('uses a safe session-expired alert for account transfer authentication errors', () => {
    const log = jest.spyOn(console, 'error');
    expect(intercept('/v2/base-teller/account-transfers/context', 401, 'GET', 'private server trace')).toBe('errored');
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it.each([
    0,
    400,
    403,
    409,
    500
  ])('keeps withdrawal identification and server error text out of shared logs and alerts (HTTP %s)', (status) => {
    const log = jest.spyOn(console, 'error');
    expect(
      intercept('/v2/base-teller/withdrawals/preview', status, 'POST', {
        developerMessage: 'private identification and SQL'
      })
    ).toBe('errored');
    expect(log).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    log.mockRestore();
  });

  const cashExchangeUrls = [
    '/base-teller/cash-exchanges/preview',
    'https://gateway.example.test/custom/path/base-teller/cash-exchanges/preview'
  ];

  it.each(cashExchangeUrls)('lets Cash Exchange map backend errors at %s', (url) => {
    expect(intercept(url, 403)).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
  });

  it.each(cashExchangeUrls)('still alerts when a Cash Exchange request at %s finds an expired session', (url) => {
    expect(intercept(url, 401)).toBe('errored');
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
  });

  it('does not mistake a similarly named endpoint for Cash Exchange', () => {
    expect(intercept('/base-teller/cash-exchanges-history', 403)).toBe('threw');
    expect(alert).toHaveBeenCalled();
  });

  const closingUrls = [
    '/base-teller/end-of-day-closing',
    'https://gateway.example.test/custom/path/base-teller/end-of-day-closing/preview'
  ];

  it.each(closingUrls)('keeps closing authorization failures local at %s', (url) => {
    const error = { errors: [{ userMessageGlobalisationCode: 'authorization.invalid' }] };
    expect(intercept(url, 401, 'POST', error)).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
  });

  it.each(closingUrls)('alerts for an expired closing session at %s', (url) => {
    expect(intercept(url, 401)).toBe('errored');
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
  });

  it('keeps serialized closing authorization failures local', () => {
    const error = JSON.stringify({ userMessageGlobalisationCode: 'authorization.required' });
    expect(intercept('/base-teller/end-of-day-closing', 401, 'POST', error)).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
  });

  it('leaves opt-in inline errors to the caller without a duplicate global alert', () => {
    const request = new HttpRequest('GET', '/v1/investment-products/41/rates/draft', {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
    const response = new HttpErrorResponse({ status: 403 });
    let received: unknown;
    interceptor
      .intercept(request, { handle: () => throwError(() => response) })
      .subscribe({ error: (error) => (received = error) });
    expect(received).toBe(response);
    expect(alert).not.toHaveBeenCalled();
  });

  it.each([
    '/v2/base-teller/cash-allocations/context',
    '/v2/base-teller/cash-allocations/preview',
    '/v2/base-teller/cash-allocations',
    '/v2/base-teller/cash-allocations/77',
    '/v2/base-teller/cash-allocations/77/receipt',
    '/v2/base-teller/transaction-reversals',
    '/v2/base-teller/transaction-history',
    '/users/5?fields=id'
  ])('keeps the shared session-expired alert for locally handled 401 at %s', (url) => {
    const request = new HttpRequest('GET', url, { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) });
    const response = new HttpErrorResponse({ status: 401, error: { developerMessage: 'Private server details' } });
    let received: unknown;
    interceptor
      .intercept(request, { handle: () => throwError(() => response) })
      .subscribe({ error: (error) => (received = error) });
    expect(received).toBe(response);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
  });

  it('keeps investment-product 401 handling inline without adding a shared alert', () => {
    const request = new HttpRequest('GET', '/v1/investment-products/41/rates/draft', {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
    const response = new HttpErrorResponse({ status: 401 });
    interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({ error: () => {} });
    expect(alert).not.toHaveBeenCalled();
  });

  it('does not alert when the branding endpoint is absent', () => {
    // Deployment without the self-service plugin.
    const result = intercept(`/fineract-provider/api/v1${BRANDING_API_PATH}`, 404);
    expect(alert).not.toHaveBeenCalled();
    expect(result).toBe('errored');
  });

  it('does not alert when reading branding is forbidden', () => {
    const result = intercept(`/fineract-provider/api/v1${BRANDING_API_PATH}`, 403);
    expect(alert).not.toHaveBeenCalled();
    expect(result).toBe('errored');
  });

  it('still alerts when saving branding fails', () => {
    // An administrator pressing Save must be told it did not work.
    intercept(`/fineract-provider/api/v1${BRANDING_API_PATH}`, 403, 'PUT');
    expect(alert).toHaveBeenCalled();
  });

  it('still alerts for other failing configuration lookups', () => {
    intercept('/fineract-provider/api/v1/configurations/name/enable-business-date', 404);
    expect(alert).toHaveBeenCalled();
  });

  it('does not alert when no business date has been set on the instance', () => {
    // Configuration enabled but the date was never created: the footer falls back to the system date.
    const result = intercept('/fineract-provider/api/v1/businessdate/BUSINESS_DATE', 404);
    expect(alert).not.toHaveBeenCalled();
    expect(result).toBe('errored');
  });

  it('still alerts when the business date list is missing', () => {
    intercept('/fineract-provider/api/v1/businessdate', 404);
    expect(alert).toHaveBeenCalled();
  });

  it.each([
    'addresses',
    'services',
    'schedules'
  ])('does not alert when the office %s endpoint is absent', (tab) => {
    // The office tab shows its own "plugin not deployed" message.
    const result = intercept(`/fineract-provider/api/v2/offices/1/${tab}`, 404);
    expect(alert).not.toHaveBeenCalled();
    expect(result).toBe('errored');
  });

  it('allows only the operational list to handle its missing endpoint', () => {
    expect(intercept('/fineract-provider/api/v2/offices', 404)).toBe('errored');
    expect(alert).not.toHaveBeenCalled();
    intercept('/fineract-provider/api/v2/offices/1', 404);
    expect(alert).toHaveBeenCalled();
  });

  it('still alerts when saving an office schedule fails', () => {
    intercept('/fineract-provider/api/v2/offices/1/schedules', 404, 'PUT');
    expect(alert).toHaveBeenCalled();
  });

  describe('domain rule violations', () => {
    const REVERSE_ONLY_CODE = 'error.msg.loan.transaction.error.msg.loan.transaction.update.not.allowed';

    /**
     * Encodes the error body the way the browser delivers it to a request that
     * asked for an ArrayBuffer response. The buffer is filled byte by byte
     * instead of through `TextEncoder`, whose output belongs to another realm
     * under jsdom and would therefore fail the interceptor's `instanceof` check.
     * @param body Error body sent by the backend
     */
    function encodeBody(body: unknown): ArrayBuffer {
      const json = JSON.stringify(body);
      const buffer = new ArrayBuffer(json.length);
      const bytes = new Uint8Array(buffer);
      for (let index = 0; index < json.length; index++) {
        bytes[index] = json.charCodeAt(index);
      }
      return buffer;
    }

    /**
     * Drives the interceptor with the envelope the backend sends for a domain
     * rule violation: a generic code on the envelope and the meaningful one on
     * the nested error.
     * @param nestedCode Globalisation code of the nested error
     * @param translations Keys the translate service knows about
     * @param asArrayBuffer Sends the body encoded, as requests that ask for an
     * ArrayBuffer response receive it
     * @param args Values the backend sends with the nested error
     */
    function interceptDomainRuleViolation(
      nestedCode: string,
      translations: { [key: string]: string } = {},
      asArrayBuffer = false,
      args?: { value: unknown }[]
    ): void {
      const parser = new TranslateDefaultParser();
      TestBed.resetTestingModule();
      alert = jest.fn();
      TestBed.configureTestingModule({
        providers: [
          ErrorHandlerInterceptor,
          { provide: AlertService, useValue: { alert } },
          {
            provide: TranslateService,
            useValue: {
              instant: (key: string, params?: object) => parser.interpolate(translations[key] ?? key, params)
            }
          }
        ]
      });
      const localInterceptor = TestBed.inject(ErrorHandlerInterceptor);
      const body = {
        userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
        defaultUserMessage: 'Request was understood but caused a domain rule violation.',
        errors: [
          {
            userMessageGlobalisationCode: nestedCode,
            defaultUserMessage: 'Loan transaction: 77 update not allowed as loan transaction is a goodwillCredit',
            ...(args && { args })
          }
        ]
      };
      const response = new HttpErrorResponse({
        status: 403,
        url: '/fineract-provider/api/v1/loans/1/transactions/77',
        error: asArrayBuffer ? encodeBody(body) : body
      });
      try {
        (localInterceptor as any).handleError(response, new HttpRequest('POST', response.url, {})).subscribe({
          error: (): void => undefined
        });
      } catch {
        // The interceptor rethrows after alerting, which is the path under test.
      }
    }

    async function interceptDomainRuleViolationAsync(
      nestedCode: string,
      translations: { [key: string]: string } = {},
      bodyType: 'arraybuffer' | 'blob' = 'blob',
      args?: { value: unknown }[]
    ): Promise<void> {
      const parser = new TranslateDefaultParser();
      TestBed.resetTestingModule();
      alert = jest.fn();
      TestBed.configureTestingModule({
        providers: [
          ErrorHandlerInterceptor,
          { provide: AlertService, useValue: { alert } },
          {
            provide: TranslateService,
            useValue: {
              instant: (key: string, params?: object) => parser.interpolate(translations[key] ?? key, params)
            }
          }
        ]
      });
      const localInterceptor = TestBed.inject(ErrorHandlerInterceptor);
      const body = {
        userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
        defaultUserMessage: 'Request was understood but caused a domain rule violation.',
        errors: [
          {
            userMessageGlobalisationCode: nestedCode,
            defaultUserMessage: 'Loan transaction: 77 update not allowed as loan transaction is a goodwillCredit',
            ...(args && { args })
          }
        ]
      };
      let errorPayload: unknown;
      if (bodyType === 'blob') {
        errorPayload = new Blob([JSON.stringify(body)], { type: 'application/json' });
      } else {
        errorPayload = encodeBody(body);
      }
      const response = new HttpErrorResponse({
        status: 403,
        url: '/fineract-provider/api/v1/loans/1/transactions/77',
        error: errorPayload
      });
      await new Promise<void>((resolve) => {
        try {
          (localInterceptor as any).handleError(response, new HttpRequest('POST', response.url, {})).subscribe({
            error: () => resolve(),
            complete: () => resolve()
          });
        } catch {
          resolve();
        }
      });
    }

    it('shows the translated message for the backend code', () => {
      interceptDomainRuleViolation(REVERSE_ONLY_CODE, {
        [`errors.${REVERSE_ONLY_CODE}`]: 'This transaction type can only be reversed.'
      });

      expect(alert).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'This transaction type can only be reversed.' })
      );
    });

    it('shows the translated message when the body arrives as an ArrayBuffer', () => {
      interceptDomainRuleViolation(
        REVERSE_ONLY_CODE,
        { [`errors.${REVERSE_ONLY_CODE}`]: 'This transaction type can only be reversed.' },
        true
      );

      expect(alert).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'This transaction type can only be reversed.' })
      );
    });

    it('shows the translated message when the body arrives as a Blob', async () => {
      await interceptDomainRuleViolationAsync(
        REVERSE_ONLY_CODE,
        { [`errors.${REVERSE_ONLY_CODE}`]: 'This transaction type can only be reversed.' },
        'blob'
      );

      expect(alert).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'This transaction type can only be reversed.' })
      );
    });

    it('shows the values the backend sends with the error in the translated message', () => {
      const PRINCIPAL_RANGE_CODE = 'validation.msg.loan.principal.amount.is.not.within.min.max.range';
      interceptDomainRuleViolation(
        PRINCIPAL_RANGE_CODE,
        {
          [`errors.${PRINCIPAL_RANGE_CODE}`]:
            'Principal amount {{params[0].value}} is invalid. Must be an amount between {{params[1].value}} and {{params[2].value}} inclusive.'
        },
        false,
        [
          { value: 150075 },
          { value: 100 },
          { value: 100000 }
        ]
      );

      expect(alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Principal amount 150075 is invalid. Must be an amount between 100 and 100000 inclusive.'
        })
      );
    });

    it('falls back to the server message when the code has no translation', () => {
      interceptDomainRuleViolation(REVERSE_ONLY_CODE);

      expect(alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Loan transaction: 77 update not allowed as loan transaction is a goodwillCredit'
        })
      );
    });
  });

  it('reports invalid credentials when the login call is rejected', () => {
    intercept('/fineract-provider/api/v1/authentication', 401, 'POST');
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.invalidCredentials.type',
      message: 'errors.error.auth.invalidCredentials.message'
    });
  });

  it('reports an expired session when any other call is unauthorized', () => {
    intercept('/fineract-provider/api/v1/clients', 401);
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
  });

  it.each([
    400,
    401
  ])('reports an expired session for an OAuth %i, even on the login endpoint', (status) => {
    const oauthEnabled = environment.oauth.enabled;
    environment.oauth.enabled = true;
    try {
      intercept('/fineract-provider/api/v1/authentication', status, 'POST');
    } finally {
      environment.oauth.enabled = oauthEnabled;
    }
    expect(alert).toHaveBeenCalledWith({
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    });
  });

  it('decodes Blob error bodies and translates Fineract errors in the intercept pipeline', async () => {
    const errorBody = {
      developerMessage: 'Raw untranslated server error message',
      defaultUserMessage: 'Raw untranslated server error message',
      errors: [
        {
          developerMessage: 'Raw untranslated server error message',
          defaultUserMessage: 'Raw untranslated server error message',
          userMessageGlobalisationCode: 'error.msg.reporting.error'
        }
      ]
    };
    const response = new HttpErrorResponse({
      status: 500,
      url: '/fineract-provider/api/v1/runreports/ClientListing?output-type=PDF',
      error: new Blob([JSON.stringify(errorBody)], { type: 'application/json' })
    });
    const request = new HttpRequest('GET', response.url, { responseType: 'blob' });
    const translate = TestBed.inject(TranslateService);
    jest.spyOn(translate, 'instant').mockImplementation((key: string) => {
      if (key.startsWith('errors.')) {
        const subKey = key.slice(7);
        return (enTranslations.errors as unknown as Record<string, string> | undefined)?.[subKey] ?? key;
      }
      return (enTranslations as unknown as Record<string, string>)[key] ?? key;
    });

    let errorReceived: unknown;
    await new Promise<void>((resolve) => {
      interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
          resolve();
        }
      });
    });

    expect(errorReceived).toBeInstanceOf(HttpErrorResponse);
    if (!(errorReceived instanceof HttpErrorResponse)) {
      throw new Error('Expected HttpErrorResponse');
    }
    expect(errorReceived.error).toEqual(errorBody);
    expect(alert).toHaveBeenCalledWith({
      type: 'Internal Server Error',
      message: 'An error occurred while generating the report.'
    });
  });

  it('handles Blob error containing plain text gracefully', async () => {
    const response = new HttpErrorResponse({
      status: 500,
      url: '/fineract-provider/api/v1/reports/export',
      error: new Blob(['Internal Gateway Error'], { type: 'text/plain' })
    });
    const request = new HttpRequest('GET', response.url, { responseType: 'blob' });
    let errorReceived: unknown;
    await new Promise<void>((resolve) => {
      interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
          resolve();
        }
      });
    });

    expect(errorReceived).toBeInstanceOf(HttpErrorResponse);
    if (!(errorReceived instanceof HttpErrorResponse)) {
      throw new Error('Expected HttpErrorResponse');
    }
    expect(errorReceived.error).toBe('Internal Gateway Error');
    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'errors.error.server.internal.type'
      })
    );
  });

  it('handles malformed string entries in errors array without throwing TypeError', async () => {
    const response = new HttpErrorResponse({
      status: 500,
      url: '/fineract-provider/api/v1/clients',
      error: new Blob([JSON.stringify({ errors: ['upstream unavailable'] })], { type: 'application/json' })
    });
    const request = new HttpRequest('GET', response.url, { responseType: 'blob' });
    let errorReceived: unknown;
    await new Promise<void>((resolve) => {
      interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
          resolve();
        }
      });
    });

    expect(errorReceived).toBeInstanceOf(HttpErrorResponse);
    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'errors.error.server.internal.type'
      })
    );
  });

  it('handles non-string developerMessage and defaultUserMessage without throwing TypeError', async () => {
    const errorBody = {
      errors: [
        {
          developerMessage: 42,
          defaultUserMessage: true
        }
      ]
    };
    const response = new HttpErrorResponse({
      status: 500,
      url: '/fineract-provider/api/v1/clients',
      error: new Blob([JSON.stringify(errorBody)], { type: 'application/json' })
    });
    const request = new HttpRequest('GET', response.url, { responseType: 'blob' });
    let errorReceived: unknown;
    await new Promise<void>((resolve) => {
      interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
          resolve();
        }
      });
    });

    expect(errorReceived).toBeInstanceOf(HttpErrorResponse);
    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'errors.error.server.internal.type',
        message: 'errors.error.server.internal.message'
      })
    );
  });

  it('handles non-array args in nested error without throwing TypeError', async () => {
    const errorBody = {
      errors: [
        {
          userMessageGlobalisationCode: 'error.msg.reporting.error',
          args: {}
        }
      ]
    };
    const response = new HttpErrorResponse({
      status: 500,
      url: '/fineract-provider/api/v1/clients',
      error: new Blob([JSON.stringify(errorBody)], { type: 'application/json' })
    });
    const request = new HttpRequest('GET', response.url, { responseType: 'blob' });
    let errorReceived: unknown;
    await new Promise<void>((resolve) => {
      interceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({
        error: (err: unknown) => {
          errorReceived = err;
          resolve();
        }
      });
    });

    expect(errorReceived).toBeInstanceOf(HttpErrorResponse);
    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'errors.error.server.internal.type',
        message: 'errors.error.server.internal.message'
      })
    );
  });

  describe('loan account action failure notifications', () => {
    const TRANSLATED_FAILURE = 'The loan action could not be completed.';
    const RAW_BACKEND_MESSAGE = 'java.sql.SQLException: private account data';

    /**
     * Drives the interceptor with a failing loan action request that carries a
     * backend globalisation code, so the localized message can be asserted.
     * @param url Loan action endpoint that failed
     * @param status HTTP status returned by the backend
     * @returns The failure the interceptor passed on to the caller
     */
    function interceptLoanAction(url: string, status: number): unknown {
      const parser = new TranslateDefaultParser();
      const code = 'error.msg.loan.account.action.failed';
      const translations: { [key: string]: string } = { [code]: TRANSLATED_FAILURE };
      TestBed.resetTestingModule();
      alert = jest.fn();
      TestBed.configureTestingModule({
        providers: [
          ErrorHandlerInterceptor,
          { provide: AlertService, useValue: { alert } },
          {
            provide: TranslateService,
            useValue: {
              instant: (key: string, params?: object) => parser.interpolate(translations[key] ?? key, params)
            }
          }
        ]
      });
      const localInterceptor = TestBed.inject(ErrorHandlerInterceptor);
      const response = new HttpErrorResponse({
        status,
        url,
        error: {
          userMessageGlobalisationCode: code,
          defaultUserMessage: RAW_BACKEND_MESSAGE,
          developerMessage: RAW_BACKEND_MESSAGE
        }
      });
      const request = new HttpRequest('POST', url, {});
      const oauthEnabled = environment.oauth.enabled;
      environment.oauth.enabled = false;
      const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      let received: unknown;
      try {
        localInterceptor.intercept(request, { handle: () => throwError(() => response) }).subscribe({
          error: (error: unknown) => (received = error)
        });
      } finally {
        log.mockRestore();
        environment.oauth.enabled = oauthEnabled;
      }
      return received;
    }

    it('shows a localized notification when an interest pause request fails', () => {
      const received = interceptLoanAction('/fineract-provider/api/v1/loans/1/interest-pauses', 400);

      expect(received).toBeInstanceOf(HttpErrorResponse);
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.error.bad.request.type',
        message: TRANSLATED_FAILURE
      });
    });

    it('shows a localized notification when a recovery repayment request fails', () => {
      const received = interceptLoanAction(
        '/fineract-provider/api/v1/loans/1/transactions?command=recoverypayment',
        403
      );

      expect(received).toBeInstanceOf(HttpErrorResponse);
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.error.unauthorized.type',
        message: TRANSLATED_FAILURE
      });
    });

    it('shows a localized notification when a loan close request fails', () => {
      const received = interceptLoanAction('/fineract-provider/api/v1/loans/1/transactions?command=close', 500);

      expect(received).toBeInstanceOf(HttpErrorResponse);
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.error.server.internal.type',
        message: TRANSLATED_FAILURE
      });
    });

    it('shows a localized notification when a charge adjustment request fails', () => {
      const received = interceptLoanAction('/fineract-provider/api/v1/loans/1/charges/5?command=adjustment', 409);

      expect(received).toBeInstanceOf(HttpErrorResponse);
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.error.unknown.type',
        message: TRANSLATED_FAILURE
      });
    });

    it('does not expose raw backend details in the loan action notification', () => {
      interceptLoanAction('/fineract-provider/api/v1/loans/1/transactions?command=close', 500);

      expect(JSON.stringify(alert.mock.calls)).not.toContain('SQLException');
      expect(JSON.stringify(alert.mock.calls)).not.toContain('private account data');
    });
  });

  describe('ending a rejected session', () => {
    let auth: {
      invalidateSession: jest.Mock;
      canRefreshSession: jest.Mock;
      refreshSession: jest.Mock;
      isRefreshingSession: jest.Mock;
      isTokenEndpoint: jest.Mock;
    };

    const sessionExpiredAlert = {
      type: 'errors.error.auth.sessionExpired.type',
      message: 'errors.error.auth.sessionExpired.message'
    };

    beforeEach(() => {
      // Behaves like the real service: only the first call after a login ends the session.
      let ended = false;
      auth = {
        invalidateSession: jest.fn(() => {
          const first = !ended;
          ended = true;
          return first;
        }),
        canRefreshSession: jest.fn().mockReturnValue(false),
        refreshSession: jest.fn(),
        isRefreshingSession: jest.fn().mockReturnValue(false),
        isTokenEndpoint: jest.fn((url: string) => url.endsWith('/oauth2/token'))
      };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ErrorHandlerInterceptor,
          { provide: AlertService, useValue: { alert } },
          { provide: TranslateService, useValue: { instant: (key: string) => key } },
          { provide: AuthenticationService, useValue: auth }
        ]
      });
      interceptor = TestBed.inject(ErrorHandlerInterceptor);
    });

    function send(request: HttpRequest<any>, handle: jest.Mock): { result?: unknown; error?: unknown } {
      const outcome: { result?: unknown; error?: unknown } = {};
      interceptor.intercept(request, { handle }).subscribe({
        next: (event) => (outcome.result = event),
        error: (error) => (outcome.error = error)
      });
      return outcome;
    }

    function rejectWith(status: number, error: unknown = null): jest.Mock {
      return jest.fn(() => throwError(() => new HttpErrorResponse({ status, error })));
    }

    /** Lets the refresh promise and the retry that follows it settle. */
    async function settle(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve));
    }

    it('ends the session with a single alert when many requests in flight are rejected', () => {
      // Like the real service: ending the session starts a new session generation.
      auth.invalidateSession.mockImplementation(() => {
        nextSessionEpoch();
        return true;
      });
      const urls = [
        '/clients',
        '/loans/1',
        '/offices',
        '/v2/base-teller/vault/context',
        '/savings/planned-savings/clients/7/pockets'
      ];
      const responses = urls.map(() => new Subject<never>());
      const outcomes = urls.map((url, index) =>
        send(
          new HttpRequest('GET', url),
          jest.fn(() => responses[index])
        )
      );

      responses.forEach((response$) => response$.error(new HttpErrorResponse({ status: 401 })));

      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledWith(sessionExpiredAlert);
      outcomes.forEach((outcome) => expect((outcome.error as HttpErrorResponse).status).toBe(401));
    });

    it.each([
      [
        '/v2/base-teller/account-transfers/context',
        'GET'
      ],
      [
        '/v2/base-teller/cash-drawer-pickups',
        'POST'
      ],
      [
        '/base-teller/end-of-day-closing',
        'POST'
      ],
      [
        '/v2/base-teller/cash-exchanges/preview',
        'POST'
      ],
      [
        '/savingsaccounts/18',
        'GET'
      ]
    ])('ends the session when %s is rejected', (url, method) => {
      const request = method === 'GET' ? new HttpRequest('GET', url) : new HttpRequest('POST', url, {});
      const outcome = send(request, rejectWith(401, 'private server trace'));

      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledWith(sessionExpiredAlert);
      expect((outcome.error as HttpErrorResponse).status).toBe(401);
    });

    it('ends the session for a locally handled cash allocation request', () => {
      const request = new HttpRequest('GET', '/v2/base-teller/cash-allocations/context', {
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
      });
      send(request, rejectWith(401));

      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledWith(sessionExpiredAlert);
    });

    it.each([
      '/v2/credit-applications/origination-dashboard',
      '/v2/credit-applications/12/origination-board',
      '/v2/credit-applications/prospects/SOL-12/origination-board'
    ])('ends a rejected session for a locally handled %s request', (url) => {
      const request = new HttpRequest('GET', url, {
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(HANDLE_SESSION_EXPIRY, true)
      });
      const outcome = send(request, rejectWith(401));

      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledWith(sessionExpiredAlert);
      expect((outcome.error as HttpErrorResponse).status).toBe(401);
    });

    it('leaves a rejected login alone', () => {
      send(new HttpRequest('POST', '/fineract-provider/api/v1/authentication', {}), rejectWith(401));

      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.error.auth.invalidCredentials.type',
        message: 'errors.error.auth.invalidCredentials.message'
      });
    });

    it.each([
      '/v2/base-teller/cash-drawer-pickups',
      '/base-teller/end-of-day-closing'
    ])('keeps a teller authorization failure at %s local', (url) => {
      const body = { errors: [{ userMessageGlobalisationCode: 'authorization.invalid' }] };
      send(new HttpRequest('POST', url, {}), rejectWith(401, body));

      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    });

    it('does not end the session for other errors', () => {
      [
        400,
        403,
        404,
        500
      ].forEach((status) => send(new HttpRequest('GET', '/clients'), rejectWith(status)));

      expect(auth.invalidateSession).not.toHaveBeenCalled();
    });

    it('refreshes an OAuth token once and sends the request again', async () => {
      auth.canRefreshSession.mockReturnValue(true);
      auth.refreshSession.mockResolvedValue({ outcome: 'refreshed', accessToken: 'new-token' });
      const request = new HttpRequest('GET', '/clients').clone({ setHeaders: { Authorization: 'Bearer old-token' } });
      const ok = new HttpResponse({ status: 200, body: { id: 1 } });
      const handle = jest
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })))
        .mockReturnValueOnce(of(ok));

      const outcome = send(request, handle);
      await settle();

      expect(auth.refreshSession).toHaveBeenCalledTimes(1);
      expect(handle).toHaveBeenCalledTimes(2);
      expect((handle.mock.calls[1][0] as HttpRequest<any>).headers.get('Authorization')).toBe('Bearer new-token');
      expect(outcome.result).toBe(ok);
      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    });

    it('ends the session when the OAuth refresh fails', async () => {
      auth.canRefreshSession.mockReturnValue(true);
      auth.refreshSession.mockResolvedValue({ outcome: 'rejected' });
      const handle = rejectWith(401);

      const outcome = send(new HttpRequest('GET', '/clients'), handle);
      await settle();

      expect(handle).toHaveBeenCalledTimes(1);
      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledWith(sessionExpiredAlert);
      expect((outcome.error as HttpErrorResponse).status).toBe(401);
    });

    it('ends the session without a second refresh when the retried request is rejected too', async () => {
      auth.canRefreshSession.mockReturnValue(true);
      auth.refreshSession.mockResolvedValue({ outcome: 'refreshed', accessToken: 'new-token' });
      const handle = rejectWith(401);

      const outcome = send(new HttpRequest('GET', '/clients'), handle);
      await settle();

      expect(auth.refreshSession).toHaveBeenCalledTimes(1);
      expect(handle).toHaveBeenCalledTimes(2);
      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledTimes(1);
      expect((outcome.error as HttpErrorResponse).status).toBe(401);
    });

    it('keeps a teller authorization failure local when it comes after a token refresh', async () => {
      auth.canRefreshSession.mockReturnValue(true);
      auth.refreshSession.mockResolvedValue({ outcome: 'refreshed', accessToken: 'new-token' });
      const body = { errors: [{ userMessageGlobalisationCode: 'authorization.invalid' }] };
      const handle = jest
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })))
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401, error: body })));

      const outcome = send(new HttpRequest('POST', '/v2/base-teller/cash-drawer-pickups', {}), handle);
      await settle();

      expect(handle).toHaveBeenCalledTimes(2);
      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
      expect((outcome.error as HttpErrorResponse).error).toEqual(body);
    });

    it('asks whether the rejected URL may be refreshed, so the token endpoint is never retried', () => {
      send(new HttpRequest('POST', 'https://auth.example.test/oauth2/token', {}), rejectWith(401));

      expect(auth.canRefreshSession).toHaveBeenCalledWith('https://auth.example.test/oauth2/token');
      expect(auth.refreshSession).not.toHaveBeenCalled();
      expect(auth.invalidateSession).toHaveBeenCalledTimes(1);
    });

    it('keeps the session and reports the outage once when the token endpoint cannot be reached', async () => {
      auth.canRefreshSession.mockReturnValue(true);
      // Both requests wait on the same refresh, so they receive the same result.
      const unavailable = { outcome: 'unavailable' };
      auth.refreshSession.mockResolvedValue(unavailable);

      const first = send(new HttpRequest('GET', '/clients'), rejectWith(401));
      const second = send(new HttpRequest('GET', '/offices'), rejectWith(401));
      await settle();

      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert).toHaveBeenCalledWith({
        type: 'errors.http.serviceUnavailable.title',
        message: 'errors.http.serviceUnavailable.message'
      });
      expect((first.error as HttpErrorResponse).status).toBe(401);
      expect((second.error as HttpErrorResponse).status).toBe(401);
    });

    it.each([
      0,
      400,
      401,
      503
    ])('leaves a token endpoint failure (HTTP %s) during a refresh to the refresh that sent it', (status) => {
      auth.isRefreshingSession.mockReturnValue(true);

      const outcome = send(new HttpRequest('POST', 'https://auth.example.test/oauth2/token', {}), rejectWith(status));

      expect(alert).not.toHaveBeenCalled();
      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect((outcome.error as HttpErrorResponse).status).toBe(status);
    });

    it('still reports a token endpoint failure when no refresh is waiting for it', () => {
      send(new HttpRequest('POST', 'https://auth.example.test/oauth2/token', {}), rejectWith(503));

      expect(alert).toHaveBeenCalledTimes(1);
    });

    describe('for screens that show their own errors', () => {
      const local = (url: string) =>
        new HttpRequest('GET', url, { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) });

      it.each([
        local('/v1/investment-products/41/rates/draft'),
        new HttpRequest('GET', '/v1/loans/anpa-writeoff/candidates')
      ])('renews an expired OAuth token silently and sends $url again', async (request) => {
        auth.canRefreshSession.mockReturnValue(true);
        auth.refreshSession.mockResolvedValue({ outcome: 'refreshed', accessToken: 'new-token' });
        const ok = new HttpResponse({ status: 200, body: {} });
        const handle = jest
          .fn()
          .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })))
          .mockReturnValueOnce(of(ok));

        const outcome = send(request, handle);
        await settle();

        expect(handle).toHaveBeenCalledTimes(2);
        expect(outcome.result).toBe(ok);
        expect(alert).not.toHaveBeenCalled();
      });

      it.each([
        { outcome: 'rejected' },
        { outcome: 'refreshed', accessToken: 'new-token' }
      ])('leaves the 401 to the screen when the token is not renewed ($outcome)', async (result) => {
        auth.canRefreshSession.mockReturnValue(true);
        auth.refreshSession.mockResolvedValue(result);
        const handle = rejectWith(401);

        const outcome = send(local('/v1/investment-products/41/rates/draft'), handle);
        await settle();

        expect(auth.refreshSession).toHaveBeenCalledTimes(1);
        expect(auth.invalidateSession).not.toHaveBeenCalled();
        expect(alert).not.toHaveBeenCalled();
        expect((outcome.error as HttpErrorResponse).status).toBe(401);
      });

      it('leaves the 401 to the screen without an alert when the token endpoint cannot be reached', async () => {
        auth.canRefreshSession.mockReturnValue(true);
        auth.refreshSession.mockResolvedValue({ outcome: 'unavailable' });

        const outcome = send(local('/accounttransfers/4'), rejectWith(401));
        await settle();

        expect(auth.invalidateSession).not.toHaveBeenCalled();
        expect(alert).not.toHaveBeenCalled();
        expect((outcome.error as HttpErrorResponse).status).toBe(401);
      });

      it('still reports the outage once to an ordinary request that shares the failed refresh', async () => {
        auth.canRefreshSession.mockReturnValue(true);
        // Both requests wait on the same refresh, so they receive the same result.
        const unavailable = { outcome: 'unavailable' };
        auth.refreshSession.mockResolvedValue(unavailable);

        send(local('/accounttransfers/4'), rejectWith(401));
        send(new HttpRequest('GET', '/clients'), rejectWith(401));
        await settle();

        expect(alert).toHaveBeenCalledTimes(1);
        expect(alert).toHaveBeenCalledWith({
          type: 'errors.http.serviceUnavailable.title',
          message: 'errors.http.serviceUnavailable.message'
        });
      });

      it('does not renew the token for a teller authorization failure', () => {
        auth.canRefreshSession.mockReturnValue(true);
        const body = { errors: [{ userMessageGlobalisationCode: 'authorization.invalid' }] };
        const handle = jest.fn(() => throwError(() => new HttpErrorResponse({ status: 401, error: body })));

        const outcome = send(local('/v2/base-teller/cash-drawer-pickups'), handle);

        expect(auth.refreshSession).not.toHaveBeenCalled();
        expect((outcome.error as HttpErrorResponse).error).toEqual(body);
      });
    });

    it('neither refreshes nor ends the session for a 401 of a request sent by an ended session', () => {
      auth.canRefreshSession.mockReturnValue(true);
      const response$ = new Subject<never>();
      const outcome = send(
        new HttpRequest('GET', '/clients'),
        jest.fn(() => response$)
      );

      nextSessionEpoch();
      response$.error(new HttpErrorResponse({ status: 401 }));

      expect(auth.refreshSession).not.toHaveBeenCalled();
      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
      expect((outcome.error as HttpErrorResponse).status).toBe(401);
    });

    it('does not resend a request with the token of a session that started during the refresh', async () => {
      auth.canRefreshSession.mockReturnValue(true);
      auth.refreshSession.mockImplementation(async () => {
        nextSessionEpoch();
        return { outcome: 'refreshed', accessToken: 'token-of-newer-session' };
      });
      const handle = rejectWith(401);

      const outcome = send(new HttpRequest('GET', '/clients'), handle);
      await settle();

      expect(handle).toHaveBeenCalledTimes(1);
      expect(auth.invalidateSession).not.toHaveBeenCalled();
      expect((outcome.error as HttpErrorResponse).status).toBe(401);
    });

    it('tells the service which session a rejected request was sent in', () => {
      const epoch = currentSessionEpoch();
      send(new HttpRequest('GET', '/clients'), rejectWith(401));

      expect(auth.invalidateSession).toHaveBeenCalledWith(epoch);
    });

    it("leaves the caller's request context untouched", async () => {
      auth.canRefreshSession.mockReturnValue(true);
      auth.refreshSession.mockResolvedValue({ outcome: 'refreshed', accessToken: 'new-token' });
      const context = new HttpContext();
      const handle = jest
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })))
        .mockReturnValueOnce(of(new HttpResponse({ status: 200 })));

      send(new HttpRequest('GET', '/clients', { context }), handle);
      await settle();

      // Reading a token caches its default value, so only values that differ from it count.
      const changed = [...context.keys()].filter((token) => context.get(token) !== token.defaultValue());
      expect(changed).toHaveLength(0);
    });
  });

  describe('a 400 that lists several validation errors', () => {
    const validationError = (...errors: unknown[]) => ({
      developerMessage:
        'The request was invalid. This typically will happen due to validation errors which are provided.',
      httpStatusCode: '400',
      defaultUserMessage: 'Validation errors exist.',
      userMessageGlobalisationCode: 'validation.msg.validation.errors.exist',
      errors
    });
    const principal = {
      parameterName: 'principal',
      userMessageGlobalisationCode: 'validation.msg.loan.principal.amount.is.not.within.min.max.range',
      defaultUserMessage: 'The parameter `principal` amount 10000.0 must be between 1000.00 and 5000.00 .'
    };
    const repayments = {
      parameterName: 'numberOfRepayments',
      userMessageGlobalisationCode: 'validation.msg.loan.numberOfRepayments.is.not.within.expected.range',
      defaultUserMessage: 'The parameter `numberOfRepayments` must be between 6 and 12.'
    };
    const interestRate = {
      parameterName: 'interestRatePerPeriod',
      userMessageGlobalisationCode: 'validation.msg.loan.interestRatePerPeriod.amount.is.not.within.min.max.range',
      defaultUserMessage: 'The parameter `interestRatePerPeriod` amount 10.0 must be between 1.0 and 3.0 .'
    };
    const shownMessage = (): string => alert.mock.calls[0][0].message;

    beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
    afterEach(() => jest.restoreAllMocks());

    it('shows every error Fineract sent, one per line, in the order it sent them', () => {
      expect(intercept('/loans', 400, 'POST', validationError(principal, repayments, interestRate))).toBe('threw');

      expect(alert).toHaveBeenCalledTimes(1);
      expect(shownMessage().split('\n')).toEqual([
        `[principal] ${principal.defaultUserMessage}`,
        `[numberOfRepayments] ${repayments.defaultUserMessage}`,
        `[interestRatePerPeriod] ${interestRate.defaultUserMessage}`
      ]);
    });

    it('keeps the message of a single error as it was', () => {
      intercept('/loans', 400, 'POST', validationError(principal));

      expect(shownMessage()).toBe(`[principal] ${principal.defaultUserMessage}`);
    });

    it('shows a repeated error once', () => {
      intercept('/loans', 400, 'POST', validationError(principal, repayments, principal));

      expect(shownMessage().split('\n')).toEqual([
        `[principal] ${principal.defaultUserMessage}`,
        `[numberOfRepayments] ${repayments.defaultUserMessage}`
      ]);
    });

    it('shows an error without a parameter name, and skips entries that are not errors', () => {
      intercept(
        '/loans',
        400,
        'POST',
        validationError(principal, 'not an error', null, { defaultUserMessage: 'Something else is wrong.' })
      );

      expect(shownMessage().split('\n')).toEqual([
        `[principal] ${principal.defaultUserMessage}`,
        'Something else is wrong.'
      ]);
    });

    it('shows a repeated error with an empty parameter name once, without a [] prefix', () => {
      const unnamed = { parameterName: '', defaultUserMessage: 'Something else is wrong.' };
      intercept('/loans', 400, 'POST', validationError(unnamed, principal, unnamed, { ...unnamed }));

      expect(shownMessage().split('\n')).toEqual([
        'Something else is wrong.',
        `[principal] ${principal.defaultUserMessage}`
      ]);
    });

    it('drops the [] prefix from a later error with an empty parameter name and keeps named prefixes', () => {
      intercept(
        '/loans',
        400,
        'POST',
        validationError(principal, { parameterName: '', defaultUserMessage: 'Something else is wrong.' }, repayments)
      );

      expect(shownMessage().split('\n')).toEqual([
        `[principal] ${principal.defaultUserMessage}`,
        'Something else is wrong.',
        `[numberOfRepayments] ${repayments.defaultUserMessage}`
      ]);
    });

    it('uses the generic message for an error that carries no text', () => {
      intercept('/loans', 400, 'POST', validationError(principal, { parameterName: 'externalId' }));

      expect(shownMessage().split('\n')).toEqual([
        `[principal] ${principal.defaultUserMessage}`,
        '[externalId] errors.interceptor.invalidParams'
      ]);
    });

    it('translates each error code that has a translation', () => {
      const translations: Record<string, string> = {
        [`errors.${principal.userMessageGlobalisationCode}`]: 'Principal is outside the product range.',
        [`errors.${repayments.userMessageGlobalisationCode}`]: 'Number of repayments is outside the product range.'
      };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ErrorHandlerInterceptor,
          { provide: AlertService, useValue: { alert } },
          { provide: TranslateService, useValue: { instant: (key: string) => translations[key] ?? key } }
        ]
      });
      interceptor = TestBed.inject(ErrorHandlerInterceptor);

      intercept('/loans', 400, 'POST', validationError(principal, repayments));

      expect(shownMessage().split('\n')).toEqual([
        '[principal] Principal is outside the product range.',
        '[numberOfRepayments] Number of repayments is outside the product range.'
      ]);
    });

    it('lists only the first error for statuses other than 400', () => {
      intercept('/loans', 403, 'POST', validationError(principal, repayments));

      expect(shownMessage()).toBe(principal.defaultUserMessage);
    });

    it('preserves the top-level message when the first nested error carries no text', () => {
      intercept('/loans', 403, 'POST', {
        defaultUserMessage: 'Validation errors exist.',
        errors: [{ parameterName: 'principal' }]
      });

      expect(shownMessage()).toBe('Validation errors exist.');
    });

    it('does not redundantly translate nested globalisation code without the errors prefix', () => {
      const translate = TestBed.inject(TranslateService);
      const spy = jest.spyOn(translate, 'instant');

      intercept('/loans', 403, 'POST', {
        defaultUserMessage: 'Top-level message',
        errors: [
          {
            userMessageGlobalisationCode: 'validation.msg.loan.principal.invalid',
            defaultUserMessage: 'Principal is invalid.'
          }
        ]
      });

      expect(shownMessage()).toBe('Principal is invalid.');
      expect(spy).not.toHaveBeenCalledWith('validation.msg.loan.principal.invalid', expect.anything());
    });
  });
});
