/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject, Injectable } from '@angular/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { canReadOfficeAudit } from './view-office/change-history-tab/office-audit';
import type { Profile } from './branch';

export interface PendingOfficeType {
  commandId?: number;
  resolvedId?: number;
  savedAt?: number;
  replacesPartial?: number;
  etag?: string;
  officeId?: number;
  type: Profile['officeType'];
}

/** The legacy office command cannot carry profile fields. Keep only the maker's follow-up intent. */
@Injectable({ providedIn: 'root' })
export class PendingOfficeTypeService {
  private auth = inject(AuthenticationService);
  private settings = inject(SettingsService);
  get canReadAudit() {
    return canReadOfficeAudit(this.auth.getCredentials());
  }

  current(item: PendingOfficeType, scope: string) {
    return (
      scope === this.key &&
      this.list().some(
        (record) =>
          record.commandId === item.commandId &&
          record.officeId === item.officeId &&
          record.savedAt === item.savedAt &&
          record.replacesPartial === item.replacesPartial &&
          record.etag === item.etag &&
          record.type === item.type
      )
    );
  }

  verify(
    item: PendingOfficeType,
    scope: string,
    audit: { id: number; entityName: string; actionName: string; processingResult: string; resourceId: number }
  ) {
    const id = Number(audit?.resourceId);
    if (
      !this.canReadAudit ||
      !this.current(item, scope) ||
      !item.commandId ||
      Number(audit?.id) !== item.commandId ||
      audit.entityName !== 'OFFICE' ||
      audit.actionName !== (item.officeId ? 'UPDATE' : 'CREATE') ||
      audit.processingResult !== 'Processed' ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      (item.resolvedId && item.resolvedId !== id) ||
      (item.officeId && item.officeId !== id)
    )
      return null;
    // Link a queued CREATE to the resulting office without changing its audit action.
    const commandId = item.commandId;
    const records = this.list();
    const others = records.filter(
      (record) => (record.officeId ?? record.resolvedId) === id && record.commandId !== item.commandId
    );
    // A competing draft must not invalidate an already verified command or be erased by it.
    if (records.some((record) => record.commandId === commandId && record.resolvedId === id)) return id;
    // A command can retire only the partial save that was present when it was queued.
    if (others.some((record) => !record.commandId && record.savedAt !== item.replacesPartial)) return null;
    // Only a processed successor can supersede an approved request.
    if (others.some((record) => record.resolvedId && record.commandId && record.commandId > commandId)) return null;
    this.store(
      records
        .filter((record) => !others.includes(record) || (record.commandId && record.commandId > commandId))
        .map((record) => (record.commandId === item.commandId ? { ...record, resolvedId: id } : record))
    );
    return id;
  }

  private memory = new Map<string, PendingOfficeType[]>();

  get key() {
    const user = this.auth.getCredentials()?.userId;
    return JSON.stringify([
      'pending-office-type',
      this.settings.baseServerUrl,
      this.settings.tenantIdentifier,
      user
    ]);
  }

  list(key = this.key): PendingOfficeType[] {
    if (this.memory.has(key)) return this.memory.get(key)!;
    try {
      const items = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(items))
        return items.filter(
          (item) =>
            ((Number.isSafeInteger(item?.commandId) && item.commandId > 0) ||
              (item?.commandId === undefined &&
                Number.isSafeInteger(item?.officeId) &&
                Number.isSafeInteger(item?.savedAt))) &&
            (item.etag === undefined || (typeof item.etag === 'string' && /^"[^"\r\n]*"$/.test(item.etag))) &&
            (item.resolvedId === undefined || (Number.isSafeInteger(item.resolvedId) && item.resolvedId > 0)) &&
            (item.officeId === undefined || (Number.isSafeInteger(item.officeId) && item.officeId > 0)) &&
            (item.type === 'FIXED' || item.type === 'MOBILE')
        );
    } catch {
      // Storage may be disabled in this browser.
    }
    return this.memory.get(key) ?? [];
  }

  remember(commandId: number, type: Profile['officeType'], officeId?: number, etag?: string, scope = this.key) {
    if (!Number.isSafeInteger(commandId) || commandId <= 0) return;
    const records = this.list(scope);
    const replacesPartial = records.find((record) => !record.commandId && record.officeId === officeId)?.savedAt;
    this.store(
      [
        ...records.filter((item) => item.commandId !== commandId),
        { commandId, type, officeId, etag, replacesPartial }
      ],
      scope
    );
  }

  partial(officeId: number, type: Profile['officeType'], etag?: string, scope = this.key) {
    const item = { officeId, type, etag, savedAt: Date.now() };
    this.store(
      [
        ...this.list(scope).filter((record) => record.commandId || record.officeId !== officeId),
        item
      ],
      scope
    );
    return item;
  }

  remove(item: PendingOfficeType, scope: string, applied = false) {
    if (!this.current(item, scope)) return;
    this.store(
      this.list().filter((record) =>
        item.commandId
          ? record.commandId !== item.commandId
          : record.commandId
            ? !applied || record.resolvedId !== item.officeId
            : record.officeId !== item.officeId
      )
    );
  }

  private store(items: PendingOfficeType[], key = this.key) {
    try {
      if (items.length) localStorage.setItem(key, JSON.stringify(items));
      else localStorage.removeItem(key);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, items);
    }
  }
}
