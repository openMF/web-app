/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, map, timeout } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { parseExchangeResponse } from '../cash-exchange/cash-exchange.service';
import { hasTellerPermission, SESSION_RESOURCE } from './multi-deposit.guard';
import {
  BaseTellerDepositReceipt,
  CHECK_CLEARING_PERMISSION,
  CHECK_DEPOSIT_PERMISSIONS,
  CheckDepositRequest,
  DepositCheckRequest,
  SessionReceipt,
  SessionCheckDeposit,
  checkIdentity,
  checkTotalUnits,
  clearingStatuses,
  receiptOutcome,
  standaloneReceiptNumber
} from './deposit-checks.models';
import {
  ActiveDepositSession,
  DepositCustomer,
  DepositPosition,
  DepositResult,
  MultiDepositSession,
  OperationState,
  SessionAction,
  SessionMutation,
  SessionReconciliation,
  sessionAmount
} from './multi-deposit.models';

interface PendingOperation {
  key: string;
  sessionId: number | null;
  version: number | null;
  mutation: SessionMutation;
}

const SESSION_PATH = '/v2/base-teller/multi-deposit-sessions';
const DEPOSITS_PATH = '/v2/base-teller/deposits';
const CUSTOMERS_PATH = DEPOSITS_PATH + '/customers';
const SESSION_PERMISSIONS: Record<SessionMutation['kind'], string> = {
  open: 'CREATE_' + SESSION_RESOURCE,
  'cash-tenders': 'ADDCASH_' + SESSION_RESOURCE,
  deposits: 'CREATE_BASE_TELLER_DEPOSIT',
  'change-delivery': 'DELIVERCHANGE_' + SESSION_RESOURCE,
  complete: 'COMPLETE_' + SESSION_RESOURCE,
  'check-deposit': 'CREATE_BASE_TELLER_DEPOSIT'
};
const RECEIPT_NOT_FOUND = 'error.msg.base.teller.deposit.receipt.not.found';
const MAX_CHECKS = 50;

/** Local mirror of the server's check rules; the server stays authoritative. */
function validCheckList(checks: DepositCheckRequest[], amount: string): boolean {
  const total = checkTotalUnits(checks, 6);
  return (
    Array.isArray(checks) &&
    checks.length > 0 &&
    checks.length <= MAX_CHECKS &&
    total != null &&
    total === sessionAmount(amount, 6) &&
    clearingStatuses(checks).size === 1 &&
    new Set(checks.map(checkIdentity)).size === checks.length &&
    checks.every((check) => check.checkType.trim() && check.bank.trim() && check.checkNumber.trim())
  );
}

