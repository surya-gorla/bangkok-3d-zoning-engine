import { useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Droplets,
  Map as MapIcon,
  PencilRuler,
  RotateCcw,
  Ruler,
} from 'lucide-react';
import { BUILDING_TYPE_PARAMS } from '../engine';
import type { BindingStatus, Verdict } from '../engine/types';
import { RuleProvenanceDrawer, type RuleProvenance } from './RuleProvenanceDrawer';

/* -------------------------------------------------------------------------- */
/* Decoupled view-model contracts (the engine projects into these shapes)      */
/* -------------------------------------------------------------------------- */

export interface PresetOption {
  id: string;
  name: string;
  meta?: string;
}

export type ScenarioFit =
  | 'FITS'
  | 'CONDITIONAL'
  | 'BLOCKED'
  | 'UNVIABLE'
  | 'PENDING';

export interface ConceptOption {
  id: string;
  name: string;
  strategyTag: string;
  floorCount: number;
  heightM: number;
  gfaSqm: number;
  verdict: Verdict;
  /** Concrete geometry fit treating stated assumptions as facts. */
  scenarioFit: ScenarioFit;
  /** Legal evidence behind the inputs: verified, or still an assumption. */
  evidenceStatus: 'VERIFIED' | 'INDETERMINATE';
  /** Optional explicit test id; otherwise derived from the concept id. */
  testId?: string;
}

export interface AreaLedgerView {
  plotAreaSqm: number;
  plotAreaSqWah: number;
  statutoryBaseFar: number;
  achievedFar: number;
  modeledFarGfaSqm: number;
  sellableAreaSqm: number;
  /** True when the sellable figure rests on an efficiency assumption. */
  sellableIsAssumption?: boolean;
  openSpaceSqm: number;
  openSpacePctOfPlot: number;
  openSpacePctOfGfa: number | null;
  /** Ground plate as a share of plot area, when the engine supplies it. */
  groundCoveragePct?: number | undefined;
  /** True when open space is only a modeled ground residual, not yet qualified. */
  openSpaceIsModeledResidual?: boolean;
}

export interface DeveloperSummary {
  overallVerdict: Verdict;
  /** One-line deal-killer or binding-constraint callout. */
  headline: string;
  bindingConstraintLabel?: string;
  ledger: AreaLedgerView;
}

export interface FitAssumptions {
  /** MR 33 (height/area trigger) actually governs this concept. */
  mr33Applies: boolean;
  /** Clear fire-access width assumed from the front-strip setting. */
  fireAccessM: number;
  /** MR 69 hardstand was checked only as a residual-area proxy. */
  mr69ResidualProxy: boolean;
}

export interface RuleCheckView {
  id: string;
  label: string;
  clause?: string;
  verdict: Verdict;
  binding: boolean;
  actual: string;
  required: string;
  provenance: RuleProvenance;
}

export type BuildingType = 'condo' | 'apartment';

