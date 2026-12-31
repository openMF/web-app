/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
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
  untracked,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  ReactiveFormsModule,
  ValidationErrors,
  Validator
} from '@angular/forms';
import { MatAutocomplete, MatAutocompleteSelectedEvent, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { ErrorStateMatcher, MatOption } from '@angular/material/core';
import { MatError, MatFormField, MatHint, MatLabel, MatPrefix, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, Subscription, catchError, debounceTime, filter, forkJoin, map, of, switchMap, tap } from 'rxjs';
import {
  CatalogFailure,
  CatalogMetadata,
  CatalogRef,
  CatalogSearchResult,
  Occupation
} from '../economic-classification.models';
import {
  SEARCH_QUERY_LENGTH,
  SINCO_CODE_DIGITS,
  SearchQueryProblem,
  catalogFailure,
  highlightSegments,
  searchQueryProblem
} from '../economic-classification.utils';
import { OCCUPATION_SEARCH_LIMIT, OccupationService } from '../occupation.service';

interface SearchState {
  state: 'idle' | 'loading' | 'ready' | 'failed' | 'problem';
  query: string;
  result?: CatalogSearchResult<Occupation>;
  failure?: CatalogFailure;
  problem?: SearchQueryProblem;
}

const SEARCH_DEBOUNCE_MS = 200;

/**
 * Searchable SINCO occupation field. As a form control its value is the internal occupation id; a
 * stored id is resolved through the by-id endpoint, so the catalog is never preloaded.
 *
 * Errors it adds to its control: `occupationIncomplete` (text typed but nothing chosen),
 * `occupationUnavailable` (the stored occupation is inactive or of an older catalog version, so it
 * cannot be written again) and `occupationUnresolved` (the stored id could not be read).
 */
@Component({
  selector: 'mifosx-occupation-autocomplete',
  templateUrl: './occupation-autocomplete.component.html',
  styleUrl: './occupation-autocomplete.component.scss',
  imports: [
    ReactiveFormsModule,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatPrefix,
    MatSuffix,
    MatInput,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatOption,
    MatIconButton,
    FaIconComponent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => OccupationAutocompleteComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => OccupationAutocompleteComponent), multi: true }
  ]
})
export class OccupationAutocompleteComponent
  implements ControlValueAccessor, Validator, OnInit, AfterViewInit, OnDestroy
{
  private readonly occupations = inject(OccupationService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  /** Bound form control, if any, read after creation to avoid a dependency cycle with it. */
  private ngControl: NgControl | null = null;
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('occupationInput');

  /** Occupation id for use without a form control. */
  readonly occupationId = input<number | null | undefined>(undefined);
  /** An occupation the host already read, such as the saved one; spares the lookup of its id. */
  readonly occupation = input<Occupation | null | undefined>(undefined);
  /** Catalog metadata the host already read, such as from a template; spares the metadata read. */
  readonly catalogMetadata = input<CatalogMetadata | null | undefined>(undefined);
  readonly label = input('labels.economicActivity.occupation.label');
  readonly hint = input<string | null>(null);
  readonly readonly = input(false);
  readonly required = input(false);
  /** Emits the chosen occupation with its id, code and risk, or null when cleared. */
  readonly occupationChange = output<Occupation | null>();

  readonly queryLength = SEARCH_QUERY_LENGTH;
  readonly query = new FormControl<string | Occupation>('', { nonNullable: true });
  readonly selected = signal<Occupation | null>(null);
  readonly disabled = signal(false);
  readonly resolving = signal(false);
  readonly unresolvedId = signal<number | null>(null);
  readonly search = signal<SearchState>({ state: 'idle', query: '' });
  readonly results = computed(() => this.search().result?.items ?? []);
  /** The active catalog version, from the last search or metadata read. */
  private readonly currentCatalog = signal<CatalogRef | null>(null);
  readonly unavailable = computed(() => {
    const occupation = this.selected();
    return !!occupation && !this.isWritable(occupation);
  });
  readonly errorStateMatcher: ErrorStateMatcher = {
    isErrorState: () =>
      (!!this.ngControl?.invalid && !!(this.ngControl.touched || this.ngControl.dirty)) ||
      this.unresolvedId() !== null ||
      this.unavailable()
  };

  private resolution?: Subscription;
  private onChange: (value: number | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    effect(() => {
      const id = this.occupationId();
      if (id !== undefined) untracked(() => this.writeValue(id));
    });
    this.query.valueChanges
      .pipe(
        filter((value): value is string => typeof value === 'string'),
        tap((text) => {
          const chosen = this.selected();
          if (chosen && text !== chosen.name) this.choose(null);
          if (!text.trim()) this.search.set({ state: 'idle', query: '' });
          this.revalidate();
        }),
        debounceTime(SEARCH_DEBOUNCE_MS),
        switchMap((text) => this.runSearch(text)),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.search.set(state));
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

  validate(): ValidationErrors | null {
    if (this.unresolvedId() !== null) return { occupationUnresolved: true };
    if (this.unavailable()) return { occupationUnavailable: true };
    const text = this.query.value;
    if (!this.selected() && typeof text === 'string' && text.trim()) return { occupationIncomplete: true };
    return null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }

  /** The error to show under the field, most specific first. */
  errorKey(): string | null {
    const errors = this.validate() ?? this.ngControl?.errors ?? null;
    if (!errors) return null;
    if (errors['occupationUnresolved']) return 'errors.economicActivity.occupation.unresolved';
    if (errors['occupationUnavailable']) return 'errors.economicActivity.occupation.inactive';
    if (errors['occupationIncomplete']) return 'errors.economicActivity.occupation.incomplete';
    if (errors['required']) return 'errors.economicActivity.occupation.required';
    return null;
  }

  writeValue(value: number | null | undefined): void {
    const id = value == null || (value as unknown) === '' ? null : Number(value);
    // A read still running for an earlier value must not replace this one when it ends.
    this.resolution?.unsubscribe();
    this.unresolvedId.set(null);
    this.resolving.set(false);
    if (id !== null && this.selected()?.id === id) {
      this.revalidate();
      return;
    }
    if (id === null) {
      this.selected.set(null);
      this.query.setValue('', { emitEvent: false });
      this.revalidate();
      return;
    }
    this.resolving.set(true);
    const known = this.occupation();
    const given = this.catalogMetadata();
    this.resolution = forkJoin([
      known?.id === id ? of(known) : this.occupations.getById(id),
      given ? of(given) : this.occupations.getMetadata().pipe(catchError(() => of(null)))
    ]).subscribe({
      next: ([
        occupation,
        metadata
      ]) => {
        if (metadata?.activeVersion) this.currentCatalog.set({ code: metadata.code, version: metadata.activeVersion });
        this.selected.set(occupation);
        this.query.setValue(occupation, { emitEvent: false });
        this.resolving.set(false);
        this.revalidate();
      },
      error: () => {
        this.selected.set(null);
        this.query.setValue('', { emitEvent: false });
        this.unresolvedId.set(id);
        this.resolving.set(false);
        this.revalidate();
      }
    });
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
    if (disabled) this.query.disable({ emitEvent: false });
    else this.query.enable({ emitEvent: false });
  }

  onSelected(event: MatAutocompleteSelectedEvent): void {
    const occupation = event.option.value as Occupation;
    if (occupation && this.isWritable(occupation)) this.choose(occupation);
  }

  clear(): void {
    this.query.setValue('', { emitEvent: false });
    this.search.set({ state: 'idle', query: '' });
    this.unresolvedId.set(null);
    this.choose(null);
    this.onTouched();
    this.input()?.nativeElement.focus();
  }

  onBlur(): void {
    this.onTouched();
  }

  /** Text shown in the input for an occupation or for typed text. */
  readonly display = (value: string | Occupation | null): string =>
    typeof value === 'string' ? value : (value?.name ?? '');

  highlight(text: string, code = false) {
    return highlightSegments(text, this.search().query, code);
  }

  /** New writes accept only active occupations of the active version. */
  isWritable(occupation: Occupation): boolean {
    const catalog = this.currentCatalog();
    return (
      occupation.active &&
      (!catalog || (occupation.catalog?.code === catalog.code && occupation.catalog?.version === catalog.version))
    );
  }

  private choose(occupation: Occupation | null): void {
    this.resolution?.unsubscribe();
    this.resolving.set(false);
    this.unresolvedId.set(null);
    this.selected.set(occupation);
    this.onChange(occupation?.id ?? null);
    this.occupationChange.emit(occupation);
    this.revalidate();
  }

  private runSearch(text: string): Observable<SearchState> {
    const query = text.trim();
    if (!query) return of({ state: 'idle', query });
    const problem = searchQueryProblem(query, SINCO_CODE_DIGITS);
    if (problem) return of({ state: 'problem', query, problem });
    this.search.set({ state: 'loading', query });
    return this.occupations.search(query, OCCUPATION_SEARCH_LIMIT).pipe(
      tap((result) => this.currentCatalog.set(result.catalog)),
      map((result): SearchState => ({ state: 'ready', query, result })),
      catchError((error) => of<SearchState>({ state: 'failed', query, failure: catalogFailure(error) }))
    );
  }

  private revalidate(): void {
    this.onValidatorChange();
  }
}
