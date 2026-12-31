/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Injector,
  OnDestroy,
  OnInit,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  ValidationErrors,
  Validator
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, Subscription, catchError, forkJoin, of } from 'rxjs';
import { ActivitySummaryCardComponent } from '../activity-summary-card/activity-summary-card.component';
import { CatalogMetadata, IndustryClass } from '../economic-classification.models';
import { isCurrentCatalog } from '../economic-classification.utils';
import { IndustryCatalogService } from '../industry-catalog.service';
import { IndustryClassPickerDialogComponent } from '../industry-class-picker-dialog/industry-class-picker-dialog.component';

/**
 * What the control value holds: the internal class id (legal figure shareholdings, WEB-1572) or
 * the official six-digit SCIAN code (client economic activity writes, WEB-1571).
 */
export type IndustryClassValue = 'id' | 'code';

/**
 * A SCIAN class field: the "Choose activity" / "Change activity" button, the picker dialog and the
 * selected-activity card. As a form control its value is the class id or code (`valueType`).
 *
 * Errors it adds to its control: `industryClassUnavailable` (the stored class is inactive or of an
 * older catalog version) and `industryClassUnresolved` (the stored value could not be read).
 */
@Component({
  selector: 'mifosx-industry-class-field',
  templateUrl: './industry-class-field.component.html',
  styleUrl: './industry-class-field.component.scss',
  imports: [
    MatButton,
    FaIconComponent,
    TranslatePipe,
    ActivitySummaryCardComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => IndustryClassFieldComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => IndustryClassFieldComponent), multi: true }
  ]
})
export class IndustryClassFieldComponent implements ControlValueAccessor, Validator, OnInit, AfterViewInit, OnDestroy {
  private readonly catalog = inject(IndustryCatalogService);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private ngControl: NgControl | null = null;

  readonly valueType = input<IndustryClassValue>('id');
  /** Class id for use without a form control. */
  readonly industryClassId = input<number | null | undefined>(undefined);
  /** SCIAN code for use without a form control. */
  readonly industryClassCode = input<string | null | undefined>(undefined);
  /** A class the host already read, such as the saved activity; spares the lookup of its value. */
  readonly industryClass = input<IndustryClass | null | undefined>(undefined);
  /** Catalog metadata the host already read, such as from a template; spares the metadata read. */
  readonly catalogMetadata = input<CatalogMetadata | null | undefined>(undefined);
  readonly readonly = input(false);
  readonly showDerivedFields = input(true);
  /** Emits the chosen class with both its id and code, or null when the value is cleared. */
  readonly industryClassChange = output<IndustryClass | null>();

  readonly selected = signal<IndustryClass | null>(null);
  readonly metadata = signal<CatalogMetadata | null>(null);
  readonly disabled = signal(false);
  readonly resolving = signal(false);
  readonly unresolved = signal<string | null>(null);
  readonly unavailable = computed(() => {
    const selected = this.selected();
    if (!selected) return false;
    const metadata = this.metadata();
    return !selected.active || (!!metadata && !isCurrentCatalog(selected.catalog, metadata));
  });

  private resolution?: Subscription;
  /** The id or code last written or chosen, as text; null when the field is empty. */
  private writtenKey: string | null = null;
  private touched = signal(false);
  private onChange: (value: number | string | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    effect(() => {
      const known = this.industryClass();
      if (known === undefined) return;
      untracked(() => {
        if (this.matchesWritten(known)) this.adopt(known);
      });
    });
    effect(() => {
      const id = this.industryClassId();
      if (id !== undefined) untracked(() => this.resolve(id, 'id'));
    });
    effect(() => {
      const code = this.industryClassCode();
      if (code !== undefined) untracked(() => this.resolve(code, 'code'));
    });
  }

  ngOnInit(): void {
    this.ngControl = this.injector.get(NgControl, null, { self: true, optional: true });
  }

