/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  Investment,
  InvestmentPage
} from '../../src/app/products/investment-products/investment-contracting/investment-contracting.models';

/** Answers GET /v1/investment-applications like the backend: filters, sorts and pages one customer's investments. */
export function listInvestments(rows: Investment[], url: URL): InvestmentPage {
  const query = (name: string) => url.searchParams.get(name) ?? '';
  const owned = rows.filter((row) => row.clientId === Number(query('clientId')));
  const search = query('search').toLowerCase();
  const statuses = query('status').split(',').filter(Boolean);
  const matching = owned.filter(
    (row) => (!search || [
          row.applicationId,
          row.productName,
          row.nativeAccountNo
        ].some((value) =>
          value?.toLowerCase().includes(search)
        )) && (!query('investmentType') || row.investmentType === query('investmentType')) && (!query('productId') || row.productId === Number(query('productId'))) && (!statuses.length || statuses.includes(row.lifecycle)) && (!query('maturityFrom') || (row.maturityDate ?? '') >= query('maturityFrom')) && (!query('maturityTo') || (!!row.maturityDate && row.maturityDate <= query('maturityTo')))
  );
  const field = (query('orderBy') || 'createdAtUtc') as 'createdAtUtc' | 'productName' | 'openingDate' | 'maturityDate';
  const direction = query('sortOrder') === 'ASC' ? 1 : -1;
  const sorted = matching.sort((left, right) => direction * (left[field] ?? '').localeCompare(right[field] ?? ''));
  const offset = Number(query('offset') || 0);
  return {
    totalFilteredRecords: matching.length,
    pageItems: sorted.slice(offset, offset + Number(query('limit') || 20)),
    products: [
      ...new Map(
        owned.map((row) => [
          row.productId,
          { productId: row.productId, productName: row.productName }
        ])
      ).values()
    ]
  };
}
