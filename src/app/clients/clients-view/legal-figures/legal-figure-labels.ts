/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { _ as extract } from '@ngx-translate/core';
import {
  CodeOption,
  CommandProcessingResult,
  FigureDocument,
  PositionView,
  Summary,
  UserRef
} from './legal-figures.models';

export const figureLabels: Record<string, string> = {
  other: extract('labels.legalFigures.other'),
  beneficialOwner: extract('labels.legalFigures.beneficialOwner'),
  shareholder: extract('labels.legalFigures.shareholder'),
  legal: extract('labels.legalFigures.legal'),
  natural: extract('labels.legalFigures.natural'),
  unknownPerson: extract('labels.legalFigures.unknownPerson'),
  created: extract('labels.legalFigures.created'),
  updated: extract('labels.legalFigures.updated'),
  removed: extract('labels.legalFigures.removed'),
  unknownEvent: extract('labels.legalFigures.unknownEvent'),
  attorney: extract('labels.legalFigures.attorney'),
  representative: extract('labels.legalFigures.representative'),
  boardMember: extract('labels.legalFigures.boardMember'),
  executive: extract('labels.legalFigures.executive'),
  unknownRole: extract('labels.legalFigures.unknownRole'),
  president: extract('labels.legalFigures.president'),
  secretary: extract('labels.legalFigures.secretary'),
  treasurer: extract('labels.legalFigures.treasurer'),
  statutoryAuditor: extract('labels.legalFigures.statutoryAuditor'),
  generalDirector: extract('labels.legalFigures.generalDirector'),
  financeDirector: extract('labels.legalFigures.financeDirector'),
  sale: extract('labels.legalFigures.sale'),
  resignation: extract('labels.legalFigures.resignation'),
  revocation: extract('labels.legalFigures.revocation'),
  death: extract('labels.legalFigures.death'),
  dataError: extract('labels.legalFigures.dataError'),
  assembly: extract('labels.legalFigures.assembly'),
  appoints: extract('labels.legalFigures.appoints'),
  voting: extract('labels.legalFigures.voting'),
  directs: extract('labels.legalFigures.directs'),
  capital25: extract('labels.legalFigures.capital25'),
  unknownCriterion: extract('labels.legalFigures.unknownCriterion'),
  identificationValid: extract('labels.legalFigures.identificationValid'),
  identificationExpiring: extract('labels.legalFigures.identificationExpiring'),
  identificationExpired: extract('labels.legalFigures.identificationExpired'),
  identificationNonExpiring: extract('labels.legalFigures.identificationNonExpiring'),
  powerValid: extract('labels.legalFigures.powerValid'),
  powerValidPlain: extract('labels.legalFigures.powerValidPlain'),
  powerRevoked: extract('labels.legalFigures.powerRevoked'),
  constitutionRecorded: extract('labels.legalFigures.constitutionRecorded'),
  documentUnknown: extract('labels.legalFigures.documentUnknown'),
  shareholderFemale: extract('labels.legalFigures.shareholderFemale'),
  beneficialOwnerFemale: extract('labels.legalFigures.beneficialOwnerFemale'),
  attorneyFemale: extract('labels.legalFigures.attorneyFemale'),
  representativeFemale: extract('labels.legalFigures.representativeFemale'),
  boardMemberFemale: extract('labels.legalFigures.boardMemberFemale'),
  executiveFemale: extract('labels.legalFigures.executiveFemale'),
  presidentFemale: extract('labels.legalFigures.presidentFemale'),
  secretaryFemale: extract('labels.legalFigures.secretaryFemale'),
  treasurerFemale: extract('labels.legalFigures.treasurerFemale'),
  statutoryAuditorFemale: extract('labels.legalFigures.statutoryAuditorFemale'),
  generalDirectorFemale: extract('labels.legalFigures.generalDirectorFemale'),
  financeDirectorFemale: extract('labels.legalFigures.financeDirectorFemale')
};
const roleLabels = new Map([
  [
    'SHAREHOLDER',
    'shareholder'
  ],
  [
    'BENEFICIAL_OWNER',
    'beneficialOwner'
  ],
  [
    'ATTORNEY',
    'attorney'
  ],
  [
    'LEGAL_REPRESENTATIVE',
    'representative'
  ],
  [
    'BOARD_MEMBER',
    'boardMember'
  ],
  [
    'EXECUTIVE',
    'executive'
  ]
]);
const feminineLabels = new Set([
  'shareholder',
  'beneficialOwner',
  'attorney',
  'representative',
  'boardMember',
  'executive',
  'president',
  'secretary',
  'treasurer',
  'statutoryAuditor',
  'generalDirector',
  'financeDirector'
]);
const positionLabels = new Map([
  [
    'PRESIDENT',
    'president'
  ],
  [
    'SECRETARY',
    'secretary'
  ],
  [
    'TREASURER',
    'treasurer'
  ],
  [
    'MEMBER',
    'boardMember'
  ],
  [
    'STATUTORY_AUDITOR',
    'statutoryAuditor'
  ],
  [
    'GENERAL_DIRECTOR',
    'generalDirector'
  ],
  [
    'FINANCE_DIRECTOR',
    'financeDirector'
  ]
]);
const reasonLabels = new Map([
  [
    'SALE_OF_SHARES',
    'sale'
  ],
  [
    'RESIGNATION',
    'resignation'
  ],
  [
    'POWER_REVOKED',
    'revocation'
  ],
  [
    'DEATH',
    'death'
  ],
  [
    'DATA_ENTRY_ERROR',
    'dataError'
  ],
  [
    'OTHER',
    'other'
  ]
]);