@Injectable()
export class BaseTellerMultiDepositService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);

  readonly session = signal<MultiDepositSession | null>(null);
  readonly active = signal<ActiveDepositSession[]>([]);
  readonly reconciliation = signal<SessionReconciliation | null>(null);
  readonly availability = signal<'checking' | 'available' | 'unavailable'>('checking');
  readonly busy = signal(false);
  readonly stale = signal(true);
  readonly state = signal<OperationState | null>(null);
  readonly error = signal('');
  readonly errorCode = signal('');
  readonly operationReference = signal('');
  readonly pending = signal<PendingOperation | null>(null);
  readonly storageBlocked = signal(false);
  /** Authoritative receipt of the latest check deposit, as returned or read back by the server. */
  readonly lastReceipt = signal<BaseTellerDepositReceipt | null>(null);
  /** A fresh read found no record of an interrupted standalone check deposit. */
  readonly receiptMissing = signal(false);
  private reconciliationNeedsRefresh = false;

  private readonly storageKey =
    'mifosMultiDeposit:' +
    JSON.stringify([
      this.settings.baseServerUrl,
      this.settings.tenantIdentifier,
      this.auth.getCredentials()?.userId
    ]);

  constructor() {
    try {
      const saved = sessionStorage.getItem(this.storageKey);
      if (saved) {
        const operation = JSON.parse(saved) as PendingOperation;
        if (!operation?.key || !Object.hasOwn(SESSION_PERMISSIONS, operation.mutation?.kind)) {
          throw new Error('Invalid pending session operation');
        }
        this.pending.set(operation);
        this.operationReference.set(operation.key);
        this.state.set('uncertain');
      }
    } catch {
      this.storageBlocked.set(true);
    }
  }

  hasPermission(permission: string): boolean {
    return hasTellerPermission(this.auth.getCredentials()?.permissions ?? [], permission);
  }

  get ownsSession(): boolean {
    return String(this.session()?.operatorId) === String(this.auth.getCredentials()?.userId);
  }

  get canSearch(): boolean {
    return (
      this.availability() === 'available' &&
      !this.stale() &&
      !this.active().length &&
      !this.session() &&
      !this.pending() &&
      this.hasPermission('READ_BASE_TELLER_DEPOSIT')
    );
  }

  /** Any teller AML decision that withholds posting: unavailable enforcement, block, review or escalation. */
  get amlPostingHeld(): boolean {
    return this.errorCode().startsWith('error.msg.base.teller.aml.');
  }

  /** Session operations check one permission; check deposits also need the nested savings deposit permissions. */
  get canDepositChecks(): boolean {
    return CHECK_DEPOSIT_PERMISSIONS.every((permission) => this.hasPermission(permission));
  }

  get canAuthorizeClearing(): boolean {
    return this.hasPermission(CHECK_CLEARING_PERMISSION);
  }

  canApply(kind: SessionMutation['kind'], funding: 'CASH' | 'CHECK' = 'CASH'): boolean {
    if (
      this.busy() ||
      this.stale() ||
      this.pending() ||
      this.storageBlocked() ||
      this.availability() !== 'available' ||
      !this.hasPermission(SESSION_PERMISSIONS[kind])
    )
      return false;
    const session = this.session();
    if (kind === 'open') return this.canSearch;
    // Checks without a cash session use the plugin's single-deposit API; they never open a session.
    if (kind === 'check-deposit') return this.canSearch && this.canDepositChecks && !this.amlPostingHeld;
    if (!session || !this.ownsSession) return false;
    const actions = session.availableActions;
    switch (kind) {
      case 'deposits':
        if (funding === 'CHECK')
          // A check never draws on session cash, so it needs an operational session rather than available cash.
          return (
            actions.includes('ADD_CASH') &&
            !session.blockers.some((blocker) => blocker.code === 'BUSINESS_DATE_CHANGED') &&
            !this.amlPostingHeld &&
            this.canDepositChecks
          );
        return (
          !session.blockers.some((blocker) => blocker.code === 'BUSINESS_DATE_CHANGED') &&
          actions.includes('MAKE_ANOTHER_DEPOSIT') &&
          this.errorCode() !== 'maker.checker.unsupported' &&
          !this.amlPostingHeld &&
          this.hasPermission('READ_BASE_TELLER_DEPOSIT') &&
          this.hasPermission('DEPOSIT_SAVINGSACCOUNT')
        );
      case 'cash-tenders':
        return (
          this.errorCode() !== 'maker.checker.unsupported' &&
          !this.amlPostingHeld &&
          actions.includes('ADD_CASH') &&
          !session.blockers.some((blocker) => blocker.code === 'BUSINESS_DATE_CHANGED')
        );
      case 'change-delivery':
        return actions.includes('FINISH_AND_DELIVER_CHANGE');
      case 'complete':
        return actions.includes('COMPLETE') && sessionAmount(session.balance.remaining, session.decimalPlaces) === 0n;
    }
  }

  search(term: string) {
    // The API's q is a literal name search, with * as its documented corporate prefix.
    return this.get<DepositCustomer[]>(CUSTOMERS_PATH, /^[0-9]+$/.test(term) ? { accountNo: term } : { q: term });
  }

  position(clientId: number | string) {
    return this.get<DepositPosition>(CUSTOMERS_PATH + '/' + clientId + '/position');
  }

  async refresh(id?: number): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.stale.set(true);
    try {
      const active = await firstValueFrom(this.get<ActiveDepositSession[]>(SESSION_PATH + '/active'));
      if (!Array.isArray(active)) throw new Error('Invalid active-session response');
      this.active.set(active);
      this.availability.set('available');
      const target =
        this.pending()?.sessionId ?? id ?? this.session()?.id ?? (active.length === 1 ? active[0].id : undefined);
      if (target != null) {
        const snapshot = await this.readSession(target);
        const operation = this.pending();
        // An accepted newer version fences the original request. Native reservations are still locked by the server.
        if (
          operation?.sessionId === snapshot.id &&
          operation.version != null &&
          snapshot.version > operation.version &&
          !snapshot.availableActions.includes('RECONCILE')
        ) {
          this.clearPending();
          this.state.set(null);
        }
        if (snapshot.status === 'COMPLETED') await this.readReconciliation(snapshot.id);
      }
      const operation = this.pending();
      if (operation?.mutation.kind === 'check-deposit') await this.resolveCheckDeposit(operation);
      if (this.reconciliationNeedsRefresh) {
        this.state.set(this.pending() ? 'uncertain' : null);
        this.reconciliationNeedsRefresh = false;
      }
      this.stale.set(false);
      this.error.set('');
    } catch (error) {
      if (this.availability() !== 'available' || (error instanceof HttpErrorResponse && [
            401,
            403,
            404,
            405,
            501
          ].includes(error.status))) {
        this.availability.set('unavailable');
      }
      this.report(error);
    } finally {
      this.busy.set(false);
    }
  }

  get canResumeRequest(): boolean {
    const operation = this.pending();
    if (!operation || this.busy() || this.stale() || this.availability() !== 'available') return false;
    if (operation.mutation.kind === 'open') return this.hasPermission(SESSION_PERMISSIONS.open);
    // Only after a fresh read found no deposit for the original key; the replay reuses that key.
    if (operation.mutation.kind === 'check-deposit')
      return this.receiptMissing() && this.hasPermission(SESSION_PERMISSIONS['check-deposit']);
    return (
      this.ownsSession &&
      this.session()?.id === operation.sessionId &&
      this.session()?.version === operation.version &&
      this.hasPermission(SESSION_PERMISSIONS[operation.mutation.kind])
    );
  }

  async mutate(
    mutation: SessionMutation
  ): Promise<DepositResult | MultiDepositSession | BaseTellerDepositReceipt | null> {
    const funding = mutation.kind === 'deposits' ? mutation.body.fundingType : 'CASH';
    if (!this.canApply(mutation.kind, funding)) return null;
    const session = this.session();
    if (mutation.kind === 'change-delivery') {
      const remaining = sessionAmount(session!.balance.remaining, session!.decimalPlaces);
      if (
        !remaining ||
        sessionAmount(mutation.body.amount, session!.decimalPlaces) !== remaining ||
        mutation.body.confirmed !== true
      )
        return null;
    }
    if (mutation.kind === 'deposits' && mutation.body.fundingType === 'CHECK') {
      if (!this.acceptableChecks(mutation.body)) return null;
      if (mutation.body.transactionDate !== session!.businessDate) return null;
      if (sessionAmount(mutation.body.amount, session!.decimalPlaces) == null) return null;
    } else if (mutation.kind === 'deposits') {
      const amount = sessionAmount(mutation.body.amount, session!.decimalPlaces);
      const available = sessionAmount(session!.balance.available, session!.decimalPlaces);
      if (
        amount == null ||
        amount <= 0n ||
        available == null ||
        amount > available ||
        mutation.body.transactionDate !== session!.businessDate
      )
        return null;
    }
    if (mutation.kind === 'check-deposit' && !this.acceptableChecks(mutation.body.funding)) return null;
    const operation: PendingOperation = {
      key: this.operationKey(),
      sessionId: session?.id ?? null,
      version: session?.version ?? null,
      mutation
    };
    try {
      // The journal is tab-scoped and contains only the immutable request. Balances and permission checks come from the server.
      sessionStorage.setItem(this.storageKey, JSON.stringify(operation));
    } catch {
      this.storageBlocked.set(true);
      return null;
    }
    this.pending.set(operation);
    this.lastReceipt.set(null);
    return this.dispatch(operation);
  }

  private acceptableChecks(body: Pick<SessionCheckDeposit, 'amount' | 'paymentTypeId' | 'checks'>): boolean {
    return (
      Number.isSafeInteger(body.paymentTypeId) &&
      body.paymentTypeId > 0 &&
      validCheckList(body.checks, body.amount) &&
      // The UI never offers CLEARED without the permission; the server checks it again.
      (!clearingStatuses(body.checks).has('CLEARED') || this.canAuthorizeClearing)
    );
  }

  /** `GET /v2/base-teller/deposits/{receiptNumber}`: reprints and recovery read stored data only. */
  depositReceipt(receiptNumber: string) {
    return this.get<BaseTellerDepositReceipt>(DEPOSITS_PATH + '/' + encodeURIComponent(receiptNumber));
  }

  /** `GET /{sessionId}/receipt`: the consolidated session receipt. Reading it never posts. */
  sessionReceipt(sessionId: number) {
    return this.get<SessionReceipt>(SESSION_PATH + '/' + sessionId + '/receipt');
  }

  /** Leaves a resolved standalone check result. A pending operation keeps its evidence on screen. */
  clearResult(): void {
    if (this.pending() || this.busy()) return;
    this.lastReceipt.set(null);
    this.state.set(null);
    this.error.set('');
    this.errorCode.set('');
    this.operationReference.set('');
  }

  resumeRequest() {
    return this.canResumeRequest ? this.dispatch(this.pending()!, true) : Promise.resolve(null);
  }

  private async dispatch(
    operation: PendingOperation,
    replay = false
  ): Promise<DepositResult | MultiDepositSession | BaseTellerDepositReceipt | null> {
    this.busy.set(true);
    this.stale.set(true);
    this.state.set('submitting');
    this.error.set('');
    this.errorCode.set('');
    this.operationReference.set(operation.key);
    const kind = operation.mutation.kind;
    const body = { ...operation.mutation.body, idempotencyKey: operation.key };
    this.receiptMissing.set(false);
    try {
      if (kind === 'check-deposit') {
        const receipt = await this.post<BaseTellerDepositReceipt>(DEPOSITS_PATH, body);
        this.acceptReceipt(receipt, standaloneReceiptNumber(operation.key));
        this.stale.set(false);
        return receipt;
      }
      const response =
        kind === 'open'
          ? await this.post<MultiDepositSession>(SESSION_PATH, body)
          : await this.post<MultiDepositSession | DepositResult>(
              SESSION_PATH + '/' + operation.sessionId + '/' + kind,
              { ...body, expectedVersion: operation.version }
            );
      const result = 'outcome' in response ? response : null;
      if ((kind === 'deposits') !== !!result) throw new Error('Unexpected multi-deposit response');
      const snapshot = result?.session ?? (response as MultiDepositSession);
      this.accept(snapshot, operation.sessionId ?? undefined);
      if (result) {
        const outcomes: Record<DepositResult['outcome'], OperationState | null> = {
          POSTED: 'posted',
          PENDING_COLLECTION: 'pending',
          FAILED: 'failed',
          UNCERTAIN: 'uncertain',
          SHORTFALL: null
        };
        if (!Object.hasOwn(outcomes, result.outcome)) throw new Error('Unexpected deposit outcome');
        this.state.set(outcomes[result.outcome]);
        if (result.deposit?.operationId) this.operationReference.set(result.deposit.operationId);
        if (result.failureMessage) this.error.set(result.failureMessage);
        if (result.receipt) {
          this.lastReceipt.set(result.receipt);
          // A posted check whose native command left no savings transaction is not a confirmed posting.
          if (result.outcome === 'POSTED' && receiptOutcome(result.receipt) === 'unconfirmed')
            this.state.set('unconfirmed');
        }
      } else {
        this.state.set(null);
      }
      this.clearPending();
      this.stale.set(false);
      if (snapshot.status === 'COMPLETED') {
        try {
          await this.readReconciliation(snapshot.id);
        } catch (error) {
          this.report(error);
        }
      }
      return response;
    } catch (error) {
      this.report(error);
      // A structured API rejection for an original request is definitive. A rejection while replaying an
      // uncertain request may describe the replay alone, so preserve the original reference.
      if (!replay && this.definiteRejection(error)) {
        this.clearPending();
        this.state.set('failed');
        // A rejected check deposit outside a session changed no session state, so nothing needs a refresh.
        if (kind === 'check-deposit') this.stale.set(false);
      } else {
        this.state.set('uncertain');
        this.busy.set(false);
        // Look for a committed version or a native reservation. This read never resubmits the request.
        await this.refresh(operation.sessionId ?? undefined);
      }
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  /** Reconciles an interrupted standalone check deposit through its receipt. Never resubmits. */
  private async resolveCheckDeposit(operation: PendingOperation): Promise<void> {
    const receiptNumber = standaloneReceiptNumber(operation.key);
    try {
      this.acceptReceipt(await firstValueFrom(this.depositReceipt(receiptNumber)), receiptNumber);
    } catch (error) {
      const envelope = this.envelope(error);
      const code = envelope.errors?.[0]?.userMessageGlobalisationCode || envelope.userMessageGlobalisationCode;
      // Any other failure leaves the outcome unknown: keep the request and block a replay.
      if (code === RECEIPT_NOT_FOUND) this.receiptMissing.set(true);
      else this.report(error);
      this.state.set('uncertain');
    }
  }

  private acceptReceipt(receipt: BaseTellerDepositReceipt, receiptNumber: string): void {
    if (
      receipt?.receiptNumber !== receiptNumber ||
      receipt.fundingType !== 'CHECK' ||
      sessionAmount(receipt.amount, 6) == null ||
      !Array.isArray(receipt.checks)
    )
      throw new Error('Unexpected deposit receipt');
    this.lastReceipt.set(receipt);
    this.operationReference.set(receipt.receiptNumber);
    const outcome = receiptOutcome(receipt);
    if (outcome === 'inProgress') {
      // The server has the operation but has not finished it: keep the original request and read again later.
      this.state.set('uncertain');
      return;
    }
    this.clearPending();
    this.receiptMissing.set(false);
    this.state.set(
      ({ posted: 'posted', pending: 'pending', failed: 'failed', unconfirmed: 'unconfirmed' } as const)[outcome]
    );
    this.error.set(outcome === 'failed' ? (receipt.failureMessage ?? '') : '');
  }

  canReconcile(actions: SessionAction[] = this.session()?.availableActions ?? []): boolean {
    return (
      !this.busy() &&
      !this.stale() &&
      actions.includes('RECONCILE') &&
      this.hasPermission('RECONCILE_' + SESSION_RESOURCE)
    );
  }

  async reconcile(): Promise<void> {
    const session = this.session();
    if (!session || !this.canReconcile()) return;
    this.busy.set(true);
    this.stale.set(true);
    this.state.set('reconciliation');
    let accepted = false;
    try {
      await this.post<SessionReconciliation>(SESSION_PATH + '/' + session.id + '/reconciliation', {
        idempotencyKey: this.operationKey(),
        expectedVersion: session.version
      });
      accepted = true;
      await this.readSession(session.id);
      this.state.set(null);
      this.error.set('');
      this.stale.set(false);
      const pending = this.pending();
      const current = this.session()!;
      if (
        pending?.version != null &&
        current.version > pending.version &&
        !current.availableActions.includes('RECONCILE')
      ) {
        this.clearPending();
      }
    } catch (error) {
      this.report(error);
      this.state.set(!accepted && this.definiteRejection(error) ? 'failed' : 'uncertain');
      this.reconciliationNeedsRefresh = true;
    } finally {
      this.busy.set(false);
    }
  }

  async leaveCompleted(): Promise<void> {
    if (this.pending() || this.busy() || ![
        'COMPLETED',
        'CANCELLED'
      ].includes(this.session()?.status ?? '')) return;
    this.session.set(null);
    this.reconciliation.set(null);
    this.state.set(null);
    await this.refresh();
  }

  private async readSession(id: number) {
    const session = await firstValueFrom(this.get<MultiDepositSession>(SESSION_PATH + '/' + id));
    this.accept(session, id);
    return session;
  }

  private async readReconciliation(id: number) {
    this.reconciliation.set(null);
    const result = await firstValueFrom(this.get<SessionReconciliation>(SESSION_PATH + '/' + id + '/reconciliation'));
    if (result?.sessionId !== id || !result.summary || !Array.isArray(result.blockers))
      throw new Error('Invalid reconciliation');
    this.reconciliation.set(result);
  }

  private accept(session: MultiDepositSession, expectedId?: number): void {
    if (
      !Number.isSafeInteger(session?.id) ||
      (expectedId != null && session.id !== expectedId) ||
      !Number.isSafeInteger(session.version) ||
      !Array.isArray(session.availableActions) ||
      !Array.isArray(session.blockers) ||
      !Array.isArray(session.deposits) ||
      !session.customer ||
      !session.cashier ||
      !session.balance ||
      [
        'cashReceived',
        'allocated',
        'reserved',
        'changeDelivered',
        'available',
        'remaining'
      ].some(
        (field) =>
          sessionAmount(session.balance[field as keyof MultiDepositSession['balance']], session.decimalPlaces) == null
      )
    ) {
      throw new Error('Invalid multi-deposit session');
    }
    const current = this.session();
    if (current?.id === session.id && current.version > session.version) throw new Error('Stale multi-deposit session');
    this.session.set(session);
  }

  private operationKey(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(
      ''
    );
  }

  private clearPending(): void {
    try {
      sessionStorage.removeItem(this.storageKey);
      this.pending.set(null);
    } catch {
      this.storageBlocked.set(true);
    }
  }

  private envelope(error: unknown): {
    errors?: Array<{ userMessageGlobalisationCode?: string; defaultUserMessage?: string }>;
    defaultUserMessage?: string;
    userMessageGlobalisationCode?: string;
  } {
    if (!(error instanceof HttpErrorResponse)) return {};
    try {
      return (typeof error.error === 'string' ? JSON.parse(error.error) : error.error) ?? {};
    } catch {
      return {};
    }
  }

  private definiteRejection(error: unknown): boolean {
    return error instanceof HttpErrorResponse && [
        400,
        401,
        403,
        404,
        405,
        409,
        422
      ].includes(
        error.status
      ) && !!(this.envelope(error).errors?.length || this.envelope(error).userMessageGlobalisationCode);
  }

  private report(error: unknown): void {
    const envelope = this.envelope(error);
    const detail = envelope.errors?.[0];
    this.error.set(detail?.defaultUserMessage || envelope.defaultUserMessage || '');
    const code =
      (detail?.userMessageGlobalisationCode || envelope.userMessageGlobalisationCode)?.replace(
        'error.msg.base.teller.deposit.session.',
        ''
      ) ?? '';
    if (code) this.errorCode.set(code);
  }

  private options() {
    return {
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true),
      responseType: 'text' as const
    };
  }

  private get<T>(path: string, params: Record<string, string> = {}) {
    return this.http.get(path, { ...this.options(), params }).pipe(timeout(30000), map(parseExchangeResponse<T>));
  }

  private post<T>(path: string, body: object) {
    const exactJson = JSON.stringify(body).replace(/"amount":"(\d{1,13}(?:\.\d{1,6})?)"/g, '"amount":$1');
    return firstValueFrom(
      this.http
        .post(path, exactJson, {
          ...this.options(),
          headers: { 'Content-Type': 'application/json' }
        })
        .pipe(timeout(30000), map(parseExchangeResponse<T>))
    );
  }
}
