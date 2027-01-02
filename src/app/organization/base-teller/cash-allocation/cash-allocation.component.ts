/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  viewChild
} from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectTrigger } from '@angular/material/select';
import {
  EMPTY,
  Subject,
  Subscription,
  catchError,
  exhaustMap,
  finalize,
  interval,
  map,
  of,
  startWith,
  switchMap,
  takeWhile,
  tap
} from 'rxjs';

import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import {
  BaseTellerService,
  CashAllocationAmount,
  CashAllocationCashier,
  CashAllocationContext,
  CashAllocationCurrency,
  CashAllocationCustodian,
  CashAllocationDenomination,
  CashAllocationFundingSource,
  CashAllocationPreview,
  CashAllocationReceipt,
  CashAllocationRequest,
  CashAllocationSignatureRequest,
  CashAllocationStandardFund,
  CashAllocationTeller,
  CashAllocationType,
  FineractId
} from '../base-teller.service';
import { CashAllocationConfirmDialogComponent } from './cash-allocation-confirm-dialog.component';
import { canConfigureDenominationCatalog } from '../denomination-catalog/denomination-catalog.guard';
import { canReadVault } from '../vault-cash-deposit/vault-cash-deposit.guard';

/** One of the operation cards at the top of the page (WEB-1739). */
export interface CashAllocationOperationCard {
  id: CashAllocationType | 'VAULT_RESTOCK';
  icon: string;
  titleKey: string;
  descriptionKey: string;
}

/** Whether a card can be picked, and the short reason or status shown under it. */
export interface CashAllocationCardState {
  disabled: boolean;
  /** Why the card cannot be picked, e.g. the vault is still closed. */
  reasonKey?: string;
  /** What already happened today, e.g. the vault was opened. */
  doneKey?: string;
  params?: Record<string, string>;
}

/** Cards in page order: the three allocations, then the link to the vault cash deposit page. */
const OPERATION_CARDS: readonly CashAllocationOperationCard[] = [
  {
    id: 'SAFE_VAULT_OPENING',
    icon: 'savings',
    titleKey: extract('cashAllocation.cards.SAFE_VAULT_OPENING.title'),
    descriptionKey: extract('cashAllocation.cards.SAFE_VAULT_OPENING.description')
  },
  {
    id: 'HEAD_CASHIER_ALLOCATION',
    icon: 'point_of_sale',
    titleKey: extract('cashAllocation.cards.HEAD_CASHIER_ALLOCATION.title'),
    descriptionKey: extract('cashAllocation.cards.HEAD_CASHIER_ALLOCATION.description')
  },
  {
    id: 'OPERATIONAL_TELLER_ALLOCATION',
    icon: 'move_down',
    titleKey: extract('cashAllocation.cards.OPERATIONAL_TELLER_ALLOCATION.title'),
    descriptionKey: extract('cashAllocation.cards.OPERATIONAL_TELLER_ALLOCATION.description')
  },
  {
    id: 'VAULT_RESTOCK',
    icon: 'swap_horiz',
    titleKey: extract('cashAllocation.cards.VAULT_RESTOCK.title'),
    descriptionKey: extract('cashAllocation.cards.VAULT_RESTOCK.description')
  }
];

/** One line of the summary checklist: a rule the allocation meets, may still miss, or breaks. */
export interface CashAllocationCheck {
  state: 'ok' | 'pending' | 'error';
  key: string;
  params?: Record<string, string>;
}

/** Bills first, then coins, each under its own heading (WEB-1739). */
const DENOMINATION_GROUPS: ReadonlyArray<{ type: string; labelKey: string }> = [
  { type: 'BANKNOTE', labelKey: extract('cashAllocation.count.billsHeading') },
  { type: 'COIN', labelKey: extract('cashAllocation.count.coinsHeading') }
];

/** Above this many currencies the switch becomes a dropdown so the context row keeps its width. */
const CURRENCY_TOGGLE_LIMIT = 4;

/** How often the initiator's screen asks whether the second person has signed. */
export const SIGNATURE_POLL_MS = 4000;
/** How often a signer's screen looks for new requests to sign. */
export const SIGNATURE_INBOX_POLL_MS = 10000;

type DenominationGroup = FormGroup<{
  denominationId: FormControl<string>;
  type: FormControl<string>;
  value: FormControl<string>;
  quantity: FormControl<number | null>;
}>;

const integerValidator = (control: AbstractControl): ValidationErrors | null =>
  control.value === null || (Number.isSafeInteger(control.value) && control.value >= 0) ? null : { integer: true };

/** Fineract financial activities a cash allocation posts to, by the ID a missing-mapping rejection reports. */
const ACCOUNTING_MAPPINGS: ReadonlyMap<string, string> = new Map([
  [
    '101',
    extract('labels.accounting.financialActivity.cashAtMainVault')
  ],
  [
    '102',
    extract('labels.accounting.financialActivity.cashAtTeller')
  ],
  [
    '300',
    extract('labels.accounting.financialActivity.openingBalancesTransferContra')
  ]
]);

/** Mirrors Fineract's checks for the Financial Activity Mappings page and for creating a mapping. */
function canConfigureAccountingMappings(permissions: readonly string[]): boolean {
  return (
    permissions.includes('ALL_FUNCTIONS') ||
    (permissions.includes('CREATE_FINANCIALACTIVITYACCOUNT') &&
      (permissions.includes('READ_FINANCIALACTIVITYACCOUNT') || permissions.includes('ALL_FUNCTIONS_READ')))
  );
}

