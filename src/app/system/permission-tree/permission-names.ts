/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { TranslateService } from '@ngx-translate/core';

/**
 * Translated name of a permission group, such as Portfolio.
 * @param {TranslateService} translate Translation service.
 * @param {string} grouping Group name.
 */
export function groupName(translate: TranslateService, grouping: string): string {
  if (!grouping) {
    return grouping;
  }
  const translationKey = `labels.catalogs.${grouping}`;
  const translated = translate.instant(translationKey);
  if (translated && translated !== translationKey) {
    return translated;
  }
  let name = grouping;
  if (name.indexOf('portfolio_') > -1) {
    name = name.replace('portfolio_', '');
  }
  if (name.indexOf('transaction_') > -1) {
    const parts = name.split('_');
    name = parts[1] + ' ' + parts[0].charAt(0).toUpperCase() + parts[0].slice(1) + 's';
  }
  if (/^[A-Z0-9_]+$/.test(name)) {
    return humanize(name);
  }
  return name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, ' ');
}

/**
 * Name of a permission, with the kind of record when it is listed right under its group.
 * @param {TranslateService} translate Translation service.
 * @param {string} code Permission code, without the checker suffix.
 * @param {string} entity Kind of record of the permission.
 * @param {string} grouping Group of the permission.
 * @param {boolean} withEntity Whether to add the kind of record to the name.
 */
export function permissionName(
  translate: TranslateService,
  code: string,
  entity: string,
  grouping: string,
  withEntity: boolean
): string {
  if (!entity) {
    // Special permissions, such as ALL_FUNCTIONS, have no kind of record.
    const underscoreIndex = code.indexOf('_');
    if (underscoreIndex === -1) {
      return actionName(translate, code);
    }
    return `${actionName(translate, code.substring(0, underscoreIndex))} ${entityName(translate, code.substring(underscoreIndex + 1))}`;
  }

  let action = code.endsWith(`_${entity}`) ? code.slice(0, -(entity.length + 1)) : code;
  // Reports can only be viewed.
  if (grouping === 'report' && action === 'READ') {
    action = 'VIEW';
  }
  const name = actionName(translate, action);
  return withEntity ? `${name} ${entityName(translate, entity)}` : name;
}

/**
 * Translated name of a kind of record, such as Client. Names of reports and data tables are kept as they are.
 * @param {TranslateService} translate Translation service.
 * @param {string} entity Entity name.
 */
export function entityName(translate: TranslateService, entity: string): string {
  return translateOr(translate, `labels.permissions.entities.${entity}`, () =>
    /^[A-Z0-9_]+$/.test(entity) ? humanize(entity) : entity
  );
}

/**
 * Translated name of an action, such as Create.
 * @param {TranslateService} translate Translation service.
 * @param {string} action Action code.
 */
function actionName(translate: TranslateService, action: string): string {
  return translateOr(translate, `labels.permissions.actions.${action}`, () => humanize(action));
}

function translateOr(translate: TranslateService, key: string, fallback: () => string): string {
  const translated = translate.instant(key);
  return translated && translated !== key ? translated : fallback();
}

/** Turns a code such as ACCEPT_TRANSFER into Accept transfer. */
function humanize(code: string): string {
  const text = code.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
