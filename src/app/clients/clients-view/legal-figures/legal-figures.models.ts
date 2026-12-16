/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export const LEGAL_FIGURE_PAGE_SIZE = 20;
export const LEGAL_FIGURE_MAX_OFFSET = 100_000;

export type FigureRole =
  'SHAREHOLDER' | 'BENEFICIAL_OWNER' | 'ATTORNEY' | 'LEGAL_REPRESENTATIVE' | 'BOARD_MEMBER' | 'EXECUTIVE';
export type FigureRoleFilter = FigureRole | 'LEGAL_POWER' | 'GOVERNANCE';

export interface FigureQuery {
  role?: FigureRoleFilter;
  q?: string;
  offset: number;
  limit: number;
}

export interface CodeOption {
  id: number;
  code?: string | null;
  description?: string | null;
  requiresText?: boolean | null;
}

export interface UserRef {
  id: number;
  username?: string | null;
  displayName?: string | null;
}

export interface FigureDocument {
  type: string;
  statusCode: string;
  severity: string;
  expiryDate?: string | null;
  daysRemaining?: number | null;
  referenceDate?: string | null;
  params?: Record<string, unknown> | null;
}

export interface DocumentStatus {
  primary?: FigureDocument | null;
  documents: FigureDocument[];
}

export interface ShareholdingSummary {
  shares: number;
  ownershipPercentage?: number | null;
}

export interface PositionView {
  boardPosition?: CodeOption | null;
  executivePosition?: CodeOption | null;
  executivePositionOther?: string | null;
}

export interface FigureRow {
  id: number;
  version: number;
  personType: string;
  displayName: string;
  rfc?: string | null;
  linkedClientId?: number | null;
  gender?: CodeOption | null;
  roles: string[];
  shareholding?: ShareholdingSummary | null;
  position?: PositionView | null;
  documentStatus?: FigureDocument | null;
}

interface Page<T> {
  totalFilteredRecords: number;
  offset: number;
  limit: number;
  pageItems: T[];
}
export type FigurePage = Page<FigureRow>;

export interface RoleCounts {
  shareholders: number;
  beneficialOwners: number;
  attorneys: number;
  legalRepresentatives: number;
  boardMembers: number;
  executives: number;
}

export interface Capital {
  status: string;
  totalShares: number | null;
  assignedShares: number;
  unassignedShares: number | null;
  assignedPercentage: number | null;
  unassignedPercentage: number | null;
}

export interface ShareholderSlice extends ShareholdingSummary {
  figureId: number;
  displayName: string;
  personType: string;
  exactOwnershipPercentage?: number | null;
}

export interface OtherShareholders extends ShareholdingSummary {
  count: number;
}

export interface PositionHolder extends PositionView {
  figureId: number;
  displayName: string;
  gender?: CodeOption | null;
}

export interface Summary {
  companyId: number;
  businessDate: string;
  totalActiveFigures: number;
  roleCounts: RoleCounts;
  figuresWithLegalPower: number;
  figuresWithGovernanceRole: number;
  positions: PositionHolder[];
  capital: Capital;
  shareholdingDistribution: ShareholderSlice[];
  otherShareholders?: OtherShareholders | null;
  hasBeneficialOwner: boolean;
  complianceSignals: {
    hasBeneficialOwner: boolean;
    capitalStatus: string;
    capitalFullyAssigned: boolean | null;
    expiredIdentifications: number;
    expiringIdentifications: number;
    naturalFiguresWithoutIdentification: number;
    revokedPowers: number;
  };
}

export interface IdentityView {
  displayName: string;
  firstName?: string | null;
  lastName?: string | null;
  secondLastName?: string | null;
  legalName?: string | null;
  rfc?: string | null;
  curp?: string | null;
  nationality?: CodeOption | null;
  constitutionDate?: string | null;
  email?: string | null;
  phone?: string | null;
  gender?: CodeOption | null;
}

export interface LinkedClientView {
  id: number;
  accountNo: string;
  displayName: string;
}

export interface AddressView {
  street?: string | null;
  exteriorNumber?: string | null;
  interiorNumber?: string | null;
  settlementId?: string | null;
  postalCode?: string | null;
  settlement?: string | null;
  city?: string | null;
  municipality?: string | null;
  state?: string | null;
}

export interface ShareholdingView extends ShareholdingSummary {
  totalShares?: number | null;
  exactOwnershipPercentage?: number | null;
  industryClassId: number;
  occupationId?: number | null;
}

export interface CriterionView {
  code: string;
  derived: boolean;
}

export interface PowerView {
  deedNumber?: string | null;
  volume?: string | null;
  registrationDate?: string | null;
  mercantileFolio?: string | null;
  notaryName?: string | null;
  notaryNumber?: number | null;
  city?: { id: string; name: string; municipality?: string | null; state?: string | null } | null;
  status?: string | null;
  revokedOn?: string | null;
}

export interface IdentificationView {
  type?: CodeOption | null;
  typeCode?: string | null;
  folio?: string | null;
  expiryDate?: string | null;
}

export interface AuditView {
  createdOn: string;
  createdBy?: UserRef | null;
  updatedOn?: string | null;
  updatedBy?: UserRef | null;
}