  /** The bound control exists from here on; refresh the error when the host marks it touched. */
  ngAfterViewInit(): void {
    this.ngControl?.control?.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.changeDetector.markForCheck());
  }

  ngOnDestroy(): void {
    this.resolution?.unsubscribe();
  }

  writeValue(value: number | string | null | undefined): void {
    this.resolve(value ?? null, this.valueType());
  }

  registerOnChange(fn: (value: number | string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  validate(): ValidationErrors | null {
    if (this.unresolved() !== null) return { industryClassUnresolved: true };
    if (this.unavailable()) return { industryClassUnavailable: true };
    return null;
  }

  /** The error to show under the card once the field was used or the value is unusable. */
  errorKey(): string | null {
    const errors = this.validate() ?? this.ngControl?.errors ?? null;
    if (!errors) return null;
    if (errors['industryClassUnresolved']) return 'errors.economicActivity.class.unresolved';
    if (errors['industryClassUnavailable']) return 'errors.economicActivity.class.inactive';
    const used = this.touched() || !!this.ngControl?.touched;
    if (errors['required'] && used) return 'errors.economicActivity.class.required';
    return null;
  }

  open(): void {
    if (this.readonly() || this.disabled()) return;
    IndustryClassPickerDialogComponent.open(this.dialog, this.breakpoints, { selected: this.selected() })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((chosen) => {
        this.touched.set(true);
        this.onTouched();
        if (chosen) this.choose(chosen);
      });
  }

  private choose(chosen: IndustryClass): void {
    this.writtenKey = this.keyOf(chosen, this.valueType());
    this.resolution?.unsubscribe();
    this.resolving.set(false);
    this.unresolved.set(null);
    this.selected.set(chosen);
    this.onChange(this.valueType() === 'id' ? chosen.id : chosen.code);
    this.industryClassChange.emit(chosen);
    this.onValidatorChange();
  }

  /** Whether a class the host passed fits the value: it matches it, or there is no value yet. */
  private matchesWritten(known: IndustryClass | null): boolean {
    const key = this.writtenKey;
    return key === null || (!!known && this.keyOf(known, this.valueType()) === key);
  }

  private keyOf(industryClass: IndustryClass, kind: IndustryClassValue): string {
    return String(kind === 'id' ? industryClass.id : industryClass.code);
  }

  /** Uses a class the host passed, when it matches the current value or there is none yet. */
  private adopt(known: IndustryClass | null): void {
    this.resolution?.unsubscribe();
    this.resolving.set(false);
    this.unresolved.set(null);
    this.selected.set(known);
    if (known) this.loadMetadata();
    this.onValidatorChange();
  }

  /** Reads a stored id (any imported version) or code (active version) to show its details. */
  private resolve(value: number | string | null, kind: IndustryClassValue): void {
    const key = value === null || value === '' ? null : String(value);
    this.writtenKey = key;
    // A read still running for an earlier value must not replace this one when it ends.
    this.resolution?.unsubscribe();
    this.unresolved.set(null);
    this.resolving.set(false);
    const current = this.selected();
    if (key !== null && current && String(kind === 'id' ? current.id : current.code) === key) {
      this.onValidatorChange();
      return;
    }
    const known = this.industryClass();
    if (key !== null && known && String(kind === 'id' ? known.id : known.code) === key) {
      this.adopt(known);
      return;
    }
    if (key === null) {
      this.selected.set(null);
      this.onValidatorChange();
      return;
    }
    this.resolving.set(true);
    this.resolution = forkJoin([
      kind === 'id' ? this.catalog.getClassById(Number(key)) : this.catalog.getClassByCode(key),
      this.metadataOnce()
    ]).subscribe({
      next: ([
        found,
        metadata
      ]) => {
        this.metadata.set(metadata);
        this.selected.set(found);
        this.resolving.set(false);
        this.onValidatorChange();
      },
      error: () => {
        this.selected.set(null);
        this.unresolved.set(key);
        this.resolving.set(false);
        this.onValidatorChange();
      }
    });
  }

  private loadMetadata(): void {
    if (this.metadata()) return;
    this.metadataOnce()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((metadata) => {
        this.metadata.set(metadata);
        this.onValidatorChange();
      });
  }

  /** The host's metadata when given, otherwise one read that never fails the caller. */
  private metadataOnce(): Observable<CatalogMetadata | null> {
    const given = this.catalogMetadata();
    return given ? of(given) : this.catalog.getMetadata().pipe(catchError(() => of(null)));
  }
}
