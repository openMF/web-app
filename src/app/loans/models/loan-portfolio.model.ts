/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface LoanPortfolioField {
  column: string;
  table?: string;
}

export type LoanPortfolioFilter = { field: LoanPortfolioField } & (
  | { text: string }
  | { min: number | null; max: number | null }
  | { from: string | null; to: string | null }
  | { value: boolean }
  | { values: string[] }
);

export interface LoanPortfolioQuery {
  offset: number;
  limit: number;
  officeId: number | null;
  productId: number | null;
  includeClosed: boolean;
  search: string;
  sort: { field: LoanPortfolioField; direction: 'asc' | 'desc' } | null;
  filters: LoanPortfolioFilter[];
  columns: LoanPortfolioField[];
}

export interface LoanPortfolioPage {
  pageItems: LoanPortfolioRow[];
  totalFilteredRecords: number;
}

export interface LoanPortfolioRow {
  id: number;
  loanType: { id: number; code: string; value: string };
}