export interface SidebarProps {
  presets: PresetOption[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  /** True once the parcel is a custom drawn/edited plot. */
  isCustomPlot?: boolean;
  drawMode: boolean;
  onToggleDrawMode: () => void;
  onResetParcel: () => void;
  buildingType: BuildingType;
  onBuildingTypeChange: (buildingType: BuildingType) => void;
  roadWidthM: number;
  /** True on a fresh draw until the user states an assumed ROW width. */
  roadWidthUnset?: boolean;
  onRoadWidthChange: (roadWidthM: number) => void;
  /** Retained for backwards compatibility with existing callers. */
  roadWidthVerified?: boolean;
  /** Retained for backwards compatibility with existing callers. */
  onRoadWidthVerifiedChange?: (verified: boolean) => void;
  /** Preferred optional name for the road-width evidence handler. */
  onToggleRoadWidthVerified?: (verified: boolean) => void;
  permeableFireSurface: boolean;
  onPermeableFireSurfaceChange: (permeable: boolean) => void;
  applyFullFrontStrip12m: boolean;
  onApplyFullFrontStrip12mChange: (apply: boolean) => void;
  /** True when the parcel ring self-intersects (bowtie). */
  geometryInvalid?: boolean | undefined;
  /** True while frontage or ROW width is still missing. */
  inputsPending?: boolean;
  /** Number of edges currently marked as road frontage. */
  frontageCount?: number;
  /** Facts behind a FITS badge, derived from the active concept's rules. */
  fitAssumptions?: FitAssumptions | null;
  /** Human diagnostic shown when geometry is invalid. */
  geometryWarning?: string | undefined;
  /** Amber advisory when the parcel crosses a mapped public road. */
  roadOverlapWarning?: string | undefined;
  /** Why the active concept is not buildable (e.g. sliver parcel). */
  unviableReason?: string | undefined;
  summary: DeveloperSummary;
  concepts: ConceptOption[];
  /** Count of plays whose concrete scenario fits under the stated inputs. */
  fittingConceptCount: number;
  frontageNotice: boolean;
  onDismissFrontageNotice: () => void;
  activeConceptId: string;
  onSelectConcept: (conceptId: string) => void;
  rules: RuleCheckView[];
  evalId: string;
  /** Defaults to the B.E. 2556 active-plan stamp. */
  activeLawLabel?: string;
}

/* -------------------------------------------------------------------------- */
/* Presentation helpers                                                       */
/* -------------------------------------------------------------------------- */

const ROAD_WIDTH_THRESHOLDS: readonly number[] = [6, 6.5, 10, 12, 18, 20];

const verdictPill: Record<Verdict, string> = {
  SATISFIED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  VIOLATED: 'border-rose-200 bg-rose-50 text-rose-700',
  INDETERMINATE: 'border-amber-200 bg-amber-50 text-amber-700',
  NOT_APPLICABLE: 'border-[#dddddd] bg-[#f7f8fa] text-[#6a6a6a]',
};

const verdictLabel: Record<Verdict, string> = {
  SATISFIED: 'Satisfied',
  VIOLATED: 'Violated',
  INDETERMINATE: 'Indeterminate',
  NOT_APPLICABLE: 'N/A',
};

const bindingLabel: Record<BindingStatus, string> = {
  BINDING: 'Binding',
  TIED_BINDING: 'Tied binding',
  SLACK: 'Slack',
};

const fitLabel: Record<ScenarioFit, string> = {
  FITS: 'Fits',
  CONDITIONAL: 'Conditional',
  BLOCKED: 'Blocked',
  UNVIABLE: 'Unviable',
  PENDING: 'Pending',
};

const fitPill: Record<ScenarioFit, string> = {
  FITS: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  CONDITIONAL: 'border-amber-200 bg-amber-50 text-amber-700',
  BLOCKED: 'border-rose-200 bg-rose-50 text-rose-700',
  UNVIABLE: 'border-[#dddddd] bg-[#f7f8fa] text-[#6a6a6a]',
  PENDING: 'border-[#dddddd] bg-[#f7f8fa] text-[#6a6a6a]',
};

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const oneDecimalFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatSqm(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${numberFormat.format(value)} m²`;
}

function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${oneDecimalFormat.format(value)}%`;
}

function formatFar(value: number | null): string {
  return value === null || !Number.isFinite(value) ? '—' : `${oneDecimalFormat.format(value)}:1`;
}

function conceptTestId(concept: ConceptOption): string {
  if (concept.testId) return concept.testId;
  const id = concept.id.toLowerCase();
  if (id.includes('tower')) return 'concept-card-tower';
  if (id.includes('low')) return 'concept-card-lowrise';
  if (id.includes('courtyard')) return 'concept-card-courtyard';
  return `concept-card-${concept.id}`;
}

/** Clean human design names; never surface raw engine strategy slugs. */
function conceptDisplayName(concept: ConceptOption): string {
  const id = concept.id.toLowerCase();
  if (id.includes('tower')) return 'Tower (MR 33)';
  if (id.includes('low') && !id.includes('courtyard')) return '< 23 m Low-Rise';
  if (id.includes('courtyard') || id.includes('boutique')) return '5-Storey Boutique';
  return concept.name.replace(/^Play [A-C]\s*[—–-]\s*/, '');
}

/** Plain-language list: `a`, `b` and `c`. */
function joinAssumptions(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Exact assumption sentences behind a FITS badge, from the active rules. */
function fitAssumptionSentences(
  assumptions: FitAssumptions,
  roadWidthM: number,
  permeableFireSurface: boolean,
): string[] {
  const row = oneDecimalFormat.format(roadWidthM).replace(/\.0$/, '');
  const parts = [`${row} m public ROW`];
  if (assumptions.mr33Applies) {
    parts.push('continuity to a qualifying road');
    parts.push(`${assumptions.fireAccessM} m clear fire access`);
    if (permeableFireSurface) parts.push('permeable fire paving');
  } else if (permeableFireSurface) {
    parts.push('permeable open space');
  }
  const sentences = [`Assumes ${joinAssumptions(parts)}.`];
  if (assumptions.mr69ResidualProxy) {
    sentences.push('Fire and ambulance bays still need a layout. The model checks residual area.');
  }
  return sentences;
}

function VerdictTextPill({ verdict }: { verdict: Verdict }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${verdictPill[verdict]}`}
    >
      {verdictLabel[verdict]}
    </span>
  );
}

function FitBadge({ fit }: { fit: ScenarioFit }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${fitPill[fit]}`}
    >
      {fitLabel[fit]}
    </span>
  );
}