export interface HistorySummary {
  createdOn: string;
  createdBy?: UserRef | null;
  changeCount: number;
  totalEntries: number;
  lastChangedOn?: string | null;
}

export interface RemovalView {
  reason?: CodeOption | null;
  note?: string | null;
  removedOn: string;
  removedBy?: UserRef | null;
}

export interface FigureDetail {
  id: number;
  companyId: number;
  version: number;
  status: string;
  personType: string;
  identity: IdentityView;
  linkedClient?: LinkedClientView | null;
  address?: AddressView | null;
  roles: string[];
  shareholding?: ShareholdingView | null;
  controlCriteria?: CriterionView[] | null;
  powerOfAttorney?: PowerView | null;
  position?: PositionView | null;
  identification?: IdentificationView | null;
  documentStatus?: DocumentStatus | null;
  audit?: AuditView | null;
  history?: HistorySummary | null;
  removal?: RemovalView | null;
}

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
  redacted: boolean;
}

export interface HistoryEntry {
  id: number;
  action: string;
  createdOn: string;
  actor?: UserRef | null;
  roles?: string[] | null;
  changes?: FieldChange[] | null;
  removal?: { reason?: CodeOption | null; note?: string | null; impact?: Record<string, unknown> | null } | null;
  migration?: Record<string, unknown> | null;
}

export type HistoryPage = Page<HistoryEntry>;

interface RemovalImpact {
  rolesRemoved: string[];
  sharesReleased: number;
  releasedOwnershipPercentage?: number | null;
  beneficialOwnersBefore: number;
  beneficialOwnersAfter: number;
  lastRepresentative: boolean;
}

export interface RemovalImpactView extends RemovalImpact {
  figureId: number;
  companyId: number;
  displayName: string;
  personType: string;
  version: number;
  roleCount: number;
  confirmationRequired: boolean;
  businessDate: string;
}

export interface RemovalRequest {
  version: number;
  reasonId: number;
  note?: string;
  confirmLastRepresentative: boolean;
}

export interface Template {
  businessDate: string;
  capital: { status: string; totalShares: number | null; assignedShares: number; availableShares: number | null };
  personTypes: { code: string; allowedRoles: string[]; identificationRequired: boolean }[];
  roles: { code: string; sections: string[]; naturalPersonOnly: boolean }[];
  controlCriteria: CriterionView[];
  beneficialOwnerCapitalThresholdPercentage: number;
  identificationExpiryWarningDays: number;
  nationalityOptions: CodeOption[];
  identificationTypeOptions: (CodeOption & { typeCode: string; expiryRequired: boolean })[];
  genderOptions: CodeOption[];
  boardPositionOptions: CodeOption[];
  executivePositionOptions: CodeOption[];
  removalReasonOptions: CodeOption[];
  powerStatusOptions: string[];
  capabilities: { shareholdingCatalogAvailable: boolean; clientSearch: boolean };
  permissions: {
    canCreate: boolean;
    canUpdate: boolean;
    canRemove: boolean;
    canUpdateCapital: boolean;
    canLinkClients: boolean;
  };
  catalogs: { states: string; postalCode: string; cities: string };
}

export interface CommandProcessingResult {
  rollbackTransaction?: boolean | null;
  commandId?: number | null;
  officeId?: number | null;
  clientId?: number | null;
  resourceId?: number | null;
  changes?: (Partial<RemovalImpact> & { version?: number; totalShares?: number }) | null;
}

export type FigurePersonType = 'NATURAL' | 'LEGAL';

export interface ClientMatch {
  clientId: number;
  accountNo: string;
  displayName: string;
  personType: FigurePersonType;
  officeName?: string | null;
  existingFigureId?: number | null;
}

export interface ClientSearchResult {
  items: ClientMatch[];
  truncated: boolean;
  limit: number;
}

export interface ClientIdentity {
  clientId: number;
  personType: FigurePersonType;
  firstName?: string | null;
  lastName?: string | null;
  legalName?: string | null;
  rfc?: string | null;
  curp?: string | null;
  constitutionDate?: string | null;
  email?: string | null;
  phone?: string | null;
  genderId?: number | null;
  existingFigureId?: number | null;
  issues: string[];
}

interface FigureWriteBase {
  version?: number;
  linkedClientId?: number;
  rfc: string;
  nationalityId: number;
  roles: string[];
  shareholding?: { shares: number; industryClassId: number; occupationId?: number };
  controlCriteria?: string[];
  powerOfAttorney?: {
    deedNumber: string;
    volume: string;
    registrationDate: string;
    notaryName: string;
    notaryNumber: number;
    cityId: string;
    mercantileFolio?: string;
  };
  position?: { boardPositionId?: number; executivePositionId?: number; executivePositionOther?: string };
}

export type FigureWrite = FigureWriteBase &
  (
    | {
        personType: 'NATURAL';
        firstName: string;
        lastName: string;
        secondLastName?: string;
        curp?: string;
        genderId?: number;
        identification: { idTypeId: number; folio: string; expiryDate?: string };
      }
    | {
        personType: 'LEGAL';
        legalName: string;
        constitutionDate: string;
        email: string;
        phone: string;
        address: { street: string; exteriorNumber: string; interiorNumber?: string; settlementId: string };
      }
  );

export interface CapitalWrite {
  totalShares: number;
  expectedTotalShares: number | null;
}
