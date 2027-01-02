/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { CONFIGURATION_LINKS, ConfigurationLink } from '../base-teller/workspace/teller-configuration-links';
import { fxError } from './foreign-currency-error';

type HttpFailure = { status?: number; error?: unknown; name?: string };

/** What a failed teller request means: a localized message and, where one exists, the screen that resolves it. */
export interface FxTradeError {
  key: string;
  link?: ConfigurationLink;
}

const PREFIX = 'error.msg.base.teller.fx.';
/** The drawer inventory is shared with cash exchanges and reports under their prefix. */
const INVENTORY_PREFIX = 'error.msg.base.teller.cash.exchange.';

const DRAWER = extract('fx.drawerRequired');
const UNFUNDED = extract('fx.trade.errors.drawerUnfunded');
const SESSION = extract('fx.trade.errors.sessionRestart');
const RATE_CHANGED = extract('fx.trade.errors.rateChanged');
const IDENTIFICATION = extract('fx.trade.errors.identification');
const REFERENCE = extract('fx.trade.errors.reference');
const BREAKDOWN = extract('fx.trade.errors.breakdown');
const DENOMINATIONS_CHANGED = extract('fx.trade.errors.denominationsChanged');
const DENOMINATION_STOCK = extract('fx.trade.errors.denominationStock');
const INSUFFICIENT_CASH = extract('fx.trade.errors.insufficientCash');
const ACCOUNTING = extract('fx.trade.errors.accounting');
const POLICY = extract('fx.trade.errors.policy');
const PREVIEW_STALE = extract('fx.trade.errors.previewStale');
const DUPLICATE = extract('fx.trade.errors.duplicate');
const RECEIPT = extract('fx.trade.errors.receipt');
const NETWORK = extract('fx.trade.errors.network');

const ERRORS: Readonly<Record<string, string>> = {
  'cashier.required': DRAWER,
  'cashier.assignment': DRAWER,
  'drawer.currency.not.opened': UNFUNDED,
  'rate.not.published': extract('fx.trade.errors.rateNotPublished'),
  'rate.not.activated': SESSION,
  'rate.stale': RATE_CHANGED,
  'rate.invalid': RATE_CHANGED,
  'session.required': SESSION,
  'session.expired': SESSION,
  'policy.required': POLICY,
  'rounding.not.configured': POLICY,
  'amount.limit': extract('fx.trade.errors.amountLimit'),
  'amount.precision': extract('fx.invalidAmount'),
  'amount.invalid': extract('fx.invalidAmount'),
  'identification.required': IDENTIFICATION,
  'identification.invalid': IDENTIFICATION,
  'identification.request': IDENTIFICATION,
  'reference.required': REFERENCE,
  'reference.invalid': REFERENCE,
  'denominations.mismatch': BREAKDOWN,
  'denominations.total': BREAKDOWN,
  'denominations.required': BREAKDOWN,
  'quantity.invalid': BREAKDOWN,
  'denomination.unsupported': DENOMINATIONS_CHANGED,
  'denomination.invalid': DENOMINATIONS_CHANGED,
  'denomination.configuration': DENOMINATIONS_CHANGED,
  'inventory.insufficient': DENOMINATION_STOCK,
  'inventory.mismatch': DENOMINATION_STOCK,
  'balance.insufficient': INSUFFICIENT_CASH,
  'preview.expired': extract('fx.trade.errors.previewExpired'),
  'preview.required': PREVIEW_STALE,
  'preview.unknown': PREVIEW_STALE,
  'preview.used': PREVIEW_STALE,
  'preview.mismatch': PREVIEW_STALE,
  'preview.stale': PREVIEW_STALE,
  'idempotency.conflict': DUPLICATE,
  'idempotency.invalid': DUPLICATE,
  'receipt.incomplete': RECEIPT,
  'transaction.not.found': RECEIPT
};
const INVENTORY_ERRORS: Readonly<Record<string, string>> = {
  'inventory.unknown': extract('fx.trade.errors.inventoryUnknown'),
  'drawer.closed': extract('fx.trade.errors.drawerClosed'),
  'multi.deposit.session.active': extract('fx.trade.errors.depositSession')
};
const LINKS: Readonly<Record<string, ConfigurationLink>> = {
  [DRAWER]: CONFIGURATION_LINKS.provisioning,
  [UNFUNDED]: CONFIGURATION_LINKS.provisioning,
  [INSUFFICIENT_CASH]: CONFIGURATION_LINKS.provisioning,
  [DENOMINATIONS_CHANGED]: CONFIGURATION_LINKS.catalog
};

/** Every globalisation code of a Fineract error body, which arrives as text. */
export function fxErrorCodes(error: HttpFailure | null | undefined): string[] {
  let body = error?.error;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return [];
    }
  }
  const data = body as
    | { userMessageGlobalisationCode?: unknown; errors?: { userMessageGlobalisationCode?: unknown }[] }
    | null
    | undefined;
  return [
    data?.userMessageGlobalisationCode,
    ...(Array.isArray(data?.errors) ? data.errors.map((entry) => entry?.userMessageGlobalisationCode) : [])
  ].filter((code): code is string => typeof code === 'string');
}

/** A rule of the trade itself refused the request. Fineract answers those with HTTP 403, like a missing permission. */
export function isFxDomainError(error: HttpFailure): boolean {
  return fxErrorCodes(error).some((code) => code.startsWith(PREFIX) || code.startsWith(INVENTORY_PREFIX));
}

/** The lookup's own answer that the key committed nothing, as opposed to any other kind of 404. */
export function isTradeNotFound(error: HttpFailure): boolean {
  return fxErrorCodes(error).includes(PREFIX + 'transaction.not.found');
}

/** The key of the request already belongs to another trade. */
export function isKeyConflict(error: HttpFailure): boolean {
  return fxErrorCodes(error).includes(PREFIX + 'idempotency.conflict');
}

export function fxTradeError(error: HttpFailure): FxTradeError {
  for (const code of fxErrorCodes(error)) {
    const key = code.startsWith(PREFIX)
      ? ERRORS[code.slice(PREFIX.length)] || (code.startsWith(PREFIX + 'accounting.') ? ACCOUNTING : undefined)
      : code.startsWith(INVENTORY_PREFIX)
        ? INVENTORY_ERRORS[code.slice(INVENTORY_PREFIX.length)]
        : undefined;
    if (key) return { key, link: LINKS[key] };
  }
  if (error?.name === 'TimeoutError' || error?.status === 0) return { key: NETWORK };
  // Another request changed the same data at the same time.
  if (error?.status === 409) return { key: PREVIEW_STALE };
  return { key: fxError(error) };
}