function SectionCard({
  title,
  trailing,
  children,
  collapsible = false,
  open = true,
  onToggle,
}: {
  title: string;
  trailing?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const headerClass =
    'flex items-center justify-between gap-2 border-b border-[#ebebeb] bg-[#e2e5ea] px-3 py-2 text-[12px] font-semibold text-[#222222]';
  return (
    <section className="overflow-hidden rounded-lg border border-black/[0.075] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_2px_6px_rgba(0,0,0,0.04)]">
      {collapsible ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className={`${headerClass} w-full text-left`}
        >
          <span className="truncate">{title}</span>
          <span className="flex shrink-0 items-center gap-2">
            {trailing}
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#6a6a6a] transition-transform ${open ? '' : '-rotate-90'}`}
              aria-hidden="true"
            />
          </span>
        </button>
      ) : (
        <div className={headerClass}>
          <span className="truncate">{title}</span>
          {trailing ? <span className="shrink-0">{trailing}</span> : null}
        </div>
      )}
      {open ? children : null}
    </section>
  );
}

function LedgerCell({
  label,
  value,
  secondary,
  caption,
  tag,
  wide = false,
  strong = false,
}: {
  label: string;
  value: string;
  secondary?: string | undefined;
  caption?: string | undefined;
  tag?: string | undefined;
  wide?: boolean;
  strong?: boolean;
}) {
  return (
    <div className={wide ? 'col-span-2 min-w-0' : 'min-w-0'}>
      <dt className="flex items-center gap-1 text-[10px] font-medium text-[#6a6a6a]">
        <span className="truncate">{label}</span>
        {tag ? (
          <span className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1 py-px text-[8px] font-semibold uppercase tracking-wide text-amber-700">
            {tag}
          </span>
        ) : null}
      </dt>
      <dd
        className={`mt-0.5 truncate tabular-nums ${
          strong
            ? 'text-[14px] font-semibold tracking-tight text-[#111111]'
            : 'text-[12px] font-semibold text-[#222222]'
        }`}
      >
        {value}
        {secondary ? (
          <span className="ml-1 text-[10px] font-normal text-[#929292]">{secondary}</span>
        ) : null}
      </dd>
      {caption ? (
        <p className="mt-0.5 text-[9px] leading-3 text-[#929292]">{caption}</p>
      ) : null}
    </div>
  );
}