function gendered(key: string, gender?: CodeOption | null) {
  const code = gender?.code
    ?.toUpperCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
  const female = code === 'FEMALE' || code === 'FEMENINO' || code === 'MUJER' || code === 'F';
  return figureLabels[key + (female && feminineLabels.has(key) ? 'Female' : '')];
}

export function roleLabel(role: string, gender?: CodeOption | null) {
  return gendered(roleLabels.get(role) ?? 'unknownRole', gender);
}

export function positionLabel(position: CodeOption, gender?: CodeOption | null) {
  const key = positionLabels.get(position.code ?? '');
  return key ? gendered(key, gender) : '';
}

export function rolePosition(role: string, position?: PositionView | null): CodeOption | null {
  return (
    (role === 'BOARD_MEMBER' ? position?.boardPosition : role === 'EXECUTIVE' ? position?.executivePosition : null) ??
    null
  );
}

export function removalReasonLabel(reason: CodeOption) {
  const key = reasonLabels.get(reason.code ?? '');
  return key ? figureLabels[key] : '';
}

export function personTypeLabel(personType: string) {
  return figureLabels[personType === 'NATURAL' ? 'natural' : personType === 'LEGAL' ? 'legal' : 'unknownPerson'];
}

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toLocaleUpperCase() ?? '')
    .join('');
}

export function actorName(actor?: UserRef | null) {
  return actor?.displayName || actor?.username;
}

const criteria = new Map([
  [
    'ASSEMBLY_DECISIONS',
    'assembly'
  ],
  [
    'APPOINTS_BOARD',
    'appoints'
  ],
  [
    'VOTING_OVER_50',
    'voting'
  ],
  [
    'DIRECTS_MANAGEMENT',
    'directs'
  ],
  [
    'CAPITAL_25',
    'capital25'
  ]
]);

export function criterionLabel(code: string) {
  return figureLabels[criteria.get(code) ?? 'unknownCriterion'];
}

