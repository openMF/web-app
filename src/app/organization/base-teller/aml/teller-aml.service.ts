/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { defer, map, Observable, switchMap, timeout } from 'rxjs';

const decisions = [
  'ALLOW',
  'ALERT',
  'BLOCK',
  'REVIEW_REQUIRED',
  'UNAVAILABLE'
] as const;
export type TellerAmlDecision = (typeof decisions)[number];

export interface TellerAmlTransaction {
  operation: 'DEPOSIT' | 'WITHDRAWAL' | 'CREDIT_PAYMENT';
  clientId: number;
  accountId: number;
  method: 'CASH' | 'CHECK';
  paymentTypeId: number;
  amount: string;
  currency: string;
  transactionDate: string;
}

export interface TellerAmlScreening {
  correlationId: string;
  decision: TellerAmlDecision;
  reason: string;
  policyVersion?: string | null;
  screenedAt?: string | null;
  expiresAt?: string | null;
  escalationRequired: boolean;
}

type ScreeningResponse = Omit<TellerAmlScreening, 'screenedAt' | 'expiresAt'> & {
  screenedAt?: string | number | null;
  expiresAt?: string | number | null;
};

export interface TellerEscalationForm {
  id: string;
  formVersion: string;
  authorizedSignerId?: number | null;
  documentSha256?: string | null;
  verified: boolean;
}

export const screeningReference = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const decimalAmount = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const options = () => ({ context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) });

// Jersey's JavaTimeModule serializes Instant as epoch seconds by default.
function asInstant(value: string | number | null | undefined): string | null {
  if (value == null) return null;
  const timestamp = typeof value === 'number' ? value * 1000 : Date.parse(value);
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid screening timestamp');
  return date.toISOString();
}

@Injectable({ providedIn: 'root' })
export class TellerAmlService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);
  private readonly path = '/v2/base-teller/aml/screenings';

  get scope(): string {
    return JSON.stringify([
      this.settings.baseServerUrl,
      this.settings.tenantIdentifier,
      this.auth.getCredentials()?.userId
    ]);
  }

  hasPermission(permission: string): boolean {
    const permissions = this.auth.getCredentials()?.permissions ?? [];
    return (
      permissions.includes('ALL_FUNCTIONS') ||
      permissions.includes(permission) ||
      (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ'))
    );
  }

  screen(transaction: TellerAmlTransaction, idempotencyKey: string) {
    return defer(() => {
      if (![
          transaction.clientId,
          transaction.accountId,
          transaction.paymentTypeId
        ].every(
          (id) => Number.isSafeInteger(id) && id > 0
        ) || !decimalAmount.test(transaction.amount) || !/[1-9]/.test(transaction.amount) || !/^[A-Z]{3}$/.test(transaction.currency) || !/^\d{4}-\d{2}-\d{2}$/.test(transaction.transactionDate)) {
        throw new Error('Invalid AML transaction');
      }

      // The Java contract uses BigDecimal. Preserve the exact decimal token on the wire.
      const body = JSON.stringify({ transaction, idempotencyKey }).replace(/"amount":"([0-9.]+)"/, '"amount":$1');
      return this.http.post<ScreeningResponse>(this.path, body, {
        ...options(),
        headers: { 'Content-Type': 'application/json' }
      });
    }).pipe(
      timeout(15000),
      map((value) => this.validateScreening(value))
    );
  }

  status(reference: string) {
    return this.http.get<ScreeningResponse>(this.screeningPath(reference), options()).pipe(
      timeout(15000),
      map((value) => {
        if (value?.correlationId !== reference) throw new Error('Mismatched screening');
        return this.validateScreening(value);
      })
    );
  }

  formStatus(reference: string) {
    return this.formRequest(this.http.get<TellerEscalationForm>(this.formPath(reference), options()));
  }

  issueForm(reference: string) {
    return this.formRequest(this.http.post<TellerEscalationForm>(this.formPath(reference), null, options()));
  }

  verifySignature(reference: string, evidenceReference: string) {
    return this.formRequest(
      this.http.post<TellerEscalationForm>(
        this.formPath(reference) + '/verify-signature',
        { evidenceReference },
        options()
      )
    );
  }

  formPdf(reference: string, sha256: string) {
    return this.http.get(this.formPath(reference) + '/form', { ...options(), responseType: 'arraybuffer' }).pipe(
      timeout(15000),
      switchMap(async (data) => {
        const header = new TextDecoder().decode(data.slice(0, 5));
        const digest = await crypto.subtle.digest('SHA-256', data);
        const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
        if (header !== '%PDF-' || hash !== sha256) throw new Error('Invalid escalation document');
        return data;
      })
    );
  }

  private screeningPath(reference: string): string {
    if (!screeningReference.test(reference)) throw new Error('Invalid screening reference');
    return this.path + '/' + reference;
  }

  private formPath(reference: string): string {
    return this.screeningPath(reference) + '/escalation';
  }

  private formRequest(request: Observable<TellerEscalationForm>) {
    return request.pipe(
      timeout(15000),
      map((form) => {
        if (
          !form ||
          typeof form.id !== 'string' ||
          !screeningReference.test(form.id) ||
          !form.formVersion ||
          typeof form.verified !== 'boolean' ||
          (form.documentSha256 != null && !/^[0-9a-f]{64}$/.test(form.documentSha256)) ||
          (form.verified && !form.documentSha256)
        ) {
          throw new Error('Invalid escalation form');
        }
        return form;
      })
    );
  }

  private validateScreening(value: ScreeningResponse): TellerAmlScreening {
    if (
      !value ||
      typeof value.correlationId !== 'string' ||
      !screeningReference.test(value.correlationId) ||
      !decisions.includes(value.decision) ||
      typeof value.reason !== 'string' ||
      typeof value.escalationRequired !== 'boolean'
    ) {
      throw new Error('Invalid screening response');
    }
    const screenedAt = asInstant(value.screenedAt);
    const expiresAt = asInstant(value.expiresAt);
    if ([
        'ALLOW',
        'ALERT'
      ].includes(value.decision) && (!value.policyVersion || !screenedAt || !expiresAt)) {
      throw new Error('Incomplete screening response');
    }
    return { ...value, screenedAt, expiresAt };
  }
}
