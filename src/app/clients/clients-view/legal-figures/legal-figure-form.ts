/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AbstractControl, FormBuilder, ValidatorFn, Validators } from '@angular/forms';
import { normalizeMexicanTaxId, validMexicanCurp, validMexicanRfc } from 'app/shared/validators/mx-tax-id.validators';
import { FigureDetail, FigurePersonType, FigureWrite, Template } from './legal-figures.models';

const name = /^[\p{L}\p{M}]+(?:[ .’'\p{Pd}]+[\p{L}\p{M}]+)*\.?$/u;
const folio = /^[\p{L}0-9][\p{L}0-9 ./-]*$/u;

function text(max: number, required = true, pattern?: RegExp): ValidatorFn {
  return (control) => {
    const value: string = control.value.trim().normalize('NFC');
    if (!value) return required ? { required: true } : null;
    if ([...value].length > max) return { maxlength: true };
    return /[\p{Cc}\uFFFD]/u.test(value) || (pattern && !pattern.test(value)) ? { pattern: true } : null;
  };
}

export const positiveInteger: ValidatorFn = ({ value }) =>
  value == null || value === ''
    ? { required: true }
    : Number.isSafeInteger(value) && value > 0
      ? null
      : { integer: true };

const dateNotAfter =
  (latest: () => string): ValidatorFn =>
  ({ value }) =>
    !value ? { required: true } : value > latest() ? { futureDate: true } : null;

export function formVisibility(
  type: FigurePersonType,
  chosenRoles: string[],
  template: Template,
  idType: number | null,
  executivePosition: number | null
) {
  const rule = template.personTypes.find((option) => option.code === type);
  const roles = chosenRoles.filter((role) => rule?.allowedRoles.includes(role));
  const natural = type === 'NATURAL';
  const sections = {
    identity: true,
    roles: true,
    shareholding: roles.includes('SHAREHOLDER'),
    control: roles.includes('BENEFICIAL_OWNER'),
    power: roles.includes('ATTORNEY') || roles.includes('LEGAL_REPRESENTATIVE'),
    position: roles.includes('BOARD_MEMBER') || roles.includes('EXECUTIVE'),
    identification: natural && !!rule?.identificationRequired
  };
  return {
    roles,
    sections,
    natural,
    board: roles.includes('BOARD_MEMBER'),
    executive: roles.includes('EXECUTIVE'),
    other:
      roles.includes('EXECUTIVE') &&
      !!template.executivePositionOptions.find((option) => option.id === executivePosition)?.requiresText,
    expiry:
      sections.identification &&
      !!template.identificationTypeOptions.find((option) => option.id === idType)?.expiryRequired
  };
}

export type FormVisibility = ReturnType<typeof formVisibility>;
export type Section = keyof FormVisibility['sections'];
export const sectionNames = Object.keys({
  identity: true,
  roles: true,
  shareholding: true,
  control: true,
  power: true,
  position: true,
  identification: true
} satisfies Record<Section, true>) as Section[];

export function availableShares(template: Template, detail?: FigureDetail) {
  return template.capital.availableShares === null
    ? null
    : template.capital.availableShares + (detail?.shareholding?.shares ?? 0);
}

export function meetsThreshold(shares: number | null, total: number | null, threshold: number) {
  // The contract expresses the threshold in hundredths of a percent.
  return (
    shares !== null &&
    total !== null &&
    total > 0 &&
    Number.isSafeInteger(shares) &&
    shares > 0 &&
    BigInt(shares) * 10_000n >= BigInt(total) * BigInt(Math.round(threshold * 100))
  );
}

export function daysUntil(date: string, businessDate: string) {
  return (Date.parse(date + 'T00:00:00Z') - Date.parse(businessDate + 'T00:00:00Z')) / 86_400_000;
}

const choice =
  (options: () => { id: number }[], required = true): ValidatorFn =>
  ({ value }) =>
    value == null
      ? required
        ? { required: true }
        : null
      : options().some(({ id }) => id === value)
        ? null
        : { catalog: true };

export function createFigureForm(builder: FormBuilder, template: () => Template) {
  const fb = builder.nonNullable;
  const option = (options: () => { id: number }[], required = true) =>
    builder.control<number | null>(null, choice(options, required));
  const date = dateNotAfter(() => template().businessDate);
  return fb.group({
    identity: fb.group({
      personType: fb.control<FigurePersonType>('NATURAL'),
      linkedClientId: builder.control<number | null>(null),
      firstName: [
        '',
        text(60, true, name)
      ],
      lastName: [
        '',
        text(60, true, name)
      ],
      secondLastName: [
        '',
        text(60, false, name)
      ],
      legalName: [
        '',
        text(150)
      ],
      rfc: [
        '',
        text(13)
      ],
      curp: [
        '',
        text(18, false)
      ],
      nationalityId: option(() => template().nationalityOptions),
      genderId: option(() => template().genderOptions, false),
      constitutionDate: [
        '',
        date
      ],
      email: [
        '',
        [
          text(254),
          Validators.email
        ]
      ],
      phone: [
        '',
        text(20, true, /^(?: *[0-9]){10}$/)
      ],
      address: fb.group({
        street: [
          '',
          text(100)
        ],
        exteriorNumber: [
          '',
          text(30)
        ],
        interiorNumber: [
          '',
          text(30, false)
        ],
        settlementId: [
          '',
          text(12, true, /^[0-9]{12}$/)
        ]
      })
    }),
    roles: fb.control<string[]>([], Validators.required),
    shareholding: fb.group({
      shares: builder.control<number | null>(null, positiveInteger),
      industryClassId: builder.control<number | null>(null, positiveInteger),
      occupationId: builder.control<number | null>(null, positiveInteger)
    }),
    control: fb.control<string[]>([]),
    power: fb.group({
      deedNumber: [
        '',
        text(10, true, /^[0-9]{1,10}$/)
      ],
      volume: [
        '',
        text(10, true, /^[A-Za-z0-9]{1,10}$/)
      ],
      registrationDate: [
        '',
        date
      ],
      mercantileFolio: [
        '',
        text(30, false)
      ],
      notaryName: [
        '',
        text(120)
      ],
      notaryNumber: builder.control<number | null>(null, [
        positiveInteger,
        Validators.max(2147483647)
      ]),
      cityId: [
        '',
        text(8, true, /^[0-9]{8}$/)
      ]
    }),
    position: fb.group({
      boardPositionId: option(() => template().boardPositionOptions),
      executivePositionId: option(() => template().executivePositionOptions),
      executivePositionOther: [
        '',
        text(120)
      ]
    }),
    identification: fb.group({
      idTypeId: option(() => template().identificationTypeOptions),
      folio: [
        '',
        text(30, true, folio)
      ],
      expiryDate: [
        '',
        Validators.required
      ]
    })
  });
}

export type FigureForm = ReturnType<typeof createFigureForm>;

export function applyFigureRules(form: FigureForm, state: FormVisibility, template: Template, detail?: FigureDetail) {
  const { identity, shareholding, control, position, identification } = form.controls;
  const enable = (field: AbstractControl, enabled: boolean) => {
    if (enabled && field.disabled) field.enable({ emitEvent: false });
    if (!enabled && field.enabled) field.disable({ emitEvent: false });
  };
  for (const key of sectionNames) enable(form.controls[key], state.sections[key]);
  const id = identity.controls;
  for (const field of [
    id.firstName,
    id.lastName,
    id.secondLastName,
    id.curp,
    id.genderId
  ]) enable(field, state.natural);
  for (const field of [
    id.legalName,
    id.constitutionDate,
    id.email,
    id.phone,
    id.address
  ]) enable(field, !state.natural);
  if (state.sections.shareholding) enable(shareholding.controls.occupationId, state.natural);
  if (state.sections.position) {
    enable(position.controls.boardPositionId, state.board);
    enable(position.controls.executivePositionId, state.executive);
    enable(position.controls.executivePositionOther, state.other);
  }
  if (state.sections.identification) enable(identification.controls.expiryDate, state.expiry);

  const rfc = normalizeMexicanTaxId(id.rfc.value);
  const nationality = template.nationalityOptions.find(({ id: key }) => key === id.nationalityId.value);
  id.rfc.setValidators([
    text(13),
    () => (validMexicanRfc(rfc, state.natural, template.businessDate) ? null : { rfc: true })
  ]);
  id.curp.setValidators([
    text(18, nationality?.code === 'MEXICANA'),
    ({ value }) =>
      !value.trim() || validMexicanCurp(normalizeMexicanTaxId(value), rfc, template.businessDate)
        ? null
        : { curp: true }
  ]);

  const max = availableShares(template, detail);
  const shares = shareholding.controls.shares;
  shares.setValidators(
    max === null ? positiveInteger : [
          positiveInteger,
          Validators.max(max)
        ]
  );
  shares.updateValueAndValidity({ emitEvent: false });
  // Same predicate as the drawer's qualifies(): only a valid allocation can stand in for a criterion.
  control.setValidators(
    state.sections.shareholding &&
      shares.valid &&
      meetsThreshold(shares.value, template.capital.totalShares, template.beneficialOwnerCapitalThresholdPercentage)
      ? null
      : Validators.required
  );
  const doc = template.identificationTypeOptions.find(({ id: key }) => key === identification.controls.idTypeId.value);
  identification.controls.folio.setValidators(
    text(30, true, doc?.typeCode === 'INE' ? /^(?:[0-9]{9}|[0-9]{13})$/ : folio)
  );
  identification.controls.expiryDate.setValidators([
    Validators.required,
    ({ value }) => (value && value < template.businessDate ? { expired: true } : null)
  ]);
  for (const field of [
    id.rfc,
    id.curp,
    shares,
    control,
    identification.controls.folio,
    identification.controls.expiryDate
  ]) {
    field.updateValueAndValidity({ emitEvent: false });
  }
}

export function hydrateFigure(form: FigureForm, detail: FigureDetail) {
  const { identity, linkedClient, address, shareholding, powerOfAttorney, position, identification } = detail;
  form.patchValue(
    {
      identity: {
        personType: detail.personType === 'LEGAL' ? 'LEGAL' : 'NATURAL',
        linkedClientId: linkedClient?.id ?? null,
        firstName: identity.firstName ?? '',
        lastName: identity.lastName ?? '',
        secondLastName: identity.secondLastName ?? '',
        legalName: identity.legalName ?? '',
        rfc: identity.rfc ?? '',
        curp: identity.curp ?? '',
        nationalityId: identity.nationality?.id ?? null,
        genderId: identity.gender?.id ?? null,
        constitutionDate: identity.constitutionDate ?? '',
        email: identity.email ?? '',
        phone: identity.phone ?? '',
        address: {
          street: address?.street ?? '',
          exteriorNumber: address?.exteriorNumber ?? '',
          interiorNumber: address?.interiorNumber ?? '',
          settlementId: address?.settlementId ?? ''
        }
      },
      roles: detail.roles,
      shareholding: {
        shares: shareholding?.shares ?? null,
        industryClassId: shareholding?.industryClassId ?? null,
        occupationId: shareholding?.occupationId ?? null
      },
      control: (detail.controlCriteria ?? []).filter(({ derived }) => !derived).map(({ code }) => code),
      power: {
        deedNumber: powerOfAttorney?.deedNumber ?? '',
        volume: powerOfAttorney?.volume ?? '',
        registrationDate: powerOfAttorney?.registrationDate ?? '',
        mercantileFolio: powerOfAttorney?.mercantileFolio ?? '',
        notaryName: powerOfAttorney?.notaryName ?? '',
        notaryNumber: powerOfAttorney?.notaryNumber ?? null,
        cityId: powerOfAttorney?.city?.id ?? ''
      },
      position: {
        boardPositionId: position?.boardPosition?.id ?? null,
        executivePositionId: position?.executivePosition?.id ?? null,
        executivePositionOther: position?.executivePositionOther ?? ''
      },
      identification: {
        idTypeId: identification?.type?.id ?? null,
        folio: identification?.folio ?? '',
        expiryDate: identification?.expiryDate ?? ''
      }
    },
    { emitEvent: false }
  );
}

const clean = (value: string) => value.trim().normalize('NFC');

// Call only after validating the current visibility and form state.
export function figurePayload(form: FigureForm, state: FormVisibility, version?: number): FigureWrite {
  const { identity, shareholding, control, power, position, identification } = form.getRawValue();
  const blocks = {
    ...(version !== undefined && { version }),
    ...(identity.linkedClientId && { linkedClientId: identity.linkedClientId }),
    rfc: normalizeMexicanTaxId(identity.rfc),
    nationalityId: identity.nationalityId!,
    roles: state.roles,
    ...(state.sections.shareholding && {
      shareholding: {
        shares: shareholding.shares!,
        industryClassId: shareholding.industryClassId!,
        ...(state.natural && { occupationId: shareholding.occupationId! })
      }
    }),
    ...(state.sections.control && { controlCriteria: control.filter((code) => code !== 'CAPITAL_25') }),
    ...(state.sections.power && {
      powerOfAttorney: {
        deedNumber: clean(power.deedNumber),
        volume: clean(power.volume),
        registrationDate: power.registrationDate,
        mercantileFolio: clean(power.mercantileFolio) || undefined,
        notaryName: clean(power.notaryName),
        notaryNumber: power.notaryNumber!,
        cityId: clean(power.cityId)
      }
    }),
    ...(state.sections.position && {
      position: {
        ...(state.board && { boardPositionId: position.boardPositionId! }),
        ...(state.executive && { executivePositionId: position.executivePositionId! }),
        ...(state.other && { executivePositionOther: clean(position.executivePositionOther) })
      }
    })
  };
  if (state.natural) {
    return {
      ...blocks,
      personType: 'NATURAL',
      firstName: clean(identity.firstName),
      lastName: clean(identity.lastName),
      secondLastName: clean(identity.secondLastName) || undefined,
      curp: normalizeMexicanTaxId(identity.curp) || undefined,
      genderId: identity.genderId ?? undefined,
      identification: {
        idTypeId: identification.idTypeId!,
        folio: clean(identification.folio),
        ...(state.expiry && { expiryDate: identification.expiryDate })
      }
    };
  }
  return {
    ...blocks,
    personType: 'LEGAL',
    legalName: clean(identity.legalName),
    constitutionDate: identity.constitutionDate,
    email: clean(identity.email),
    phone: clean(identity.phone).replace(/ /g, ''),
    address: {
      street: clean(identity.address.street),
      exteriorNumber: clean(identity.address.exteriorNumber),
      interiorNumber: clean(identity.address.interiorNumber) || undefined,
      settlementId: identity.address.settlementId
    }
  };
}