const documentLabels = new Map([
  [
    'IDENTIFICATION.VALID',
    'identificationValid'
  ],
  [
    'IDENTIFICATION.EXPIRING',
    'identificationExpiring'
  ],
  [
    'IDENTIFICATION.EXPIRED',
    'identificationExpired'
  ],
  [
    'IDENTIFICATION.NON_EXPIRING',
    'identificationNonExpiring'
  ],
  [
    'POWER_OF_ATTORNEY.VALID',
    'powerValid'
  ],
  [
    'POWER_OF_ATTORNEY.REVOKED',
    'powerRevoked'
  ],
  [
    'CONSTITUTION.RECORDED',
    'constitutionRecorded'
  ]
]);

export function documentPresentation(document?: FigureDocument | null) {
  const key = documentLabels.get(`${document?.type}.${document?.statusCode}`);
  const params = document?.params;
  const idType = typeof params?.['idType'] === 'string' && params['idType'] !== 'UNKNOWN' ? params['idType'] : '';
  const date = document?.referenceDate ?? (typeof params?.['date'] === 'string' ? params['date'] : null);
  const days = document?.daysRemaining ?? (typeof params?.['days'] === 'number' ? params['days'] : null);
  const year = document?.expiryDate?.slice(0, 4) ?? params?.['expiryYear'];
  const deed = typeof params?.['deedNumber'] === 'string' ? params['deedNumber'] : '';
  const missingDetails =
    (key === 'identificationValid' && !year) ||
    (key === 'identificationExpiring' && days == null) ||
    (key === 'constitutionRecorded' && !date);
  const known = key && !missingDetails;
  const style = (known || document?.statusCode === 'UNKNOWN') && document?.severity;
  const tone =
    style === 'OK' && known
      ? 'ok'
      : style === 'CRITICAL' && known
        ? 'critical'
        : style === 'WARNING'
          ? 'warning'
          : 'info';
  const icons = { ok: 'check_circle', critical: 'error', warning: 'warning', info: 'info' };
  return {
    key: figureLabels[known ? (key === 'powerValid' && !deed ? 'powerValidPlain' : key) : 'documentUnknown'],
    tone,
    icon: icons[tone],
    idType,
    date,
    days,
    year,
    deed
  };
}

export function figureReadError(error: HttpErrorResponse, workspace = false) {
  if (error.status === 401 || error.status === 403) return extract('errors.legalFigures.forbidden');
  if (workspace && [
      200,
      404,
      405,
      501
    ].includes(error.status)) return extract('errors.legalFigures.unavailable');
  if (error.status === 404) return extract('errors.legalFigures.notFound');
  return extract('errors.legalFigures.load');
}

export function figureErrorCodes(error: HttpErrorResponse): string[] {
  const body = error.error;
  if (!body || typeof body !== 'object') return [];
  return [
    body.userMessageGlobalisationCode,
    ...(Array.isArray(body.errors)
      ? body.errors.map(
          (entry: { userMessageGlobalisationCode?: string } | null) => entry?.userMessageGlobalisationCode
        )
      : [])
  ].filter((value): value is string => typeof value === 'string');
}

export function removalOutcome(result: CommandProcessingResult | null, figureId: number) {
  const targetsFigure = result?.resourceId === figureId;
  if (targetsFigure && result.rollbackTransaction !== true && Number.isInteger(result.changes?.version)) {
    return 'committed';
  }
  // Native maker-checker can return the existing figure ID and the rollback flag.
  if (
    result?.commandId &&
    (result.resourceId == null || targetsFigure) &&
    (result.rollbackTransaction === true || !result.changes)
  ) {
    return 'pending';
  }
  return 'uncertain';
}