@Component({
  selector: 'mifosx-cash-allocation',
  templateUrl: './cash-allocation.component.html',
  styleUrls: ['./cash-allocation.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressSpinnerModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSelectTrigger
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CashAllocationComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private baseTellerService = inject(BaseTellerService);
  private authenticationService = inject(AuthenticationService);
  private dialog = inject(MatDialog);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private settingsService = inject(SettingsService);
  private translate = inject(TranslateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private injector = inject(Injector);
  private readonly formActions = viewChild<ElementRef<HTMLElement>>('formActions');
  private contextRequests = new Subject<string | undefined>();
  /** Currency named by the denomination catalog's return link; honoured once, and only when it is offered. */
  private preferredCurrencyCode?: string;
  private returningDrawer?: {
    officeId: string;
    tellerId: string;
    cashierId: string;
    currencyCode: string;
    operation?: CashAllocationType;
  };

  readonly operationTypes: CashAllocationType[] = [
    'SAFE_VAULT_OPENING',
    'HEAD_CASHIER_ALLOCATION',
    'OPERATIONAL_TELLER_ALLOCATION'
  ];

  readonly operationCards = OPERATION_CARDS;
  readonly currencyToggleLimit = CURRENCY_TOGGLE_LIMIT;

  readonly allocationForm = this.formBuilder.group({
    operationType: new FormControl<CashAllocationType>('SAFE_VAULT_OPENING', { nonNullable: true }),
    currencyCode: new FormControl<string>('', { nonNullable: true, validators: Validators.required }),
    sourceCashierId: new FormControl<FineractId | null>(null),
    destinationCashierId: new FormControl<FineractId | null>(null),
    fundingSourceId: new FormControl<FineractId | null>(null),
    note: new FormControl<string>('', { nonNullable: true, validators: Validators.maxLength(500) }),
    denominations: new FormArray<DenominationGroup>([])
  });

  currencyOptions: CashAllocationCurrency[] = [];
  private currencyOptionsScope?: string;
  context?: CashAllocationContext;
  private contextScope?: string;
  receipt?: CashAllocationReceipt;
  isLoading = false;
  isPreviewing = false;
  isConfirming = false;
  isPosting = false;
  isReprinting = false;
  errorMessage = '';
  recoveryWarning = '';
  private unreadableRecoveryRecord?: { key: string; value: string };
  canRead = false;
  canCreate = false;
  canReprint = false;
  /** Catalog administrators get a link to configure missing denominations; tellers only see the guidance. */
  canConfigureDenominations = false;
  /** Financial activity named by a missing-mapping rejection, as a translation key. */
  accountingMapping = '';
  /** Accounting administrators get a link to Financial Activity Mappings; others are told whom to ask. */
  canConfigureAccounting = false;
  /** The vault restock card links to the vault cash deposit page, which needs its own read permission. */
  canRestockVault = false;
  /** The user may sign allocations others prepared, and sees the requests waiting for them. */
  canSign = false;
  /** WEB-1747: the second signature this user asked for, and the allocation it was asked for. */
  signatureRequest?: CashAllocationSignatureRequest;
  private signatureRequestFor = '';
  /** The idempotency key the signature was asked with: the server binds the signature to it. */
  private signatureKey = '';
  /** The allocation an ask still in flight was sent for. */
  private signatureAskFor = '';
  private signaturePolling?: Subscription;
  /** Requests whose withdrawal is in flight. */
  private readonly withdrawing = new Set<string>();
  /** The second custodian chosen for a vault opening. A supply is signed by its receiving cashier. */
  readonly custodianControl = new FormControl<FineractId | null>(null);
  isRequestingSignature = false;
  /** Requests withdrawn here that the server has not confirmed withdrawn yet: the second person could still sign. */
  unwithdrawnRequestIds: FineractId[] = [];
  /** Requests this user signed or declined here: a list read before the decision must not bring them back. */
  private readonly decidedRequestIds = new Set<string>();
  /** Bumped whenever the request asked for is dropped, so an ask still on its way cannot come back as current. */
  private signatureAsk = 0;
  signatureError = '';
  /** Allocations other users asked this user to sign. */
  signatureInbox: CashAllocationSignatureRequest[] = [];
  /** The inbox request being approved or rejected. */
  decidingRequestId?: FineractId;
  inboxError = '';
  /** The request whose decision failed: its error stays only while that request is listed. */
  private inboxErrorRequestId?: FineractId;
  /**
   * The backend rejected the preview or the post and nothing was posted. The error is then shown beside the Preview
   * button, where the user is, not above a long breakdown.
   */
  private rejectedBeforePosting = false;
  private pendingRequest?: CashAllocationRequest;
  private pendingRecoveryStorageKey?: string;
  private pendingSignature = '';
  private pendingAllocationId?: FineractId;
  private postAttempted = false;
  private createOutcomeUncertain = false;

  get denominations(): FormArray<DenominationGroup> {
    return this.allocationForm.controls.denominations;
  }

  get operationType(): CashAllocationType {
    return this.allocationForm.controls.operationType.value;
  }

  /** The vault's state today, or undefined when the deployment does not report it. */
  get vaultOpened(): boolean | undefined {
    const opened = this.context?.vaultOpenedToday;
    return typeof opened === 'boolean' ? opened : undefined;
  }

  get fundingSources(): CashAllocationFundingSource[] {
    return Array.isArray(this.context?.fundingSources) ? this.context!.fundingSources : [];
  }

  /** Cash the source of the selected operation can give: the vault, or the selected head cashier. */
  get availableToTransfer(): CashAllocationAmount | undefined {
    if (this.operationType === 'HEAD_CASHIER_ALLOCATION') return this.context?.vaultBalance;
    if (this.operationType !== 'OPERATIONAL_TELLER_ALLOCATION') return undefined;
    const sourceId = this.allocationForm.controls.sourceCashierId.value;
    return this.sourceCashiers.find((cashier) => String(cashier.cashierId) === String(sourceId))?.currentBalance;
  }

  /** The page's three steps: 1 operation, 2 count, 3 confirmation. Returns the current one. */
  get progressStep(): 1 | 2 | 3 {
    if (this.receipt || this.isConfirming || this.isPosting || this.postAttempted) return 3;
    return this.context ? 2 : 1;
  }

  cardState(card: CashAllocationOperationCard): CashAllocationCardState {
    const currency = this.allocationForm.controls.currencyCode.value;
    const opened = this.vaultOpened;
    switch (card.id) {
      case 'SAFE_VAULT_OPENING':
        return opened
          ? { disabled: true, doneKey: extract('cashAllocation.cards.doneToday'), params: { currency } }
          : { disabled: false };
      case 'HEAD_CASHIER_ALLOCATION': {
        if (opened === false) return { disabled: true, reasonKey: extract('cashAllocation.cards.requiresOpenVault') };
        const supplied = (this.context?.cashiers ?? []).find(
          (cashier) => cashier.headCashierSource && cashier.dayStatus === 'SUPPLIED'
        )?.suppliedAmount;
        return supplied !== undefined && supplied !== null
          ? {
              disabled: false,
              doneKey: extract('cashAllocation.cards.suppliedToday'),
              params: { amount: String(supplied), currency }
            }
          : { disabled: false };
      }
      case 'OPERATIONAL_TELLER_ALLOCATION':
        if (opened === false) return { disabled: true, reasonKey: extract('cashAllocation.cards.requiresOpenVault') };
        return this.context && !this.suppliedSources
          ? { disabled: true, reasonKey: extract('cashAllocation.cards.requiresHeadCashier') }
          : { disabled: false };
      case 'VAULT_RESTOCK':
        if (!this.canRestockVault)
          return { disabled: true, reasonKey: extract('cashAllocation.cards.noVaultPermission') };
        // Without a loaded context (still loading, or the last load failed) the vault's state is unknown.
        if (!this.context) return { disabled: true };
        return opened === false
          ? { disabled: true, reasonKey: extract('cashAllocation.cards.requiresOpenVault') }
          : { disabled: false };
    }
  }

  /** Whether the form can switch operation now: not while a request is being reviewed or recovered. */
  get canSwitchOperation(): boolean {
    return !this.allocationForm.disabled && !this.receipt && !this.isLoading;
  }

  /**
   * Arrow keys move the selection between the allocation operations, as in a radio group. Restock is a link: keys
   * pressed on it leave the selection alone.
   */
  moveOperation(event: KeyboardEvent): void {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[event.key];
    if (!step || !this.canSwitchOperation) return;
    if (!(event.target instanceof HTMLElement) || event.target.getAttribute('role') !== 'radio') return;
    const choices = this.operationCards.filter((card) => card.id !== 'VAULT_RESTOCK' && !this.cardState(card).disabled);
    if (choices.length === 0) return;
    event.preventDefault();
    const index = choices.findIndex((card) => card.id === this.operationType);
    const next = choices[(index + step + choices.length) % choices.length];
    this.selectOperation(next);
    (event.currentTarget as HTMLElement | null)
      ?.querySelector<HTMLElement>(`[data-testid="cash-allocation-card-${next.id}"]`)
      ?.focus();
  }

  selectOperation(card: CashAllocationOperationCard): void {
    if (!this.canSwitchOperation || this.cardState(card).disabled) return;
    if (card.id === 'VAULT_RESTOCK') {
      this.router.navigate(['/organization/base-teller/vault-cash-deposit']);
      return;
    }
    if (card.id === this.operationType) return;
    this.allocationForm.controls.operationType.setValue(card.id);
    this.operationChanged();
  }

  get selectedCurrency(): CashAllocationCurrency | undefined {
    const code = this.allocationForm.controls.currencyCode.value;
    return this.context?.currencies.find((currency) => currency.code === code);
  }

  /** Whether a head cashier has been supplied today; a response without the day status counts as supplied. */
  private get suppliedSources(): boolean {
    return this.sourceCashiers.some((cashier) => !cashier.dayStatus || cashier.dayStatus === 'SUPPLIED');
  }

  get sourceCashiers(): CashAllocationCashier[] {
    return (this.context?.cashiers ?? []).filter((cashier) => cashier.headCashierSource);
  }

  get destinationCashiers(): CashAllocationCashier[] {
    const sourceId = this.allocationForm.controls.sourceCashierId.value;
    return (this.context?.cashiers ?? []).filter((cashier) => String(cashier.cashierId) !== String(sourceId));
  }

  /** Registers nobody runs today: listed under "Transfer to" so their absence is explained, but never selectable. */
  get unassignedTellers(): CashAllocationTeller[] {
    return Array.isArray(this.context?.unassignedTellers) ? this.context!.unassignedTellers : [];
  }

  /**
   * What "Transfer to" says about a register's day, or undefined when the deployment does not report it. A register
   * without cash today is not closed: its first supply opens it, unless an earlier day still has to be closed.
   */
  registerStatus(cashier: CashAllocationCashier): string | undefined {
    if (this.registerClosed(cashier)) return extract('cashAllocation.registers.closed');
    if (cashier.previousUnclosedBusinessDate) return extract('cashAllocation.registers.previousDayOpen');
    switch (cashier.dayStatus) {
      case 'SUPPLIED':
        return extract('cashAllocation.registers.open');
      case 'NOT_SUPPLIED':
        return extract('cashAllocation.registers.opensWithSupply');
      default:
        return undefined;
    }
  }

  /** A register closed for the day receives nothing: the backend refuses it with `drawer.closed`. */
  registerClosed(cashier: CashAllocationCashier): boolean {
    return cashier.dayStatus === 'CLOSED';
  }

  get previousUnclosedDrawer(): CashAllocationCashier | undefined {
    if (this.operationType === 'SAFE_VAULT_OPENING') return undefined;
    const destinationId = this.allocationForm.controls.destinationCashierId.value;
    return this.destinationCashiers.find(
      ({ cashierId, previousUnclosedBusinessDate }) =>
        String(cashierId) === String(destinationId) && !!previousUnclosedBusinessDate
    );
  }

  get canViewRegisterClosing(): boolean {
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes('READ_CASHIER_CLOSING');
  }

  registerClosingQuery(previous: CashAllocationCashier) {
    return {
      officeId: this.context?.officeId,
      tellerId: previous.tellerId,
      cashierId: previous.cashierId,
      currencyCode: this.allocationForm.controls.currencyCode.value,
      businessDate: previous.previousUnclosedBusinessDate,
      tenant: this.settingsService.tenantIdentifier,
      operationType: this.operationType
    };
  }

  private get precision(): number {
    const value = this.selectedCurrency?.decimalPlaces;
    return Number.isInteger(value) && value! >= 0 && value! <= 12 ? value! : 0;
  }

  /** The count's tiles, bills then coins; empty groups are left out, and so are coins the vault does not hold. */
  get denominationGroups(): Array<{ type: string; labelKey: string; controls: DenominationGroup[] }> {
    return DENOMINATION_GROUPS.map((group) => ({
      ...group,
      controls: this.denominations.controls.filter((control) => control.controls.type.value === group.type)
    })).filter((group) => group.controls.length > 0 && !(group.type === 'COIN' && this.noCoinsHeld));
  }

  /** The operation counts pieces out of the vault, so the tiles are measured against what the vault holds. */
  get suppliesFromVault(): boolean {
    return this.operationType === 'HEAD_CASHIER_ALLOCATION';
  }

  /**
   * Pieces the vault holds by lowercase denomination ID, for a supply from the vault. Undefined for the other
   * operations and when the composition is unknown, which never means that the vault is empty.
   */
  private get vaultPieces(): Map<string, number> | undefined {
    const holdings = this.context?.vaultHoldings;
    if (!this.suppliesFromVault || !Array.isArray(holdings)) return undefined;
    const known = holdings.every(
      (line) => typeof line?.denominationId === 'string' && Number.isSafeInteger(line.quantity) && line.quantity >= 0
    );
    if (!known) return undefined;
    return new Map(
      holdings.map((line) => [
        line.denominationId.toLowerCase(),
        line.quantity
      ])
    );
  }

  /** A supply from a vault whose bills and coins are unknown: only the total can be checked. */
  get vaultPiecesUnknown(): boolean {
    return this.suppliesFromVault && this.vaultPieces === undefined;
  }

  /** How many pieces of a denomination the vault can give, or undefined when there is nothing to measure against. */
  heldPieces(control: DenominationGroup): number | undefined {
    const pieces = this.vaultPieces;
    return pieces && (pieces.get(control.controls.denominationId.value.toLowerCase()) ?? 0);
  }

  /** More pieces are counted than the vault holds. */
  exceedsHeld(control: DenominationGroup): boolean {
    const held = this.heldPieces(control);
    return held !== undefined && (control.controls.quantity.value ?? 0) > held;
  }

  /** Every piece the vault holds of this denomination is in the count. */
  usesAllHeld(control: DenominationGroup): boolean {
    const held = this.heldPieces(control);
    return held !== undefined && held > 0 && control.controls.quantity.value === held;
  }

  /**
   * The vault has none of this denomination, so there is nothing to count. A quantity left from another operation, or
   * a field being edited, keeps the tile usable so it can be brought back to zero.
   */
  noneHeld(control: DenominationGroup): boolean {
    return this.heldPieces(control) === 0 && control.controls.quantity.value === 0;
  }

  /** The + button stops at the pieces the vault holds. */
  canIncrease(control: DenominationGroup): boolean {
    const held = this.heldPieces(control);
    return !this.allocationForm.disabled && (held === undefined || (control.controls.quantity.value ?? 0) < held);
  }

  /** The catalog has coins but the vault has none: one line replaces their tiles. */
  get noCoinsHeld(): boolean {
    const coins = this.denominations.controls.filter((control) => control.controls.type.value === 'COIN');
    return coins.length > 0 && coins.every((control) => this.noneHeld(control));
  }

  get exceedsHeldPieces(): boolean {
    return this.denominations.controls.some((control) => this.exceedsHeld(control));
  }

  get billsTotal(): string {
    return this.typeTotal('BANKNOTE');
  }

  get coinsTotal(): string {
    return this.typeTotal('COIN');
  }

  /** Number of pieces counted, exact for any quantity. */
  get pieces(): string {
    return this.denominations.controls
      .reduce((sum, control) => sum + this.quantityUnits(control.controls.quantity.value), 0n)
      .toString();
  }

  get hasCount(): boolean {
    return this.denominations.controls.some((control) => (control.controls.quantity.value ?? 0) !== 0);
  }

  /**
   * The office's standard fund for a vault opening, when every denomination in it is still in this currency's catalog.
   * The backend already leaves out a fund with a deactivated denomination; this also covers a stale catalog here.
   */
  get standardFund(): CashAllocationStandardFund | undefined {
    const fund = this.context?.standardFund;
    if (this.operationType !== 'SAFE_VAULT_OPENING' || !fund || !Array.isArray(fund.denominations)) return undefined;
    if (fund.denominations.length === 0) return undefined;
    const offered = new Set(
      this.denominations.controls.map((control) => control.controls.denominationId.value.toLowerCase())
    );
    const usable = fund.denominations.every(
      (line) =>
        typeof line?.denominationId === 'string' &&
        offered.has(line.denominationId.toLowerCase()) &&
        Number.isSafeInteger(line.quantity) &&
        line.quantity > 0
    );
    return usable ? fund : undefined;
  }

  /** Adds or removes one piece; a blank or invalid quantity counts as zero. */
  step(control: DenominationGroup, delta: 1 | -1): void {
    if (this.allocationForm.disabled || (delta === 1 && !this.canIncrease(control))) return;
    const current = control.controls.quantity.value;
    const quantity = Number.isSafeInteger(current) && current! >= 0 ? current! : 0;
    const next = Math.max(0, quantity + delta);
    if (!Number.isSafeInteger(next)) return;
    control.controls.quantity.setValue(next);
    control.controls.quantity.markAsDirty();
  }

  /** Fills the count with the standard fund; denominations outside the fund are set to zero. */
  applyStandardFund(): void {
    const fund = this.standardFund;
    if (!fund || this.allocationForm.disabled) return;
    const quantities = new Map(
      fund.denominations.map((line) => [
        line.denominationId.toLowerCase(),
        line.quantity
      ])
    );
    this.denominations.controls.forEach((control) => {
      control.controls.quantity.setValue(quantities.get(control.controls.denominationId.value.toLowerCase()) ?? 0);
      control.controls.quantity.markAsDirty();
    });
  }

  clearCount(): void {
    if (this.allocationForm.disabled) return;
    this.denominations.controls.forEach((control) => control.controls.quantity.setValue(0));
  }

  /**
   * An amount in the selected currency with its symbol and the language's digit grouping, computed from the exact
   * decimal so no digit is lost to floating point. `compact` drops a zero fraction, for face values such as $1,000.
   */
  formatAmount(value: CashAllocationAmount | null | undefined, compact = false): string {
    if (value === null || value === undefined || value === '') return '';
    const precision = this.precision;
    const units = this.toUnits(value, precision);
    const negative = units < 0n;
    const absolute = negative ? -units : units;
    const scale = 10n ** BigInt(precision);
    const locale = this.numberLocale;
    const integer = new Intl.NumberFormat(locale).format(absolute / scale);
    const fractionUnits = absolute % scale;
    const decimal =
      new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
    const fraction =
      precision > 0 && !(compact && fractionUnits === 0n)
        ? decimal +
          new Intl.NumberFormat(locale, { minimumIntegerDigits: precision, useGrouping: false }).format(fractionUnits)
        : '';
    const currency = this.selectedCurrency;
    const symbol = currency?.displaySymbol?.trim();
    const amount = `${integer}${fraction}`;
    const signed = symbol ? `${symbol}${amount}` : `${amount} ${currency?.code ?? ''}`.trim();
    return negative ? `-${signed}` : signed;
  }

  private get numberLocale(): string {
    const code = this.settingsService.language?.code;
    try {
      return code ? (Intl.NumberFormat.supportedLocalesOf(code)[0] ?? 'en-US') : 'en-US';
    } catch {
      return 'en-US';
    }
  }

  private typeTotal(type: string): string {
    const precision = this.precision;
    return this.fromUnits(
      this.denominations.controls
        .filter((control) => control.controls.type.value === type)
        .reduce(
          (sum, control) =>
            sum +
            this.toUnits(control.controls.value.value, precision) * this.quantityUnits(control.controls.quantity.value),
          0n
        ),
      precision
    );
  }

  /** Who is preparing the allocation, as the custodian list names them. */
  get currentUserName(): string {
    const credentials = this.authenticationService.getCredentials();
    return credentials?.staffDisplayName?.trim() || credentials?.username || '';
  }

  /** Dual control is enabled: a second person must sign every allocation. */
  get signatureRequired(): boolean {
    return this.context?.signatureRequired === true;
  }

  /** Who may be asked to be the second custodian of a vault opening: other signers of this office. */
  get custodians(): CashAllocationCustodian[] {
    return Array.isArray(this.context?.custodians) ? this.context!.custodians : [];
  }

  /** The drawer that receives the supply; its cashier is the second signer. */
  get receivingCashier(): CashAllocationCashier | undefined {
    if (this.operationType === 'SAFE_VAULT_OPENING') return undefined;
    const id = this.allocationForm.controls.destinationCashierId.value;
    return id === null
      ? undefined
      : this.destinationCashiers.find((cashier) => String(cashier.cashierId) === String(id));
  }

  /**
   * The signature asked for still covers the allocation on screen, under the same idempotency key: the server
   * refuses it with any other key, so a key dropped after a rejected post drops the signature too.
   */
  get signatureCurrent(): boolean {
    return (
      !!this.signatureRequest &&
      this.signatureRequestFor === JSON.stringify(this.unsignedRequest()) &&
      this.pendingRequest?.idempotencyKey === this.signatureKey
    );
  }

  get signatureApproved(): boolean {
    return this.signatureCurrent && this.signatureRequest!.status === 'APPROVED';
  }

  get signaturePending(): boolean {
    return this.signatureCurrent && this.signatureRequest!.status === 'PENDING';
  }

  /** The second signer's name: who was asked, else the custodian chosen or the receiving cashier. */
  get secondSignerName(): string {
    if (this.signatureCurrent) return this.signatureRequest!.signerName;
    if (this.operationType !== 'SAFE_VAULT_OPENING') return this.receivingCashier?.cashierName ?? '';
    const chosen = this.custodianControl.value;
    return this.custodians.find((custodian) => String(custodian.userId) === String(chosen))?.displayName ?? '';
  }

  /** What the second signer's card says about the signature. */
  get secondSignerStatus(): string {
    if (this.signatureRequest && !this.signatureCurrent) return extract('cashAllocation.signature.changed');
    switch (this.signatureCurrent ? this.signatureRequest!.status : undefined) {
      case 'APPROVED':
        return extract('cashAllocation.signature.approved');
      case 'PENDING':
        return extract('cashAllocation.signature.waiting');
      case 'REJECTED':
        return extract('cashAllocation.signature.rejected');
      case 'EXPIRED':
        return extract('cashAllocation.signature.expired');
      case 'CANCELLED':
        return extract('cashAllocation.signature.cancelled');
    }
    if (!this.signatureRequired) return extract('cashAllocation.summary.optional');
    return this.operationType === 'SAFE_VAULT_OPENING'
      ? extract('cashAllocation.summary.requiredOpening')
      : extract('cashAllocation.summary.requiredSupply');
  }

  /** Dual control holds the review until the second person signs the allocation on screen. */
  get waitingForSignature(): boolean {
    return this.signatureRequired && !this.signatureApproved && !this.receipt && !this.postAttempted;
  }

  /** The allocation is complete enough to be signed, and nobody is signing it yet. */
  get canRequestSignature(): boolean {
    return (
      this.signatureRequired &&
      this.readyForReview &&
      !this.isRequestingSignature &&
      !this.signaturePending &&
      !this.signatureApproved &&
      (this.operationType !== 'SAFE_VAULT_OPENING' || this.custodianControl.value !== null)
    );
  }

  /**
   * The balance the summary follows: the vault for an opening, the source for a supply (the vault for the head
   * cashier, the selected head cashier for an operational teller). Undefined until a source is known.
   */
  get summaryBalance(): { before: string; after: string } | undefined {
    const before = this.operationType === 'SAFE_VAULT_OPENING' ? this.context?.vaultBalance : this.availableToTransfer;
    if (before === undefined || before === null) return undefined;
    const precision = this.precision;
    const units = this.toUnits(before, precision);
    const after = this.operationType === 'SAFE_VAULT_OPENING' ? units + this.totalUnits : units - this.totalUnits;
    return { before: this.fromUnits(units, precision), after: this.fromUnits(after, precision) };
  }

  /** The receiving register's balance around a supply from the vault. Undefined until a register is chosen. */
  get registerBalance(): { before: string; after: string } | undefined {
    const register = this.suppliesFromVault ? this.receivingCashier : undefined;
    if (!register) return undefined;
    const precision = this.precision;
    const units = this.toUnits(register.currentBalance, precision);
    return { before: this.fromUnits(units, precision), after: this.fromUnits(units + this.totalUnits, precision) };
  }

  /** The vault limit of an opening, when the office has one for this currency. */
  get vaultLimit(): string | undefined {
    const limit = this.context?.vaultLimit;
    if (this.operationType !== 'SAFE_VAULT_OPENING' || limit === undefined || limit === null) return undefined;
    const units = this.toUnits(limit, this.precision);
    return units > 0n ? this.fromUnits(units, this.precision) : undefined;
  }

  /**
   * Share of the bar to fill: the vault after the opening against its limit, or what leaves the source against what
   * it holds. One decimal; above 100 when the count breaks the rule.
   */
  get usagePercent(): number | undefined {
    const balance = this.summaryBalance;
    if (!balance) return undefined;
    const precision = this.precision;
    let used: bigint;
    let of: bigint;
    if (this.operationType === 'SAFE_VAULT_OPENING') {
      if (this.vaultLimit === undefined) return undefined;
      used = this.toUnits(balance.after, precision);
      of = this.toUnits(this.vaultLimit, precision);
    } else {
      used = this.totalUnits;
      of = this.toUnits(balance.before, precision);
    }
    if (of <= 0n) return used > 0n ? 100 : 0;
    return Number((used * 1000n) / of) / 10;
  }

  /** Compared in exact minor units: the rounded percentage would let a balance just past the limit through. */
  get overVaultLimit(): boolean {
    if (this.operationType !== 'SAFE_VAULT_OPENING' || this.vaultLimit === undefined) return false;
    const balance = this.summaryBalance;
    if (!balance) return false;
    const precision = this.precision;
    return this.toUnits(balance.after, precision) > this.toUnits(this.vaultLimit, precision);
  }

  /** The rules the summary lists, in the mockup's order, for what the backend will check. */
  get checks(): CashAllocationCheck[] {
    const currency = this.allocationForm.controls.currencyCode.value;
    const checks: CashAllocationCheck[] = [];
    if (this.operationType === 'SAFE_VAULT_OPENING') {
      if (this.vaultOpened === false)
        checks.push({ state: 'ok', key: extract('cashAllocation.checks.noOpeningToday'), params: { currency } });
      if (this.vaultOpened === true)
        checks.push({ state: 'error', key: extract('cashAllocation.checks.openedToday'), params: { currency } });
    } else if (this.summaryBalance) {
      checks.push(
        this.insufficientSourceBalance
          ? { state: 'error', key: extract('cashAllocation.checks.overSource') }
          : { state: 'ok', key: extract('cashAllocation.checks.withinSource') }
      );
    }
    if (this.denominations.length === 0)
      checks.push({ state: 'error', key: extract('cashAllocation.checks.noDenominations'), params: { currency } });
    else if (this.suppliesFromVault) checks.push(this.piecesCheck);
    else checks.push({ state: 'ok', key: extract('cashAllocation.checks.denominations'), params: { currency } });
    if (this.suppliesFromVault) checks.push(this.registerCheck);
    if (this.vaultLimit !== undefined)
      checks.push(
        this.overVaultLimit
          ? { state: 'error', key: extract('cashAllocation.checks.overLimit') }
          : { state: 'ok', key: extract('cashAllocation.checks.withinLimit') }
      );
    const opening = this.operationType === 'SAFE_VAULT_OPENING';
    if (this.signatureApproved)
      checks.push({
        state: 'ok',
        key: opening
          ? extract('cashAllocation.checks.custodianSigned')
          : extract('cashAllocation.checks.receiverSigned')
      });
    else if (this.signaturePending)
      checks.push({ state: 'pending', key: extract('cashAllocation.checks.signaturePending') });
    else if (this.signatureRequired)
      checks.push({
        state: 'pending',
        key: opening
          ? extract('cashAllocation.checks.custodianMissing')
          : extract('cashAllocation.checks.receiverMissing')
      });
    return checks;
  }

  /** Whether the vault holds every piece counted. An unknown composition is said, not failed: the total still counts. */
  private get piecesCheck(): CashAllocationCheck {
    if (this.vaultPiecesUnknown) return { state: 'pending', key: extract('cashAllocation.checks.piecesUnknown') };
    return this.exceedsHeldPieces
      ? { state: 'error', key: extract('cashAllocation.checks.notEnoughPieces') }
      : { state: 'ok', key: extract('cashAllocation.checks.enoughPieces') };
  }

  /** Whether the chosen register can receive cash today. */
  private get registerCheck(): CashAllocationCheck {
    const register = this.receivingCashier;
    if (!register) return { state: 'pending', key: extract('cashAllocation.checks.registerMissing') };
    const params = { register: register.tellerName };
    if (this.registerClosed(register))
      return { state: 'error', key: extract('cashAllocation.checks.registerClosed'), params };
    return register.previousUnclosedBusinessDate
      ? { state: 'error', key: extract('cashAllocation.checks.registerPreviousDay'), params }
      : { state: 'ok', key: extract('cashAllocation.checks.registerReady'), params };
  }

  /** Operation names the rule sentence points to, in the user's language. */
  get ruleParams(): Record<string, string> {
    return {
      opening: this.translate.instant(extract('cashAllocation.cards.SAFE_VAULT_OPENING.title')),
      head: this.translate.instant(extract('cashAllocation.cards.HEAD_CASHIER_ALLOCATION.title')),
      restock: this.translate.instant(extract('cashAllocation.cards.VAULT_RESTOCK.title'))
    };
  }

  /** Up to two initials for a person's avatar. */
  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join('');
  }

  /** Leaves the page for the Base Teller workspace, unless a request is being posted or recovered. */
  cancel(): void {
    if (this.isPosting || this.isConfirming || this.postAttempted) return;
    this.router.navigate(['/organization/base-teller']);
  }

  get total(): string {
    const precision = this.precision;
    const totalUnits = this.denominations.controls.reduce(
      (sum, denomination) =>
        sum +
        this.toUnits(denomination.controls.value.value, precision) *
          this.quantityUnits(denomination.controls.quantity.value),
      0n
    );
    return this.fromUnits(totalUnits, precision);
  }

  /** Under dual control the allocation is reviewed only once the second person has signed it. */
  get canPreview(): boolean {
    return this.readyForReview && (!this.signatureRequired || this.signatureApproved);
  }

  /** Everything the backend needs to review the allocation is on screen. */
  private get readyForReview(): boolean {
    return (
      this.canCreate &&
      !!this.context &&
      !!this.selectedCurrency &&
      this.contextScope === this.recoveryStorageKey &&
      !this.isLoading &&
      !this.isPreviewing &&
      !this.isPosting &&
      !this.isConfirming &&
      !this.postAttempted &&
      !this.unreadableRecoveryRecord &&
      !this.receipt &&
      this.allocationForm.valid &&
      this.hasRequiredCashiers() &&
      !this.previousUnclosedDrawer &&
      !this.insufficientSourceBalance &&
      !this.exceedsHeldPieces &&
      !this.overVaultLimit &&
      this.denominations.length > 0 &&
      this.totalUnits > 0n
    );
  }

  get recoveryRequest(): CashAllocationRequest | undefined {
    return this.postAttempted ? this.pendingRequest : undefined;
  }

  get canRetryPost(): boolean {
    return (
      ((this.postAttempted && !!this.pendingRequest) || this.pendingAllocationId !== undefined) &&
      !this.isPosting &&
      !this.isConfirming &&
      !this.receipt
    );
  }

  /** The backend returned an allocation ID: the transaction was posted and only its receipt is outstanding. */
  get allocationRecorded(): boolean {
    return this.pendingAllocationId !== undefined;
  }

  /** True while a rejection that posted nothing is rendered beside the form's actions instead of above the form. */
  get showsErrorAtActions(): boolean {
    return (
      this.rejectedBeforePosting &&
      !!this.errorMessage &&
      !!this.context &&
      !this.isLoading &&
      !this.receipt &&
      this.currencyOptions.length > 0
    );
  }

  ngOnInit(): void {
    this.canRead = this.hasPermission('READ_BASE_TELLER_CASH_ALLOCATION');
    this.canCreate = this.hasPermission('CREATE_BASE_TELLER_CASH_ALLOCATION');
    this.canReprint = this.hasPermission('REPRINT_BASE_TELLER_CASH_ALLOCATION');
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    this.canConfigureDenominations = canConfigureDenominationCatalog(permissions);
    this.canConfigureAccounting = canConfigureAccountingMappings(permissions);
    this.canRestockVault = canReadVault(permissions);
    this.canSign = this.hasPermission('SIGN_BASE_TELLER_CASH_ALLOCATION');
    if (!this.canRead) {
      this.errorMessage = 'cashAllocation.errors.noReadPermission';
      return;
    }
    if (this.canSign) this.watchSignatureInbox();
    // A withdrawal sent before leaving the page may not have reached the server: send it again.
    this.storedWithdrawals().forEach((id) => this.withdraw(id));
    // A request asked for on an earlier visit and never used covers nothing on this one.
    this.storedOpenRequests().forEach((id) => this.withdraw(id));
    this.destroyRef.onDestroy(() => this.withdrawOnLeave());
    this.allocationForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.retireChangedSignature());
    this.contextRequests
      .pipe(
        switchMap((currencyCode) => {
          const officeId = this.authenticationService.getCredentials()?.officeId;
          const scope = this.recoveryStorageKey;
          if (this.currencyOptionsScope !== undefined && this.currencyOptionsScope !== scope) {
            this.currencyOptions = [];
            this.allocationForm.controls.currencyCode.setValue('');
            currencyCode = undefined;
          }
          this.context = undefined;
          this.denominations.clear();
          this.errorMessage = '';
          this.rejectedBeforePosting = false;
          if (!Number.isSafeInteger(officeId) || officeId! <= 0) {
            this.errorMessage = 'cashAllocation.errors.office';
            return EMPTY;
          }
          this.isLoading = true;
          return this.baseTellerService.getCashAllocationContext(officeId!, currencyCode).pipe(
            switchMap((context) => {
              if (!Array.isArray(context.currencies)) throw new Error('Invalid currency context');
              if (scope !== this.recoveryStorageKey || String(context.officeId) !== String(officeId))
                throw new Error('cashAllocation.errors.office');
              if (currencyCode) return of(this.selectedContext(context, currencyCode));
              this.updateCurrencyOptions(context.currencies, scope, true);
              const previousCode = this.allocationForm.controls.currencyCode.value;
              const preferredCode = this.currencyOptions.find(
                (currency) => currency.code === this.preferredCurrencyCode
              )?.code;
              this.preferredCurrencyCode = undefined;
              if (this.currencyOptions.length === 0) {
                this.allocationForm.controls.currencyCode.setValue('');
                return of({ ...context, currencies: [] });
              }
              if (previousCode && !this.currencyOptions.some((currency) => currency.code === previousCode)) {
                this.allocationForm.controls.currencyCode.setValue('');
                throw new Error('cashAllocation.errors.currencyUnavailable');
              }
              const selectedCode = previousCode || preferredCode || this.currencyOptions[0].code;
              this.allocationForm.controls.currencyCode.setValue(selectedCode);
              return this.baseTellerService
                .getCashAllocationContext(officeId!, selectedCode)
                .pipe(map((selected) => this.selectedContext(selected, selectedCode)));
            }),
            tap((context) => {
              const code = this.allocationForm.controls.currencyCode.value;
              if (scope !== this.recoveryStorageKey) throw new Error('cashAllocation.errors.office');
              this.contextScope = scope;
              this.updateCurrencyOptions(context.currencies, scope, false);
              if (
                String(context.officeId) !== String(officeId) ||
                !Array.isArray(context.cashiers) ||
                (context.currencies.length > 0 && context.currencyCode !== code)
              ) {
                throw new Error('cashAllocation.errors.office');
              }
              if (this.pendingRequest && this.pendingRequest.businessDate !== context.businessDate) {
                this.recoveryWarning = extract('cashAllocation.recovery.stale');
              } else if (this.recoveryWarning === 'cashAllocation.recovery.stale') this.recoveryWarning = '';
              // Selector metadata is retained separately; financial data comes only from this response.
              this.context = {
                ...context,
                currencies: context.currencies
              };
              const selected = context.currencies.find((currency) => currency.code === code);
              if ((currencyCode || context.currencies.length > 0) && (!selected || !this.validCatalog(selected))) {
                this.errorMessage = extract('cashAllocation.errors.configuration');
                return;
              }
              this.setDenominations(selected?.denominations ?? []);
              if (this.postAttempted) this.allocationForm.disable();
              this.allocationForm.patchValue({ sourceCashierId: null, destinationCashierId: null });
              this.keepFundingSourceOffered();
              this.restoreReturningDrawer(context);
            }),
            catchError((error: unknown) => {
              this.context = undefined;
              if (this.currencyOptionsScope !== this.recoveryStorageKey) this.currencyOptions = [];
              this.denominations.clear();
              this.errorMessage = this.contextErrorMessage(error);
              if (this.errorMessage === 'cashAllocation.errors.currencyUnavailable') {
                const code = this.allocationForm.controls.currencyCode.value;
                this.currencyOptions = this.currencyOptions.filter((currency) => currency.code !== code);
                this.allocationForm.controls.currencyCode.setValue('');
              }
              return EMPTY;
            }),
            finalize(() => {
              this.isLoading = false;
              this.cdr.markForCheck();
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
    this.restorePendingRequest();
    const query = this.route.snapshot.queryParamMap;
    const requestedCode = (query.get('currencyCode') ?? '').trim().toUpperCase();
    if (!this.pendingRequest && /^[A-Z]{3}$/.test(requestedCode)) {
      this.preferredCurrencyCode = requestedCode;
      const officeId = query.get('officeId');
      const tellerId = query.get('tellerId');
      const cashierId = query.get('cashierId');
      const operation = query.get('operationType');
      if (officeId && tellerId && cashierId) {
        this.returningDrawer = {
          officeId,
          tellerId,
          cashierId,
          currencyCode: requestedCode,
          operation:
            operation === 'OPERATIONAL_TELLER_ALLOCATION' || operation === 'HEAD_CASHIER_ALLOCATION'
              ? operation
              : undefined
        };
      }
    }
    this.loadContext(this.pendingRequest?.currencyCode);
  }

  private restoreReturningDrawer(context: CashAllocationContext): void {
    const selection = this.returningDrawer;
    this.returningDrawer = undefined;
    const matches =
      selection &&
      !this.pendingRequest &&
      selection.officeId === String(context.officeId) &&
      selection.currencyCode === context.currencyCode;
    if (matches && selection.operation) {
      this.allocationForm.controls.operationType.setValue(selection.operation);
    }
    this.selectAvailableOperation();
    if (matches && this.operationType !== 'SAFE_VAULT_OPENING') {
      const drawer = this.destinationCashiers.find(
        ({ cashierId, tellerId }) =>
          String(cashierId) === selection.cashierId && String(tellerId) === selection.tellerId
      );
      if (drawer && !this.registerClosed(drawer)) {
        this.allocationForm.controls.destinationCashierId.setValue(drawer.cashierId);
      }
    }
  }

  operationChanged(): void {
    if (this.allocationForm.disabled) return;
    this.allocationForm.patchValue({ sourceCashierId: null, destinationCashierId: null, fundingSourceId: null });
    this.clearPendingRequest();
    this.dropSignatureRequest();
    this.custodianControl.setValue(null);
  }

  /**
   * Asks the second person to sign the allocation on screen: the chosen custodian of a vault opening, or the
   * receiving cashier of a supply. Their screen lists the request; this one follows it until they decide.
   */
  requestSignature(): void {
    if (!this.canRequestSignature) return;
    const request = this.buildRequest();
    const signedFor = JSON.stringify(this.unsignedRequest());
    const signedKey = request.idempotencyKey;
    const signer = this.operationType === 'SAFE_VAULT_OPENING' ? this.custodianControl.value : null;
    this.dropSignatureRequest();
    const ask = this.signatureAsk;
    this.signatureAskFor = signedFor;
    this.isRequestingSignature = true;
    this.signatureError = '';
    // The custodian is part of what is being asked: it stays as chosen until the request is answered.
    this.custodianControl.disable({ emitEvent: false });
    this.baseTellerService
      .requestCashAllocationSignature(request, signer)
      .pipe(
        // Not cut short when the page closes: a request the server creates afterwards is withdrawn.
        finalize(() => {
          this.isRequestingSignature = false;
          this.custodianControl.enable({ emitEvent: false });
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (asked) => {
          // The page closed, or the operation, the currency or the count changed while asking: nobody should sign
          // this one.
          if (ask !== this.signatureAsk || this.destroyRef.destroyed) {
            this.withdraw(asked.id);
            return;
          }
          this.signatureRequest = asked;
          this.signatureRequestFor = signedFor;
          this.signatureKey = signedKey;
          this.rememberOpenRequest(asked.id);
          this.watchSignatureRequest();
        },
        error: (error: unknown) => {
          if (ask !== this.signatureAsk || this.destroyRef.destroyed) return;
          this.signatureError = this.extractErrorMessage(error) || extract('cashAllocation.signature.error');
        }
      });
  }

  /** Withdraws the request: the second person can no longer sign it. */
  withdrawSignatureRequest(): void {
    if (!this.signatureRequest) return;
    this.dropSignatureRequest();
  }

  /** Signs, or declines to sign, an allocation another user prepared. */
  decideSignatureRequest(request: CashAllocationSignatureRequest, approve: boolean): void {
    if (this.decidingRequestId !== undefined) return;
    this.decidingRequestId = request.id;
    this.inboxError = '';
    this.inboxErrorRequestId = undefined;
    (approve
      ? this.baseTellerService.approveCashAllocationSignatureRequest(request.id)
      : this.baseTellerService.rejectCashAllocationSignatureRequest(request.id)
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.decidingRequestId = undefined;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: () => {
          this.decidedRequestIds.add(String(request.id));
          this.signatureInbox = this.signatureInbox.filter((item) => item.id !== request.id);
        },
        error: (error: unknown) => {
          this.inboxError = this.extractErrorMessage(error) || extract('cashAllocation.inbox.error');
          this.inboxErrorRequestId = request.id;
        }
      });
  }

  /** An inbox request's amount, in the selected currency's format when it is that currency. */
  inboxAmount(request: CashAllocationSignatureRequest): string {
    return request.currencyCode === this.allocationForm.controls.currencyCode.value && this.selectedCurrency
      ? this.formatAmount(String(request.amount))
      : `${request.currencyCode} ${request.amount}`;
  }

  inboxPieces(request: CashAllocationSignatureRequest): number {
    return (request.denominations ?? []).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  }

  /** The drawer an inbox request supplies, when this screen knows it. */
  inboxCashier(request: CashAllocationSignatureRequest): string {
    if (request.destinationCashierId == null) return '';
    return (
      (this.context?.cashiers ?? []).find(
        (cashier) => String(cashier.cashierId) === String(request.destinationCashierId)
      )?.cashierName ?? ''
    );
  }

  /**
   * Follows the request this user asked for while it can still sign the allocation: pending, then approved until the
   * allocation uses it. An approval the server lets expire comes back EXPIRED and locks the review again.
   */
  private watchSignatureRequest(): void {
    this.signaturePolling?.unsubscribe();
    const asked = this.signatureRequest;
    if (!asked || asked.status !== 'PENDING') return;
    this.signaturePolling = interval(SIGNATURE_POLL_MS)
      .pipe(
        // A slow read is not dropped for the next tick: ticks are skipped while one is in flight.
        exhaustMap(() =>
          this.baseTellerService.getCashAllocationSignatureRequest(asked.id).pipe(catchError(() => EMPTY))
        ),
        takeWhile((request) => request.status === 'PENDING' || request.status === 'APPROVED', true),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((request) => this.applySignatureRequest(request));
  }

  /** Lists the requests waiting for this user's signature, now and then every few seconds. */
  private watchSignatureInbox(): void {
    interval(SIGNATURE_INBOX_POLL_MS)
      .pipe(
        startWith(0),
        exhaustMap(() =>
          this.baseTellerService.getCashAllocationSignatureRequests().pipe(catchError(() => of(undefined)))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((requests) => {
        if (!Array.isArray(requests) || this.decidingRequestId !== undefined) return;
        this.signatureInbox = requests.filter((request) => !this.decidedRequestIds.has(String(request.id)));
        const failed = this.inboxErrorRequestId;
        if (failed !== undefined && !this.signatureInbox.some((request) => String(request.id) === String(failed))) {
          this.inboxError = '';
          this.inboxErrorRequestId = undefined;
        }
        this.cdr.markForCheck();
      });
  }

  /** Sends the withdrawals that failed again. */
  retryWithdrawals(): void {
    this.unwithdrawnRequestIds.forEach((id) => this.withdraw(id));
  }

  /**
   * The first change to the allocation retires the signature asked for it, even if the change is undone later: the
   * second person signed what they saw. An ask still in flight is dropped too, and withdrawn when it returns.
   */
  private retireChangedSignature(): void {
    const current = JSON.stringify(this.unsignedRequest());
    const changed = this.signatureRequest
      ? current !== this.signatureRequestFor
      : this.isRequestingSignature && current !== this.signatureAskFor;
    if (!changed) return;
    this.dropSignatureRequest();
    this.signatureError = extract('cashAllocation.signature.changed');
  }

  /** Forgets the request asked for, withdrawing it while the second person could still sign it. */
  private dropSignatureRequest(): void {
    this.signatureAsk++;
    this.signaturePolling?.unsubscribe();
    this.signaturePolling = undefined;
    const asked = this.signatureRequest;
    this.signatureRequest = undefined;
    this.signatureRequestFor = '';
    this.signatureKey = '';
    this.signatureError = '';
    if (asked && (asked.status === 'PENDING' || asked.status === 'APPROVED')) this.withdraw(asked.id);
    else if (asked) this.forgetOpenRequest(asked.id);
  }

  /**
   * Withdraws a request on the server. It is remembered in this session from the moment it is sent until the server
   * confirms it, so leaving the page cannot lose it: the next visit sends it again. One that failed is shown with a
   * retry. One the server already closed (decided, used or expired) or no longer finds is done with.
   */
  private withdraw(id: FineractId): void {
    this.forgetOpenRequest(id);
    if (this.destroyRef.destroyed) {
      this.withdrawDetached(id);
      return;
    }
    // One attempt per request at a time: a late failure must not undo another attempt's success.
    if (this.withdrawing.has(String(id))) return;
    this.withdrawing.add(String(id));
    this.storeWithdrawals([
      ...this.storedWithdrawals().filter((item) => String(item) !== String(id)),
      id
    ]);
    this.baseTellerService
      .cancelCashAllocationSignatureRequest(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.withdrawing.delete(String(id)))
      )
      .subscribe({
        next: () => this.forgetWithdrawal(id),
        error: (error: unknown) => {
          if (this.withdrawalSettled(error)) {
            this.forgetWithdrawal(id);
            return;
          }
          if (!this.unwithdrawnRequestIds.some((item) => String(item) === String(id))) this.unwithdrawnRequestIds = [
              ...this.unwithdrawnRequestIds,
              id
            ];
          this.cdr.markForCheck();
        }
      });
  }

  private forgetWithdrawal(id: FineractId): void {
    this.storeWithdrawals(this.storedWithdrawals().filter((item) => String(item) !== String(id)));
    if (!this.unwithdrawnRequestIds.some((item) => String(item) === String(id))) return;
    this.unwithdrawnRequestIds = this.unwithdrawnRequestIds.filter((item) => String(item) !== String(id));
    this.cdr.markForCheck();
  }

  /**
   * Leaving the page (Cancel, Vault restock, another menu) withdraws the request asked for here, unless a post
   * already carried it. The DELETE outlives the page; the stored withdrawal covers a reload or a lost response.
   */
  private withdrawOnLeave(): void {
    const asked = this.signatureRequest;
    if (!asked || this.postAttempted || (asked.status !== 'PENDING' && asked.status !== 'APPROVED')) return;
    this.forgetOpenRequest(asked.id);
    this.withdrawDetached(asked.id);
  }

  /** A withdrawal sent once the page is gone: stored first, forgotten when the server confirms or closed it. */
  private withdrawDetached(id: FineractId): void {
    const forget = () => this.storeWithdrawals(this.storedWithdrawals().filter((item) => String(item) !== String(id)));
    this.storeWithdrawals([
      ...this.storedWithdrawals().filter((item) => String(item) !== String(id)),
      id
    ]);
    this.baseTellerService.cancelCashAllocationSignatureRequest(id).subscribe({
      next: forget,
      error: (error: unknown) => {
        if (this.withdrawalSettled(error)) forget();
      }
    });
  }

  private get openRequestStorageKey(): string {
    return this.recoveryStorageKey.replace(/^cash-allocation:/, 'cash-allocation-open-signature:');
  }

  /** Requests asked for here that the second person may still sign, kept until used, withdrawn or closed. */
  private storedOpenRequests(): FineractId[] {
    return this.readIds(this.openRequestStorageKey);
  }

  private rememberOpenRequest(id: FineractId): void {
    this.writeIds(this.openRequestStorageKey, [
      ...this.storedOpenRequests().filter((item) => String(item) !== String(id)),
      id
    ]);
  }

  private forgetOpenRequest(id: FineractId): void {
    const stored = this.storedOpenRequests();
    if (stored.some((item) => String(item) === String(id)))
      this.writeIds(
        this.openRequestStorageKey,
        stored.filter((item) => String(item) !== String(id))
      );
  }

  private get withdrawalStorageKey(): string {
    return this.recoveryStorageKey.replace(/^cash-allocation:/, 'cash-allocation-withdrawals:');
  }

  private storedWithdrawals(): FineractId[] {
    return this.readIds(this.withdrawalStorageKey);
  }

  private storeWithdrawals(ids: FineractId[]): void {
    this.writeIds(this.withdrawalStorageKey, ids);
  }

  private readIds(key: string): FineractId[] {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) ?? '[]');
      return Array.isArray(stored)
        ? stored.filter((id): id is FineractId => typeof id === 'number' || typeof id === 'string')
        : [];
    } catch {
      return [];
    }
  }

  private writeIds(key: string, ids: FineractId[]): void {
    try {
      if (ids.length > 0) sessionStorage.setItem(key, JSON.stringify(ids));
      else sessionStorage.removeItem(key);
    } catch {
      /* Without storage the failed-withdrawal notice and its retry still cover this visit. */
    }
  }

  /**
   * Takes a read of the request asked for, unless it is for another request or older than what the screen holds: a
   * request only moves from pending to approved to a final status, so a late read cannot undo an expiry or withdrawal.
   */
  private applySignatureRequest(request: CashAllocationSignatureRequest): void {
    const current = this.signatureRequest;
    if (!current || String(current.id) !== String(request.id)) return;
    const progress = (status: string) => (status === 'PENDING' ? 0 : status === 'APPROVED' ? 1 : 2);
    if (progress(request.status) < progress(current.status)) return;
    this.signatureRequest = request;
    if (progress(request.status) === 2) this.forgetOpenRequest(request.id);
    this.cdr.markForCheck();
  }

  private withdrawalSettled(error: unknown): boolean {
    const status = (error as { status?: number } | null)?.status;
    return (
      status === 404 ||
      this.errorCodes(error).includes('error.msg.base.teller.cash.allocation.signature.request.closed')
    );
  }

  /** Reads the request asked for again, after the server refused the signature it carries. */
  private refreshSignatureRequest(): void {
    const asked = this.signatureRequest;
    if (!asked) return;
    this.baseTellerService
      .getCashAllocationSignatureRequest(asked.id)
      .pipe(
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((request) => this.applySignatureRequest(request));
  }

  /** A source that is no longer active is not offered, so it is not kept either. */
  private keepFundingSourceOffered(): void {
    const control = this.allocationForm.controls.fundingSourceId;
    if (control.value !== null && !this.fundingSources.some((source) => String(source.id) === String(control.value)))
      control.setValue(null);
  }

  /**
   * After the context loads, moves off a card that cannot be picked now (the vault already opened today, or still
   * closed) to the first one that can. A request being recovered keeps its operation.
   */
  private selectAvailableOperation(): void {
    if (this.allocationForm.disabled || this.pendingRequest) return;
    const current = this.operationCards.find((card) => card.id === this.operationType);
    if (current && !this.cardState(current).disabled) return;
    const available = this.operationCards.find((card) => card.id !== 'VAULT_RESTOCK' && !this.cardState(card).disabled);
    if (available && available.id !== 'VAULT_RESTOCK') {
      this.allocationForm.controls.operationType.setValue(available.id);
      this.allocationForm.patchValue({ sourceCashierId: null, destinationCashierId: null, fundingSourceId: null });
      this.dropSignatureRequest();
    }
  }

  retryContext(): void {
    if (!this.canRead || this.isLoading || this.isPreviewing || this.isConfirming || this.isPosting || this.receipt)
      return;
    this.loadContext();
  }

  currencyChanged(): void {
    if (this.allocationForm.disabled) return;
    const currencyCode = this.allocationForm.controls.currencyCode.value;
    this.clearPendingRequest();
    this.dropSignatureRequest();
    this.loadContext(currencyCode);
  }

  lineTotal(control: DenominationGroup): string {
    const precision = this.precision;
    return this.fromUnits(
      this.toUnits(control.controls.value.value, precision) * this.quantityUnits(control.controls.quantity.value),
      precision
    );
  }

  preview(): void {
    this.errorMessage = '';
    this.rejectedBeforePosting = false;
    this.allocationForm.markAllAsTouched();
    const scope = this.recoveryStorageKey;
    if (this.context && this.contextScope !== scope) {
      this.invalidateReview();
      return;
    }
    if (!this.canPreview) return;
    const request = this.buildRequest();
    this.isPreviewing = true;
    this.allocationForm.disable();
    this.baseTellerService
      .previewCashAllocation(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isPreviewing = false;
          this.unlockForm();
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (preview) => {
          if (scope !== this.recoveryStorageKey) this.invalidateReview();
          else this.openConfirmation(preview, request, scope);
        },
        error: (error: unknown) => {
          this.showError(error, 'cashAllocation.errors.preview');
          this.revealRejection();
          // An approval refused here may have expired or been withdrawn: show what it is now.
          if (
            this.errorCodes(error).some((code) => code.startsWith('error.msg.base.teller.cash.allocation.signature.'))
          )
            this.refreshSignatureRequest();
        }
      });
  }

  get canDiscardRecovery(): boolean {
    return (
      !this.isLoading &&
      !this.isPosting &&
      !this.isPreviewing &&
      !this.isConfirming &&
      !this.receipt &&
      ((this.postAttempted &&
        !!this.pendingRequest &&
        this.pendingAllocationId === undefined &&
        this.pendingRecoveryStorageKey === this.recoveryStorageKey) ||
        (!!this.unreadableRecoveryRecord && this.unreadableRecoveryRecord.key === this.recoveryStorageKey))
    );
  }

  discardRecovery(): void {
    if (!this.canDiscardRecovery) return;
    const scope = this.pendingRecoveryStorageKey ?? this.unreadableRecoveryRecord!.key;
    let stored: string | null;
    try {
      stored = sessionStorage.getItem(scope);
      if (
        (this.pendingRequest &&
          stored !== null &&
          (!this.ownsRecoveryRecord(stored) || JSON.parse(stored).allocationId != null)) ||
        (this.unreadableRecoveryRecord && stored !== this.unreadableRecoveryRecord.value)
      ) {
        this.recoveryWarning = extract('cashAllocation.recovery.changed');
        return;
      }
    } catch {
      this.recoveryWarning = extract('cashAllocation.recovery.storage');
      return;
    }
    this.isConfirming = true;
    this.allocationForm.disable();
    this.dialog
      .open(ConfirmationDialogComponent, {
        disableClose: true,
        data: {
          heading: this.translate.instant(extract('cashAllocation.recovery.discard')),
          dialogContext: this.translate.instant(extract('cashAllocation.recovery.confirmDiscard')),
          type: 'Strong'
        }
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result: { confirm?: boolean } | undefined) => {
        this.isConfirming = false;
        if (result?.confirm) {
          try {
            if (scope !== this.recoveryStorageKey || sessionStorage.getItem(scope) !== stored) {
              this.recoveryWarning = extract('cashAllocation.recovery.changed');
            } else {
              if (stored !== null) sessionStorage.removeItem(scope);
              // A restored post still holds the approval it was signed with; nobody is left to use it.
              const restoredApproval = this.pendingRequest?.signatureRequestId;
              this.clearPendingRequest();
              this.dropSignatureRequest();
              if (restoredApproval != null) this.withdraw(restoredApproval);
              this.unreadableRecoveryRecord = undefined;
              this.recoveryWarning = '';
              this.context = undefined;
              this.currencyOptions = [];
              this.contextScope = undefined;
              this.allocationForm.patchValue({
                currencyCode: '',
                sourceCashierId: null,
                destinationCashierId: null,
                note: ''
              });
              this.loadContext();
            }
          } catch {
            this.recoveryWarning = extract('cashAllocation.recovery.storage');
          }
        }
        this.unlockForm();
        this.cdr.markForCheck();
      });
  }

  retryPosting(): void {
    if (!this.canRetryPost) return;
    if (this.pendingAllocationId !== undefined) {
      this.retrieveCreatedAllocation(this.pendingAllocationId);
    } else if (this.postAttempted && this.pendingRequest) {
      this.post(this.pendingRequest);
    }
  }

  printReceipt(): void {
    if (!this.receipt || this.isReprinting) {
      return;
    }
    this.isReprinting = true;
    this.errorMessage = '';
    this.baseTellerService
      .getCashAllocation(this.receipt.id)
      .pipe(
        finalize(() => {
          this.isReprinting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          this.receipt = receipt;
          setTimeout(() => window.print());
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'cashAllocation.errors.receipt';
        }
      });
  }

  reprintReceipt(): void {
    if (!this.receipt || !this.canReprint || this.isReprinting) {
      return;
    }
    this.isReprinting = true;
    this.errorMessage = '';
    this.baseTellerService
      .reprintCashAllocationReceipt(this.receipt.id)
      .pipe(
        finalize(() => {
          this.isReprinting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          this.receipt = receipt;
          setTimeout(() => window.print());
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'cashAllocation.errors.receipt';
        }
      });
  }

  newOperation(): void {
    if (this.isPosting || this.postAttempted || this.isConfirming || this.isPreviewing) return;
    this.receipt = undefined;
    this.allocationForm.enable();
    this.errorMessage = '';
    this.clearPendingRequest();
    this.dropSignatureRequest();
    this.custodianControl.setValue(null);
    this.allocationForm.patchValue({
      sourceCashierId: null,
      destinationCashierId: null,
      fundingSourceId: null,
      note: ''
    });
    this.denominations.controls.forEach((control) => control.controls.quantity.setValue(0));
    // The currency list was validated for this scope already: refresh only the selected currency's balances and
    // catalog. A changed tenant, user or office still discards it and rediscovers the currencies.
    this.loadContext(this.allocationForm.controls.currencyCode.value || undefined);
  }

  private loadContext(currencyCode?: string): void {
    this.contextRequests.next(currencyCode);
  }

  private updateCurrencyOptions(currencies: CashAllocationCurrency[], scope: string, replace: boolean): void {
    const options = Array.from(
      new Map(
        currencies.map((currency) => {
          if (
            !currency ||
            typeof currency.code !== 'string' ||
            (currency.name != null && typeof currency.name !== 'string')
          )
            throw new Error('Invalid currency option');
          return [
            currency.code,
            currency
          ] as const;
        })
      ).values()
    );
    this.currencyOptions = replace ? options : this.mergeCurrencies(this.currencyOptions, options);
    this.currencyOptionsScope = scope;
  }

  private mergeCurrencies(
    previous: CashAllocationCurrency[],
    current: CashAllocationCurrency[]
  ): CashAllocationCurrency[] {
    return Array.from(
      new Map(
        [
          ...previous,
          ...current
        ].map((currency) => [
          currency.code,
          currency
        ])
      ).values()
    );
  }

  private selectedContext(context: CashAllocationContext, code: string): CashAllocationContext {
    const selected = context.currencies.find((currency) => currency.code === code);
    if (!selected || (context.currencyCode && context.currencyCode !== code))
      throw new Error('cashAllocation.errors.currencyUnavailable');
    return { ...context, currencyCode: code, currencies: this.mergeCurrencies(this.currencyOptions, [selected]) };
  }

  private contextErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message.startsWith('cashAllocation.errors.')) return error.message;
    const response = error as {
      status?: number;
      error?: { errors?: Array<{ userMessageGlobalisationCode?: string }> };
    };
    const code = response?.error?.errors?.[0]?.userMessageGlobalisationCode ?? '';
    if (code.includes('office.')) return 'cashAllocation.errors.office';
    if (code.endsWith('currency.unsupported')) return 'cashAllocation.errors.currencyUnavailable';
    switch (response?.status) {
      case 401:
        return 'cashAllocation.errors.authentication';
      case 403:
        return 'cashAllocation.errors.noReadPermission';
      case 404:
        return 'cashAllocation.errors.apiUnavailable';
      default:
        return this.extractErrorMessage(error) || 'cashAllocation.errors.context';
    }
  }

  private validCatalog(currency: CashAllocationCurrency): boolean {
    if (
      !Number.isInteger(currency.decimalPlaces) ||
      currency.decimalPlaces < 0 ||
      currency.decimalPlaces > 12 ||
      !Array.isArray(currency.denominations)
    )
      return false;
    const identifiers = new Set<string>();
    return currency.denominations.every((denomination) => {
      if (!denomination || typeof denomination.identifier !== 'string' || !denomination.identifier.trim() || ![
          'BANKNOTE',
          'NOTE',
          'BILL',
          'COIN'
        ].includes(denomination.type) || this.toUnits(denomination.value, currency.decimalPlaces) <= 0n) return false;
      const identifier = denomination.identifier.trim().toLowerCase();
      if (identifiers.has(identifier)) return false;
      identifiers.add(identifier);
      return true;
    });
  }

  get insufficientSourceBalance(): boolean {
    if (this.operationType === 'SAFE_VAULT_OPENING' || !this.selectedCurrency) return false;
    const balance =
      this.operationType === 'HEAD_CASHIER_ALLOCATION'
        ? this.context?.vaultBalance
        : this.sourceCashiers.find(
            (cashier) => String(cashier.cashierId) === String(this.allocationForm.controls.sourceCashierId.value)
          )?.currentBalance;
    return balance !== undefined && this.totalUnits > this.toUnits(balance, this.precision);
  }

  private setDenominations(configurations: CashAllocationDenomination[]): void {
    this.denominations.clear();
    configurations.forEach((denomination) => {
      this.denominations.push(
        this.formBuilder.group({
          denominationId: new FormControl(denomination.identifier, { nonNullable: true }),
          type: new FormControl(
            [
              'NOTE',
              'BILL'
            ].includes(denomination.type) ? 'BANKNOTE' : denomination.type,
            { nonNullable: true }
          ),
          value: new FormControl(String(denomination.value), { nonNullable: true }),
          quantity: new FormControl<number | null>(0, [
            Validators.required,
            integerValidator
          ])
        })
      );
    });
  }

  private invalidateReview(): void {
    this.clearPendingRequest();
    this.dropSignatureRequest();
    this.currencyOptions = [];
    this.currencyOptionsScope = undefined;
    this.allocationForm.controls.currencyCode.setValue('');
    this.context = undefined;
    this.contextScope = undefined;
    this.denominations.clear();
    this.errorMessage = 'cashAllocation.errors.context';
  }

  private openConfirmation(preview: CashAllocationPreview, request: CashAllocationRequest, scope: string): void {
    this.isConfirming = true;
    this.dialog
      .open(CashAllocationConfirmDialogComponent, {
        data: preview,
        disableClose: true,
        width: '560px'
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed: boolean) => {
        this.isConfirming = false;
        if (scope !== this.recoveryStorageKey) this.invalidateReview();
        else if (confirmed) {
          // The approval expired or was withdrawn while the dialog was open: the server would refuse it.
          if (request.signatureRequestId !== undefined && !this.signatureApproved) {
            this.errorMessage = extract('cashAllocation.errors.signatureInvalid');
            this.revealRejection();
          } else {
            this.post(request, scope);
          }
        }
        this.unlockForm();
        this.cdr.markForCheck();
      });
  }

  private post(request: CashAllocationRequest, scope = this.pendingRecoveryStorageKey): void {
    if (this.destroyRef.destroyed || this.isPosting || !this.hasRecoveryScope()) {
      return;
    }
    if (!scope || scope !== this.recoveryStorageKey) {
      if (!this.postAttempted) this.invalidateReview();
      return;
    }
    try {
      this.pendingRecoveryStorageKey ??= scope;
      this.savePendingRequest();
    } catch {
      this.errorMessage = extract('cashAllocation.recovery.storage');
      return;
    }
    this.isPosting = true;
    this.allocationForm.disable();
    this.postAttempted = true;
    // From here the recovery record holds the approval: it may be needed to retry this post.
    if (request.signatureRequestId != null) this.forgetOpenRequest(request.signatureRequestId);
    this.errorMessage = '';
    this.rejectedBeforePosting = false;
    this.baseTellerService
      .createCashAllocation(request)
      .pipe(
        tap((created) => {
          this.pendingAllocationId = created.id;
          try {
            this.savePendingRequest();
          } catch {
            // The pre-create identity is already saved; read the known receipt even if this update fails.
          }
        }),
        switchMap((created) =>
          this.hasRecoveryScope()
            ? this.baseTellerService
                .getCashAllocation(created.id)
                .pipe(map((receipt) => this.completedReceipt(receipt, created.id)))
            : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isPosting = false;
          this.unlockForm();
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          this.receipt = receipt;
          this.recoveryWarning = '';
          this.clearPendingRequest();
          // The allocation used the signature; there is nothing left to withdraw.
          this.signaturePolling?.unsubscribe();
          this.signatureRequest = undefined;
          this.signatureRequestFor = '';
          this.signatureKey = '';
        },
        error: (error: unknown) => {
          const status = (error as { status?: number })?.status;
          if (
            !this.createOutcomeUncertain &&
            this.pendingAllocationId === undefined &&
            status &&
            status >= 400 &&
            status < 500 &&
            status !== 408 &&
            status !== 429
          ) {
            this.clearPendingRequest();
            // The rejected key cannot be used again, and the signature belongs to it: ask again.
            this.dropSignatureRequest();
            this.revealRejection();
          } else if (this.pendingAllocationId === undefined) {
            // A rejection of a retry cannot resolve an earlier request whose response was lost.
            this.createOutcomeUncertain = true;
          }
          if (this.pendingAllocationId === undefined) {
            this.showError(error, 'cashAllocation.errors.create');
          } else {
            // The backend returned the allocation ID, so it posted: only reading its receipt failed. A backend
            // message here would read as a failed transaction.
            this.errorMessage = 'cashAllocation.errors.receipt';
          }
        }
      });
  }

  private retrieveCreatedAllocation(allocationId: FineractId): void {
    if (this.destroyRef.destroyed || this.isPosting || !this.hasRecoveryScope()) {
      return;
    }
    this.isPosting = true;
    this.allocationForm.disable();
    this.errorMessage = '';
    this.baseTellerService
      .getCashAllocation(allocationId)
      .pipe(
        map((receipt) => this.completedReceipt(receipt, allocationId)),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isPosting = false;
          this.unlockForm();
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          this.receipt = receipt;
          this.recoveryWarning = '';
          this.clearPendingRequest();
          // The allocation used the signature; there is nothing left to withdraw.
          this.signaturePolling?.unsubscribe();
          this.signatureRequest = undefined;
          this.signatureRequestFor = '';
          this.signatureKey = '';
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'cashAllocation.errors.receipt';
        }
      });
  }

  private completedReceipt(receipt: CashAllocationReceipt, allocationId: FineractId): CashAllocationReceipt {
    if (receipt?.status !== 'COMPLETED' || String(receipt.id) !== String(allocationId)) {
      throw new Error('Completed allocation receipt required');
    }
    return receipt;
  }

  /** The allocation on screen, without the idempotency key and the second signature. */
  private unsignedRequest(): Omit<CashAllocationRequest, 'idempotencyKey'> {
    const raw = this.allocationForm.getRawValue();
    return {
      operationType: raw.operationType,
      officeId: this.context?.officeId as FineractId,
      ...(raw.operationType === 'OPERATIONAL_TELLER_ALLOCATION' && raw.sourceCashierId
        ? { sourceCashierId: raw.sourceCashierId }
        : {}),
      ...(raw.operationType !== 'SAFE_VAULT_OPENING' && raw.destinationCashierId
        ? { destinationCashierId: raw.destinationCashierId }
        : {}),
      businessDate: this.context?.businessDate ?? '',
      currencyCode: raw.currencyCode,
      amount: this.total,
      denominations: raw.denominations.map((denomination) => ({
        denominationId: denomination.denominationId,
        quantity: denomination.quantity ?? 0
      })),
      ...(raw.note.trim() ? { note: raw.note.trim() } : {}),
      ...(raw.operationType === 'SAFE_VAULT_OPENING' && raw.fundingSourceId !== null
        ? { fundingSourceId: raw.fundingSourceId }
        : {})
    };
  }

  /**
   * The request to review and post. Its idempotency key is kept while the allocation on screen is unchanged, so
   * a signature asked for it still covers it; an approved signature request is attached.
   */
  private buildRequest(): CashAllocationRequest {
    const unsignedRequest = this.unsignedRequest();
    const signature = JSON.stringify(unsignedRequest);
    if (!this.pendingRequest || this.pendingSignature !== signature) {
      this.postAttempted = false;
      this.pendingSignature = signature;
      this.pendingRequest = {
        idempotencyKey: this.createIdempotencyKey(),
        ...unsignedRequest
      };
    }
    const request: CashAllocationRequest = { ...this.pendingRequest };
    delete request.signatureRequestId;
    if (this.signatureApproved) request.signatureRequestId = this.signatureRequest!.id;
    this.pendingRequest = request;
    return request;
  }

  private hasRequiredCashiers(): boolean {
    if (this.operationType === 'SAFE_VAULT_OPENING') {
      return true;
    }
    const destinationId = this.allocationForm.controls.destinationCashierId.value;
    const destination = this.destinationCashiers.find((cashier) => String(cashier.cashierId) === String(destinationId));
    if (!destination || this.registerClosed(destination)) return false;
    return (
      this.operationType !== 'OPERATIONAL_TELLER_ALLOCATION' ||
      this.sourceCashiers.some(
        (cashier) => String(cashier.cashierId) === String(this.allocationForm.controls.sourceCashierId.value)
      )
    );
  }

  private unlockForm(): void {
    if (!this.isPreviewing && !this.isConfirming && !this.isPosting && !this.postAttempted)
      this.allocationForm.enable();
  }

  private get recoveryStorageKey(): string {
    const credentials = this.authenticationService.getCredentials();
    return `cash-allocation:${this.settingsService.baseServerUrl}:${this.settingsService.tenantIdentifier}:${credentials?.userId}:${credentials?.officeId}`;
  }

  private hasRecoveryScope(): boolean {
    if (!this.pendingRecoveryStorageKey || this.pendingRecoveryStorageKey === this.recoveryStorageKey) return true;
    this.errorMessage = extract('cashAllocation.recovery.scope');
    return false;
  }

  private ownsRecoveryRecord(stored: string): boolean {
    const record = JSON.parse(stored);
    return (
      record.signature === this.pendingSignature &&
      record.request?.idempotencyKey === this.pendingRequest?.idempotencyKey
    );
  }

  private savePendingRequest(): void {
    if (!this.pendingRequest || !this.pendingRecoveryStorageKey) return;
    const stored = sessionStorage.getItem(this.pendingRecoveryStorageKey);
    if (stored && !this.ownsRecoveryRecord(stored)) throw new Error('Recovery record belongs to another request');
    // The second signature is kept beside the request, not in it: the request stays the allocation the record names, so
    // a client without dual control still reads the record and can replay the post by its idempotency key.
    const { signatureRequestId, ...request } = this.pendingRequest;
    sessionStorage.setItem(
      this.pendingRecoveryStorageKey,
      JSON.stringify({
        request,
        signature: this.pendingSignature,
        allocationId: this.pendingAllocationId,
        ...(signatureRequestId != null ? { secondSignature: { signatureRequestId } } : {})
      })
    );
  }

  private restorePendingRequest(): void {
    const scope = this.recoveryStorageKey;
    let stored: string | null = null;
    try {
      stored = sessionStorage.getItem(scope);
      if (!stored) return;
      const { request, signature, allocationId, secondSignature } = JSON.parse(stored);
      const { idempotencyKey, ...unsigned } = request;
      // The second signature is not part of the allocation the record names.
      delete unsigned.signatureRequestId;
      delete unsigned.signatureNumber;
      if (secondSignature?.signatureRequestId != null) request.signatureRequestId = secondSignature.signatureRequestId;
      if (
        String(request.officeId) !== String(this.authenticationService.getCredentials()?.officeId) ||
        typeof idempotencyKey !== 'string' ||
        !idempotencyKey ||
        JSON.stringify(unsigned) !== signature ||
        !this.operationTypes.includes(request.operationType) ||
        !Array.isArray(request.denominations) ||
        typeof request.currencyCode !== 'string' ||
        typeof request.businessDate !== 'string'
      )
        throw new Error('Invalid recovery record');
      this.pendingRequest = request;
      this.pendingRecoveryStorageKey = scope;
      this.pendingSignature = signature;
      this.pendingAllocationId = allocationId;
      this.postAttempted = true;
      this.createOutcomeUncertain = true;
      this.allocationForm.patchValue({ operationType: request.operationType, currencyCode: request.currencyCode });
      this.allocationForm.disable();
    } catch {
      this.recoveryWarning =
        stored === null ? extract('cashAllocation.recovery.storage') : extract('cashAllocation.recovery.invalid');
      if (stored !== null) this.unreadableRecoveryRecord = { key: scope, value: stored };
    }
  }

  private clearPendingRequest(): void {
    if (this.postAttempted && this.pendingRecoveryStorageKey) {
      try {
        const stored = sessionStorage.getItem(this.pendingRecoveryStorageKey);
        if (stored && this.ownsRecoveryRecord(stored)) sessionStorage.removeItem(this.pendingRecoveryStorageKey);
      } catch {
        /* Replaying a retained completed identity remains safe. */
      }
    }
    this.pendingRequest = undefined;
    this.pendingRecoveryStorageKey = undefined;
    this.pendingSignature = '';
    this.pendingAllocationId = undefined;
    this.postAttempted = false;
    this.createOutcomeUncertain = false;
  }

  private get totalUnits(): bigint {
    const precision = this.precision;
    return this.toUnits(this.total, precision);
  }

  private hasPermission(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return (
      permissions.includes('ALL_FUNCTIONS') ||
      (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ')) ||
      permissions.includes(permission)
    );
  }

  /** Shows a rejection beside the actions and keeps the alert, its guidance and Preview on screen together. */
  private revealRejection(): void {
    this.rejectedBeforePosting = true;
    afterNextRender(() => this.formActions()?.nativeElement.scrollIntoView({ block: 'nearest' }), {
      injector: this.injector
    });
  }

  /** Shows a rejection, naming the financial activity when Fineract reports which accounting mapping is missing. */
  private showError(error: unknown, fallback: string): void {
    this.accountingMapping = this.missingAccountingMapping(error) ?? '';
    this.errorMessage = this.accountingMapping
      ? extract('cashAllocation.errors.accountingMapping')
      : this.extractErrorMessage(error) || fallback;
  }

  /** The translation key of the unmapped financial activity, from `error.msg.financialActivityAccount.not.found`. */
  private missingAccountingMapping(error: unknown): string | undefined {
    const errors = (
      error as {
        error?: { errors?: Array<{ userMessageGlobalisationCode?: string; args?: Array<{ value?: unknown }> }> };
      }
    )?.error?.errors;
    if (!Array.isArray(errors)) return undefined;
    for (const item of errors) {
      if (item?.userMessageGlobalisationCode !== 'error.msg.financialActivityAccount.not.found') continue;
      const activity = Array.isArray(item.args) ? item.args[0]?.value : undefined;
      const key = ACCOUNTING_MAPPINGS.get(String(activity));
      if (key) return key;
    }
    return undefined;
  }

  /** The Fineract error codes of a failed call: the top-level one, then each error's. */
  private errorCodes(error: unknown): string[] {
    const response = error as {
      error?: { userMessageGlobalisationCode?: string; errors?: Array<{ userMessageGlobalisationCode?: string }> };
    };
    return [
      response?.error?.userMessageGlobalisationCode,
      ...(Array.isArray(response?.error?.errors)
        ? response.error.errors.map((item) => item?.userMessageGlobalisationCode)
        : [])
    ].filter((code): code is string => typeof code === 'string' && code !== '');
  }

  private extractErrorMessage(error: unknown): string {
    const response = error as {
      error?: {
        defaultUserMessage?: string;
        errors?: Array<{ defaultUserMessage?: string }>;
      };
    };
    const codes = this.errorCodes(error);
    const errors: Record<string, string> = {
      'drawer.already.opened': extract('cashAllocation.errors.alreadyOpened'),
      'drawer.closed': extract('cashAllocation.errors.drawerClosed'),
      'source.insufficient': extract('cashAllocation.errors.insufficientSource'),
      'source.not.head.cashier': extract('cashAllocation.errors.sourceCashier'),
      'currency.unsupported': extract('cashAllocation.errors.configuration'),
      'denomination.unsupported': extract('cashAllocation.errors.configuration'),
      'denomination.configuration.invalid': extract('cashAllocation.errors.configuration'),
      'cashier.invalid': extract('cashAllocation.errors.cashier'),
      'business.date.invalid': extract('cashAllocation.errors.businessDate'),
      'signature.required': extract('cashAllocation.errors.signatureRequired'),
      'signature.invalid': extract('cashAllocation.errors.signatureInvalid'),
      'signature.self': extract('cashAllocation.errors.signatureSelf'),
      'signature.scope': extract('cashAllocation.errors.signatureScope'),
      'signature.receiver.invalid': extract('cashAllocation.errors.signatureReceiver'),
      'signature.signer.invalid': extract('cashAllocation.errors.signatureSigner'),
      'signature.initiator.invalid': extract('cashAllocation.errors.signatureInitiator'),
      'signature.request.closed': extract('cashAllocation.errors.signatureClosed')
    };
    for (const code of codes) {
      if (code === 'error.msg.financialActivityAccount.not.found') return extract('cashAllocation.errors.accounting');
      const prefix = 'error.msg.base.teller.cash.allocation.';
      if (code?.startsWith(prefix) && errors[code.slice(prefix.length)]) return errors[code.slice(prefix.length)];
    }
    const messages = [
      ...(Array.isArray(response?.error?.errors) ? response.error.errors.map((item) => item?.defaultUserMessage) : []),
      response?.error?.defaultUserMessage
    ];
    // Retain actionable backend validation messages, but never developer details or SQL/stack traces.
    return (
      messages.find(
        (message) =>
          typeof message === 'string' &&
          message.trim() &&
          !/\b(?:SQL|SQLSTATE|SQLException|stack trace)\b|\b(?:SELECT .+ FROM|INSERT INTO|DELETE FROM|UPDATE .+ SET)\b|(?:java|org\.apache)\./i.test(
            message
          )
      ) ?? ''
    );
  }

  private quantityUnits(quantity: number | null): bigint {
    return Number.isSafeInteger(quantity) && quantity! >= 0 ? BigInt(quantity!) : 0n;
  }

  private toUnits(value: unknown, precision: number): bigint {
    const normalized = String(value ?? '0').trim();
    const match = normalized.match(/^(-?)(\d+)(?:\.(\d+))?$/);
    const fraction = (match?.[3] ?? '').replace(/0+$/, '');
    if (!Number.isInteger(precision) || precision < 0 || precision > 12 || !match || fraction.length > precision) {
      return 0n;
    }
    const scale = 10n ** BigInt(precision);
    const units = BigInt(match[2]) * scale + BigInt(fraction.padEnd(precision, '0') || '0');
    return match[1] ? -units : units;
  }

  private fromUnits(units: bigint, precision: number): string {
    if (precision === 0) {
      return String(units);
    }
    const negative = units < 0n;
    const absolute = negative ? -units : units;
    const scale = 10n ** BigInt(precision);
    const fraction = String(absolute % scale).padStart(precision, '0');
    return `${negative ? '-' : ''}${absolute / scale}.${fraction}`;
  }

  private createIdempotencyKey(): string {
    return (
      globalThis.crypto?.randomUUID?.() ?? `ca-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 15)}`
    );
  }
}
