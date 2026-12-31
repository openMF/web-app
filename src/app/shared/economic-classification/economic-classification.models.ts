/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Response bodies of the savings-plugin classification catalog APIs (WEB-1571 BE-01 and BE-02):
 * `ClassificationViews` and `EconomicActivityViews.PopularClasses`.
 */

/** Effective Compliance risk level. Catalog entries Compliance has not configured use the default, LOW. */
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type EconomicGroup = 'PRIMARIA' | 'SECUNDARIA' | 'TERCIARIA';

export type IndustryLevel = 'SECTOR' | 'SUBSECTOR' | 'RAMA' | 'SUBRAMA' | 'CLASE';

/** The catalog version an answer comes from, e.g. `SCIAN_MX` 2023. */
export interface CatalogRef {
  code: string;
  version: string;
}

/** One imported version of a catalog. */
export interface CatalogVersion {
  version: string;
  /** True for the version served by the lookup and search endpoints. */
  active: boolean;
  /** Active selectable entries: six-digit classes or SINCO unit groups. */
  activeEntries: number;
  /** Changes whenever the version's entries or risk levels change. */
  revision: number;
  updatedOn: string;
}

/** `GET /v1/industry-catalog/metadata` and `GET /v1/occupations/metadata`. */
export interface CatalogMetadata {
  code: string;
  /** Null until a version is imported and activated. */
  activeVersion: string | null;
  activeEntries: number;
  defaultRiskLevel: RiskLevel;
  versions: CatalogVersion[];
}

/** A SCIAN sector. Grouped sectors such as 31–33 are one node with `code` 31. */
export interface IndustrySector {
  id: number;
  code: string;
  displayCode: string;
  name: string;
  economicGroup: EconomicGroup;
}

/** A SCIAN node below sector level. Risk fields are set for classes only. */
export interface IndustryNode {
  id: number;
  code: string;
  level: Exclude<IndustryLevel, 'SECTOR'>;
  name: string;
  riskLevel: RiskLevel | null;
  riskLevelConfigured: boolean | null;
}

/** The active classes of one subrama of a rama. */
export interface SubramaClasses {
  subrama: IndustryNode;
  classes: IndustryNode[];
}

/** One level of a class's hierarchy. `displayCode` holds the range of a grouped sector. */
export interface IndustryPathNode {
  id: number;
  level: IndustryLevel;
  code: string;
  displayCode: string;
  name: string;
}

/**
 * `GET /v1/industry-catalog/nodes/{code}/children`. A sector, subsector or subrama lists its
 * children in `nodes`; a rama lists its classes grouped by subrama in `subramas`.
 */
export interface IndustryChildren {
  catalog: CatalogRef;
  parent: IndustryPathNode;
  childLevel: Exclude<IndustryLevel, 'SECTOR'>;
  nodes: IndustryNode[];
  subramas: SubramaClasses[];
}

/** A six-digit SCIAN class with its sector, subsector, rama and subrama path. */
export interface IndustryClass {
  /** Internal id, stored by records such as legal figure shareholdings. */
  id: number;
  /** Official six-digit SCIAN code, used by client economic activity writes. */
  code: string;
  name: string;
  economicGroup: EconomicGroup;
  riskLevel: RiskLevel;
  riskLevelConfigured: boolean;
  /** Only active classes of the active version can be selected. */
  active: boolean;
  catalog: CatalogRef;
  path: IndustryPathNode[];
}

/** A SINCO occupation (grupo unitario). */
export interface Occupation {
  id: number;
  code: string;
  name: string;
  majorGroup: string;
  riskLevel: RiskLevel;
  riskLevelConfigured: boolean;
  active: boolean;
  catalog: CatalogRef;
}

/** Search results, best match first. `truncated` is true when more matches exist than the limit. */
export interface CatalogSearchResult<T> {
  catalog: CatalogRef;
  matchedBy: 'CODE' | 'NAME';
  items: T[];
  truncated: boolean;
}

/** `GET /v1/industry-catalog/classes/popular` (BE-02). */
export interface PopularIndustryClasses {
  officeId: number | null;
  institutionFallback: boolean;
  items: IndustryClass[];
}

/** Why a catalog read failed, for the inline states of the pickers. */
export type CatalogFailure = 'unavailable' | 'forbidden' | 'notFound' | 'invalid' | 'error';