export function distribution(summary: Summary) {
  const total = summary.capital.status === 'KNOWN' ? summary.capital.totalShares : null;
  const width = (shares: number) => (total && total > 0 ? (100 * shares) / total : 0);
  const segments = summary.shareholdingDistribution.map((slice) => ({
    id: slice.figureId,
    name: slice.displayName,
    shares: slice.shares,
    percentage: total == null ? null : slice.ownershipPercentage,
    width: width(slice.shares),
    color: slice.figureId % 8
  }));
  const other = summary.otherShareholders;
  if (other && other.count > 0) {
    segments.push({
      id: -1,
      name: '',
      shares: other.shares,
      percentage: total == null ? null : other.ownershipPercentage,
      width: width(other.shares),
      color: 8
    });
  }
  const unassigned = summary.capital.unassignedShares;
  if (total != null && unassigned != null && unassigned > 0) {
    segments.push({
      id: -2,
      name: '',
      shares: unassigned,
      percentage: summary.capital.unassignedPercentage,
      width: width(unassigned),
      color: 9
    });
  }
  return { total, segments };
}

// FE-02 translation extraction
extract('errors.legalFigures.availableLimit');
extract('errors.legalFigures.belowAssigned');
extract('errors.legalFigures.capitalMissing');
extract('errors.legalFigures.criterionRequired');
extract('errors.legalFigures.curp');
extract('errors.legalFigures.duplicateRfc');
extract('errors.legalFigures.economicUnavailable');
extract('errors.legalFigures.expiredId');
extract('errors.legalFigures.futureDate');
extract('errors.legalFigures.geoLookup');
extract('errors.legalFigures.inapplicable');
extract('errors.legalFigures.integer');
extract('errors.legalFigures.invalidFormat');
extract('errors.legalFigures.invalidOption');
extract('errors.legalFigures.invalidatesOwner');
extract('errors.legalFigures.linkCurpConflict');
extract('errors.legalFigures.linkForbidden');
extract('errors.legalFigures.linkInvalid');
extract('errors.legalFigures.linkRfcConflict');
extract('errors.legalFigures.linkRfcMissing');
extract('errors.legalFigures.linkUnavailable');
extract('errors.legalFigures.overAllocation');
extract('errors.legalFigures.presidentExists');
extract('errors.legalFigures.requiredField');
extract('errors.legalFigures.rfc');
extract('errors.legalFigures.staleCapital');
extract('errors.legalFigures.staleFigure');
extract('errors.legalFigures.uncertainWrite');
extract('errors.legalFigures.writeFailed');
extract('errors.legalFigures.writeRefresh');
extract('labels.legalFigures.addFigure');
extract('labels.legalFigures.available');
extract('labels.legalFigures.boardPosition');
extract('labels.legalFigures.capitalCriterion');
extract('labels.legalFigures.capitalSaved');
extract('labels.legalFigures.companyClient');
extract('labels.legalFigures.completion');
extract('labels.legalFigures.configureCapital');
extract('labels.legalFigures.curp');
extract('labels.legalFigures.discardDraft');
extract('labels.legalFigures.editFigure');
extract('labels.legalFigures.editPerson');
extract('labels.legalFigures.executivePosition');
extract('labels.legalFigures.expiryWarning');
extract('labels.legalFigures.exteriorNumber');
extract('labels.legalFigures.firstSurname');
extract('labels.legalFigures.idType');
extract('labels.legalFigures.initialsMismatch');
extract('labels.legalFigures.interiorNumber');
extract('labels.legalFigures.legalName');
extract('labels.legalFigures.naturalOnly');
extract('labels.legalFigures.noClients');
extract('labels.legalFigures.notaryNumber');
extract('labels.legalFigures.openExisting');
extract('labels.legalFigures.ownership');
extract('labels.legalFigures.recommendOwner');
extract('labels.legalFigures.refineSearch');
extract('labels.legalFigures.reloadLatest');
extract('labels.legalFigures.retryWrite');
extract('labels.legalFigures.rfc');
extract('labels.legalFigures.roleHidden');
extract('labels.legalFigures.saveFigure');
extract('labels.legalFigures.saved');
extract('labels.legalFigures.searchClients');
extract('labels.legalFigures.secondSurname');
extract('labels.legalFigures.undo');
extract('labels.legalFigures.unlink');
extract('labels.legalFigures.writePending');