function InlineToggle({
  testId,
  label,
  checked,
  onChange,
  icon,
}: {
  testId: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-2 py-2 text-left"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-[#3f3f3f]">
        {icon ? <span className="shrink-0 text-[#929292]">{icon}</span> : null}
        <span className="whitespace-normal leading-4">{label}</span>
      </span>
      <span
        className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full border px-0.5 transition ${
          checked ? 'border-[#0284c7] bg-[#0284c7]' : 'border-[#c6cbd2] bg-[#e2e5ea]'
        }`}
        aria-hidden="true"
      >
        <span
          className={`h-3 w-3 rounded-full bg-white shadow-sm transition ${
            checked ? 'translate-x-3' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Sidebar                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Developer / HNWI decision cockpit. Pure dumb projection: every legal number
 * arrives pre-computed in `summary`, `concepts` and `rules`.
 */
export function FeasibilitySidebar(props: SidebarProps) {
  const {
    presets,
    activePresetId,
    onSelectPreset,
    drawMode,
    onToggleDrawMode,
    onResetParcel,
    buildingType,
    onBuildingTypeChange,
    roadWidthM,
    roadWidthUnset = false,
    roadWidthVerified = false,
    onRoadWidthChange,
    isCustomPlot = false,
    inputsPending = false,
    frontageCount = 0,
    fitAssumptions = null,
    permeableFireSurface,
    onPermeableFireSurfaceChange,
    applyFullFrontStrip12m,
    onApplyFullFrontStrip12mChange,
    geometryInvalid = false,
    geometryWarning,
    roadOverlapWarning,
    unviableReason,
    summary,
    concepts,
    fittingConceptCount,
    frontageNotice,
    onDismissFrontageNotice,
    activeConceptId,
    onSelectConcept,
    rules,
    evalId,
  } = props;

  const [selectedRule, setSelectedRule] = useState<RuleProvenance | null>(null);
  const [siteOpen, setSiteOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 768px)').matches,
  );
  useEffect(() => {
    if (inputsPending) setSiteOpen(true);
  }, [inputsPending]);
  const { ledger } = summary;
  const params = BUILDING_TYPE_PARAMS[buildingType];
  const plotProvenanceCaption = isCustomPlot
    ? 'Map-drawn outline · Chanote unverified'
    : activePresetId === 'sw38-place'
      ? 'OSM compound outline · Chanote unverified'
      : 'Illustrative geometry';
  const ledgerSuppressed = geometryInvalid || inputsPending;
  const activeConcept = concepts.find((concept) => concept.id === activeConceptId);
  const assumptionSentences =
    !inputsPending && fitAssumptions && activeConcept?.scenarioFit === 'FITS'
      ? fitAssumptionSentences(fitAssumptions, roadWidthM, permeableFireSurface)
      : [];

  return (
    <aside className="flex h-full w-full flex-col overflow-hidden bg-[#f0f2f5] text-[#222222]">
      <header className="shrink-0 border-b border-[#dddddd] bg-white px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="truncate text-[13px] font-semibold tracking-tight text-[#222222]">
            {isCustomPlot ? 'Bangkok Zoning · ย.9 assumed' : 'Bangkok Zoning · ย.9'}
          </h1>
          <button
            type="button"
            onClick={onResetParcel}
            title="Reset parcel"
            aria-label="Reset parcel"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#dddddd] bg-white text-[#6a6a6a] transition hover:bg-[#f7f8fa] hover:text-[#222222]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2 flex items-center gap-1.5">
          <label htmlFor="preset-select" className="sr-only">
            Parcel preset
          </label>
          <select
            id="preset-select"
            data-testid="preset-select"
            value={activePresetId}
            onChange={(event) => onSelectPreset(event.target.value)}
            className="h-8 min-w-0 flex-1 rounded-md border border-[#dddddd] bg-white px-2 text-[11px] font-medium text-[#3f3f3f] outline-none transition focus:border-[#0284c7]"
          >
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
                {preset.meta ? ` · ${preset.meta}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="draw-plot-btn"
            onClick={onToggleDrawMode}
            aria-pressed={drawMode}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition ${
              drawMode
                ? 'border-[#0284c7] bg-[#0284c7] text-white'
                : 'border-[#dddddd] bg-white text-[#3f3f3f] hover:bg-[#f7f8fa]'
            }`}
          >
            <PencilRuler className="h-3 w-3" aria-hidden="true" />
            {drawMode ? 'Cancel drawing' : 'Draw plot'}
          </button>
        </div>
      </header>

      {frontageNotice ? (
        <div
          role="status"
          data-testid="frontage-notice"
          className="mx-3 mt-3 flex items-start justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[10px] leading-4 text-amber-900"
        >
          <p>
            Custom plot drawn — click a parcel edge on the map to mark road frontage.
            Road-dependent rules stay Indeterminate until selected.
          </p>
          <button
            type="button"
            onClick={onDismissFrontageNotice}
            className="shrink-0 rounded border border-amber-300 bg-white/70 px-1.5 py-0.5 text-[9px] font-semibold text-amber-900 transition hover:bg-white"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {/* 1 · Massing options & yield ---------------------------------- */}
        <SectionCard
          title="Massing Options & Yield"
          trailing={
            <span className="max-w-[62%] truncate rounded-full border border-[#dddddd] bg-[#f7f8fa] px-2 py-0.5 text-[9px] font-medium text-[#6a6a6a]">
              {inputsPending
                ? 'Awaiting frontage & ROW'
                : `${fittingConceptCount} of ${concepts.length} designs fit under stated inputs`}
            </span>
          }
        >
          {geometryInvalid ? (
            <div
              role="alert"
              data-testid="geometry-invalid-banner"
              className="border-b border-rose-200 bg-rose-50 px-3 py-2 text-[10px] leading-4 text-rose-800"
            >
              <p className="font-semibold">
                {geometryWarning ??
                  'Invalid self-intersecting parcel — drag vertices to remove crossing edges'}
              </p>
              <p className="mt-0.5">
                Area, FAR and yield claims are suppressed. Compliance is suspended until
                the parcel geometry is valid.
              </p>
            </div>
          ) : null}
          {!geometryInvalid && roadOverlapWarning ? (
            <div
              role="status"
              data-testid="road-overlap-warning"
              className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-900"
            >
              {roadOverlapWarning}
            </div>
          ) : null}
          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.72fr)_62px] items-center gap-1.5 border-b border-black/[0.055] bg-[#f7f8fa] px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[0.08em] text-[#929292]">
            <span>Concept</span>
            <span className="text-right">Floors · H</span>
            <span className="text-right">FAR m²</span>
            <span className="text-right">Status</span>
          </div>
          <div className="divide-y divide-black/[0.055]">
            {concepts.map((concept) => {
              const active = concept.id === activeConceptId;
              const yieldSuppressed = inputsPending || geometryInvalid;
              const blocked = concept.scenarioFit === 'BLOCKED';
              const numericTone = blocked ? 'text-[#8a9099]' : 'text-[#3f3f3f]';
              return (
                <button
                  key={concept.id}
                  type="button"
                  data-testid={conceptTestId(concept)}
                  aria-pressed={active}
                  onClick={() => onSelectConcept(concept.id)}
                  className={`grid w-full grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,0.72fr)_62px] items-center gap-1.5 border-l-2 px-2.5 py-2 text-left transition ${
                    active
                      ? 'border-[#0284c7] bg-[#f7f8fa]'
                      : 'border-transparent hover:bg-[#f7f8fa]'
                  }`}
                >
                  <span className="min-w-0 truncate text-[11px] font-semibold text-[#222222]">
                    {conceptDisplayName(concept)}
                  </span>
                  <span className={`truncate text-right text-[10px] tabular-nums ${numericTone}`}>
                    {yieldSuppressed
                      ? '—'
                      : `${concept.floorCount} · ${oneDecimalFormat.format(concept.heightM)} m`}
                  </span>
                  <span className={`truncate text-right text-[10px] tabular-nums ${numericTone}`}>
                    {yieldSuppressed ? '—' : numberFormat.format(concept.gfaSqm)}
                  </span>
                  <span className="flex justify-end">
                    <FitBadge fit={concept.scenarioFit} />
                  </span>
                </button>
              );
            })}
          </div>

          {!geometryInvalid && !inputsPending && unviableReason ? (
            <div
              data-testid="unviable-reason"
              className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-900"
            >
              Not buildable: {unviableReason}
            </div>
          ) : null}

          {assumptionSentences.length > 0 ? (
            <div
              data-testid="assumptions-behind-fits"
              className="space-y-0.5 border-y border-black/[0.055] bg-[#f7f8fa] px-3 py-2"
            >
              <p className="text-[11px] font-semibold text-[#3f3f3f]">
                Assumptions behind Fits
              </p>
              {assumptionSentences.map((sentence) => (
                <p key={sentence} className="text-[10px] leading-4 text-[#6a6a6a]">
                  {sentence}
                </p>
              ))}
            </div>
          ) : null}

          <dl
            className={`grid grid-cols-2 gap-x-3 gap-y-2 px-3 py-2.5 ${
              assumptionSentences.length > 0 ? '' : 'border-t border-black/[0.055]'
            }`}
          >
            <LedgerCell label="Zone Base FAR" value={formatFar(ledger.statutoryBaseFar)} />
            <LedgerCell
              label="Achieved FAR"
              value={ledgerSuppressed ? '—' : formatFar(ledger.achievedFar)}
            />
            <LedgerCell
              label="FAR-Counted Area"
              value={ledgerSuppressed ? '—' : formatSqm(ledger.modeledFarGfaSqm)}
              strong
            />
            <LedgerCell
              label="Est. Sellable"
              value={ledgerSuppressed ? '—' : formatSqm(ledger.sellableAreaSqm)}
              tag={ledger.sellableIsAssumption ? 'Assumption' : undefined}
              strong
            />
            <LedgerCell
              label="Modeled plot area"
              value={geometryInvalid ? '—' : formatSqm(ledger.plotAreaSqm)}
              secondary={
                geometryInvalid
                  ? undefined
                  : `${oneDecimalFormat.format(ledger.plotAreaSqWah)} sq.wah`
              }
              caption={plotProvenanceCaption}
            />
            <LedgerCell
              label={
                ledger.openSpaceIsModeledResidual
                  ? 'Modeled ground residual'
                  : 'Qualifying Open Space'
              }
              value={ledgerSuppressed ? '—' : formatSqm(ledger.openSpaceSqm)}
              secondary={
                ledgerSuppressed
                  ? undefined
                  : `${formatPct(ledger.openSpacePctOfPlot)} plot`
              }
              wide
            />
            <LedgerCell
              label="Ground coverage"
              value={ledgerSuppressed ? '—' : formatPct(ledger.groundCoveragePct)}
              caption="Ground plate ÷ plot area"
            />
            <LedgerCell label="Parking / EIA" value="Not assessed" />
          </dl>
        </SectionCard>

        {/* 2 · Site & road assumptions ---------------------------------- */}
        <SectionCard
          title="Site & Road Assumptions"
          collapsible
          open={siteOpen}
          onToggle={() => setSiteOpen((value) => !value)}
          trailing={
            <span className="rounded border border-[#dddddd] bg-white px-1.5 py-0.5 text-[9px] font-medium tabular-nums text-[#6a6a6a]">
              {roadWidthUnset
                ? 'ROW unset'
                : `${oneDecimalFormat.format(roadWidthM)} m · ${roadWidthVerified ? 'Verified' : 'Assumed'}`}
            </span>
          }
        >
          <div className="px-3 py-2.5">
            <div className="grid grid-cols-2 gap-0.5 rounded-md bg-[#e2e5ea] p-0.5">
              <button
                type="button"
                data-testid="building-type-condo"
                aria-pressed={buildingType === 'condo'}
                onClick={() => onBuildingTypeChange('condo')}
                className={`flex h-7 items-center justify-center gap-1 rounded text-[11px] font-semibold transition ${
                  buildingType === 'condo'
                    ? 'bg-white text-[#222222] shadow-sm'
                    : 'text-[#6a6a6a] hover:text-[#222222]'
                }`}
              >
                <Building2 className="h-3 w-3" aria-hidden="true" />
                Condo
              </button>
              <button
                type="button"
                data-testid="building-type-apartment"
                aria-pressed={buildingType === 'apartment'}
                onClick={() => onBuildingTypeChange('apartment')}
                className={`flex h-7 items-center justify-center gap-1 rounded text-[11px] font-semibold transition ${
                  buildingType === 'apartment'
                    ? 'bg-white text-[#222222] shadow-sm'
                    : 'text-[#6a6a6a] hover:text-[#222222]'
                }`}
              >
                <MapIcon className="h-3 w-3" aria-hidden="true" />
                Apartment
              </button>
            </div>
            <p className="mt-1.5 text-[10px] leading-4 text-[#6a6a6a]">
              Assumed floor-to-floor · Tower{' '}
              {oneDecimalFormat.format(params.towerFloorToFloorM)} m / low-rise{' '}
              {oneDecimalFormat.format(params.lowRiseFloorToFloorM)} m · Flat ground datum
            </p>

            {inputsPending ? (
              <div
                data-testid="pending-inputs"
                className="mt-2 space-y-1 rounded-md border border-[#e2e5ea] bg-[#f7f8fa] px-2 py-1.5"
              >
                {frontageCount === 0 ? (
                  <p className="flex items-start gap-1.5 text-[10px] font-medium leading-4 text-[#3f3f3f]">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0284c7]" />
                    Mark a road-facing edge on the map
                  </p>
                ) : null}
                {roadWidthUnset ? (
                  <p className="flex items-start gap-1.5 text-[10px] font-medium leading-4 text-[#3f3f3f]">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0284c7]" />
                    Set an assumed public ROW width
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-2 border-t border-black/[0.055] pt-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="road-width-slider"
                  className="text-[11px] font-medium text-[#3f3f3f]"
                >
                  Road ROW
                </label>
                <span className="flex items-center gap-1.5">
                  <span className="text-[12px] font-semibold tabular-nums text-[#222222]">
                    {roadWidthUnset ? 'Not set' : `${oneDecimalFormat.format(roadWidthM)} m`}
                  </span>
                  <span
                    className={`rounded border px-1 py-px text-[8px] font-semibold uppercase tracking-wide ${roadWidthUnset ? 'border-[#dddddd] bg-white text-[#6a6a6a]' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
                  >
                    {roadWidthUnset ? 'Unset' : 'Assumed'}
                  </span>
                </span>
              </div>
              <input
                id="road-width-slider"
                data-testid="road-width-slider"
                type="range"
                min={4}
                max={30}
                step={0.5}
                value={roadWidthM}
                onChange={(event) => onRoadWidthChange(Number(event.target.value))}
                className="mt-1 w-full"
                aria-valuemin={4}
                aria-valuemax={30}
                aria-valuenow={roadWidthM}
                aria-valuetext={
                  roadWidthUnset
                    ? 'Not set'
                    : `${oneDecimalFormat.format(roadWidthM)} metres`
                }
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                <p className="w-full text-[9px] font-medium uppercase tracking-[0.08em] text-[#929292]">
                  Test widths
                </p>
                {ROAD_WIDTH_THRESHOLDS.map((threshold) => {
                  const active =
                    !roadWidthUnset && Math.abs(threshold - roadWidthM) < 0.001;
                  return (
                    <button
                      key={threshold}
                      type="button"
                      data-testid={`road-width-pill-${String(threshold).replace('.', '-')}`}
                      onClick={() => onRoadWidthChange(threshold)}
                      className={`inline-flex min-h-[28px] items-center rounded-full border px-2.5 text-[11px] font-semibold tabular-nums transition ${
                        active
                          ? 'border-[#222222] bg-[#222222] text-white'
                          : 'border-[#dddddd] bg-white text-[#6a6a6a] hover:bg-[#f7f8fa]'
                      }`}
                    >
                      {threshold} m
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-1 border-t border-black/[0.055]">
              <InlineToggle
                testId="permeable-toggle"
                label="Permeable fire surface"
                checked={permeableFireSurface}
                onChange={onPermeableFireSurfaceChange}
                icon={<Droplets className="h-3 w-3" aria-hidden="true" />}
              />
            </div>
            <div className="border-t border-black/[0.055]">
              <InlineToggle
                testId="front-strip-toggle"
                label="BMA cl.52(6) 12 m front strip"
                checked={applyFullFrontStrip12m}
                onChange={onApplyFullFrontStrip12mChange}
                icon={<Ruler className="h-3 w-3" aria-hidden="true" />}
              />
              {!applyFullFrontStrip12m ? (
                <p className="pb-2 pl-5 text-[9px] leading-4 text-rose-700">
                  Testing 6 m front strip — violates BMA cl.52(6) for &gt; 3 storeys
                </p>
              ) : null}
            </div>
          </div>
        </SectionCard>

        {/* 3 · Compliance & surveyor due diligence ---------------------- */}
        <SectionCard
          title="Compliance & Surveyor Due Diligence"
          trailing={
            <span className="text-[9px] font-medium text-[#6a6a6a]">
              {geometryInvalid ? 'Suspended' : inputsPending ? 'Pending' : `${rules.length} rules`}
            </span>
          }
        >
          {inputsPending ? (
            <p className="px-3 py-2 text-[10px] leading-4 text-[#6a6a6a]">
              Mark road frontage on the map and choose an assumed ROW width to evaluate
              Bangkok ย.9 rules.
            </p>
          ) : geometryInvalid ? (
            <p
              data-testid="compliance-suspended"
              className="px-3 py-2 text-[10px] leading-4 text-[#6a6a6a]"
            >
              Compliance is suspended until the self-intersecting parcel geometry is fixed.
            </p>
          ) : (
            <>
          <div className="border-l-2 border-amber-400 bg-amber-50/60 px-3 py-2 text-[10px] leading-4 text-amber-900">
            Site evidence pending: verify continuous legal public ROW & DOL cadastral
            title — scenario fit uses stated inputs.
          </div>
          <ul className="divide-y divide-black/[0.055]">
            {rules.map((rule) => (
              <li key={rule.id}>
                <button
                  type="button"
                  data-testid={`rule-row-${rule.id}`}
                  onClick={() => setSelectedRule(rule.provenance)}
                  className="group flex w-full items-start gap-2 px-3 py-2 text-left transition hover:bg-[#f7f8fa]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-medium text-[#222222]">
                        {rule.label}
                      </span>
                      {rule.binding ? (
                        <span className="shrink-0 rounded border border-[#222222] bg-[#222222] px-1 py-px text-[8px] font-bold uppercase tracking-wide text-white">
                          Binding
                        </span>
                      ) : null}
                      <VerdictTextPill verdict={rule.verdict} />
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-x-1.5 text-[10px] tabular-nums text-[#6a6a6a]">
                      <span className="truncate">actual {rule.actual}</span>
                      <span className="text-[#c6cbd2]">/</span>
                      <span className="truncate">required {rule.required}</span>
                    </span>
                  </span>
                  <ChevronRight
                    className="mt-1 h-3 w-3 shrink-0 text-[#c6cbd2] transition group-hover:text-[#6a6a6a]"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
            </>
          )}
        </SectionCard>
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-[#dddddd] bg-white px-3 py-1.5 text-[11px] text-[#6a6a6a]">
        <span className="truncate">B.E. 2556 Active · Draft Excluded</span>
        <span data-testid="sidebar-eval-id" className="shrink-0 truncate tabular-nums">
          {evalId}
        </span>
      </footer>

      <RuleProvenanceDrawer
        open={selectedRule !== null}
        rule={selectedRule}
        onClose={() => setSelectedRule(null)}
      />
    </aside>
  );
}

export { bindingLabel };
