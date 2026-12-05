import { useState, type ReactNode } from 'react';
import {
  Building2,
  ChevronRight,
  Droplets,
  Layers3,
  Map as MapIcon,
  PencilRuler,
  RotateCcw,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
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

export type ScenarioFit = 'FITS' | 'BLOCKED' | 'UNVIABLE';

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
  statutoryFar: number | null;
  modeledFarGfaSqm: number;
  sellableAreaSqm: number;
  /** True when the sellable figure rests on an efficiency assumption. */
  sellableIsAssumption?: boolean;
  openSpaceSqm: number;
  openSpacePctOfPlot: number;
  openSpacePctOfGfa: number | null;
}

export interface DeveloperSummary {
  overallVerdict: Verdict;
  /** One-line deal-killer or binding-constraint callout. */
  headline: string;
  bindingConstraintLabel?: string;
  ledger: AreaLedgerView;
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
  drawMode: boolean;
  onToggleDrawMode: () => void;
  onResetParcel: () => void;
  buildingType: BuildingType;
  onBuildingTypeChange: (buildingType: BuildingType) => void;
  roadWidthM: number;
  onRoadWidthChange: (roadWidthM: number) => void;
  roadWidthVerified: boolean;
  onRoadWidthVerifiedChange: (verified: boolean) => void;
  permeableFireSurface: boolean;
  onPermeableFireSurfaceChange: (permeable: boolean) => void;
  applyFullFrontStrip12m: boolean;
  onApplyFullFrontStrip12mChange: (apply: boolean) => void;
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

const DEFAULT_ACTIVE_LAW =
  'Active Law: Bangkok Comprehensive Plan B.E. 2556 (4th Revision Draft Excluded)';

const ROAD_WIDTH_THRESHOLDS: readonly number[] = [6, 6.5, 10, 12, 18, 20];

const verdictBadge: Record<Verdict, string> = {
  SATISFIED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  VIOLATED: 'border-rose-200 bg-rose-50 text-rose-700',
  INDETERMINATE: 'border-amber-200 bg-amber-50 text-amber-700',
  NOT_APPLICABLE: 'border-slate-200 bg-slate-100 text-slate-600',
};

const verdictDot: Record<Verdict, string> = {
  SATISFIED: 'bg-emerald-500',
  VIOLATED: 'bg-rose-500',
  INDETERMINATE: 'bg-amber-500',
  NOT_APPLICABLE: 'bg-slate-400',
};

const verdictLabel: Record<Verdict, string> = {
  SATISFIED: 'Satisfied',
  VIOLATED: 'Violated',
  INDETERMINATE: 'Indeterminate',
  NOT_APPLICABLE: 'Not applicable',
};

const bindingLabel: Record<BindingStatus, string> = {
  BINDING: 'Binding',
  TIED_BINDING: 'Tied binding',
  SLACK: 'Slack',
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

function conceptTestId(concept: ConceptOption): string {
  if (concept.testId) return concept.testId;
  const id = concept.id.toLowerCase();
  if (id.includes('tower')) return 'concept-card-tower';
  if (id.includes('low')) return 'concept-card-lowrise';
  if (id.includes('courtyard')) return 'concept-card-courtyard';
  return `concept-card-${concept.id}`;
}

const scenarioFitLabel: Record<ScenarioFit, string> = {
  FITS: 'Fits scenario',
  BLOCKED: 'Blocked',
  UNVIABLE: 'Unviable',
};

const scenarioFitBadge: Record<ScenarioFit, string> = {
  FITS: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  BLOCKED: 'border-rose-200 bg-rose-50 text-rose-700',
  UNVIABLE: 'border-slate-200 bg-slate-100 text-slate-600',
};

function ScenarioFitBadge({ fit }: { fit: ScenarioFit }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${scenarioFitBadge[fit]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          fit === 'FITS' ? 'bg-emerald-500' : fit === 'BLOCKED' ? 'bg-rose-500' : 'bg-slate-400'
        }`}
        aria-hidden="true"
      />
      {scenarioFitLabel[fit]}
    </span>
  );
}

function EvidenceStatusBadge({ status }: { status: ConceptOption['evidenceStatus'] }) {
  const verified = status === 'VERIFIED';
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
        verified
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-amber-200 bg-amber-50 text-amber-700'
      }`}
    >
      <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
      {verified ? 'Verified' : 'Indeterminate'}
    </span>
  );
}

function VerdictBadge({ verdict, compact = false }: { verdict: Verdict; compact?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold ${verdictBadge[verdict]} ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${verdictDot[verdict]}`} aria-hidden="true" />
      {verdictLabel[verdict]}
    </span>
  );
}

function Section({
  title,
  eyebrow,
  action,
  children,
}: {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              {eyebrow}
            </p>
          ) : null}
          <h2 className="truncate text-[13px] font-semibold tracking-tight text-slate-900">
            {title}
          </h2>
        </div>
        {action}
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

function ToggleRow({
  testId,
  label,
  detail,
  checked,
  onChange,
  icon,
  tone = 'emerald',
}: {
  testId: string;
  label: string;
  detail: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon?: ReactNode;
  tone?: 'emerald' | 'amber' | 'slate';
}) {
  const activeTone =
    tone === 'amber'
      ? 'border-amber-200 bg-amber-50/70'
      : tone === 'slate'
        ? 'border-slate-200 bg-slate-50'
        : 'border-emerald-200 bg-emerald-50/60';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition hover:border-slate-300 ${
        checked ? activeTone : 'border-slate-200 bg-white'
      }`}
    >
      <span className="flex min-w-0 items-start gap-2.5">
        {icon ? <span className="mt-0.5 text-slate-500">{icon}</span> : null}
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-slate-900">{label}</span>
          <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{detail}</span>
        </span>
      </span>
      <span
        className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border px-0.5 transition ${
          checked ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300 bg-slate-200'
        }`}
        aria-hidden="true"
      >
        <span
          className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

function LedgerRow({
  label,
  value,
  secondary,
  tag,
}: {
  label: string;
  value: string;
  secondary?: string;
  tag?: string | undefined;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-2 last:border-b-0">
      <dt className="min-w-0 text-[11px] font-medium text-slate-500">
        {label}
        {tag ? (
          <span className="ml-1.5 rounded border border-amber-200 bg-amber-50 px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-amber-700">
            {tag}
          </span>
        ) : null}
      </dt>
      <dd className="shrink-0 text-right">
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">{value}</span>
        {secondary ? (
          <span className="ml-1.5 font-mono text-[10px] tabular-nums text-slate-400">
            {secondary}
          </span>
        ) : null}
      </dd>
    </div>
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
    onRoadWidthChange,
    roadWidthVerified,
    onRoadWidthVerifiedChange,
    permeableFireSurface,
    onPermeableFireSurfaceChange,
    applyFullFrontStrip12m,
    onApplyFullFrontStrip12mChange,
    summary,
    concepts,
    fittingConceptCount,
    frontageNotice,
    onDismissFrontageNotice,
    activeConceptId,
    onSelectConcept,
    rules,
    evalId,
    activeLawLabel = DEFAULT_ACTIVE_LAW,
  } = props;

  const [selectedRule, setSelectedRule] = useState<RuleProvenance | null>(null);
  const { ledger } = summary;

  return (
    <aside className="flex h-full w-full flex-col overflow-hidden border-r border-slate-200 bg-slate-50 text-slate-900">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
              <Layers3 className="h-3 w-3" aria-hidden="true" />
              BKK Zoning Engine
            </p>
            <h1 className="mt-1 text-[15px] font-semibold tracking-tight text-slate-900">
              Feasibility Cockpit
            </h1>
            <p className="mt-0.5 text-[10px] text-slate-400">
              ย.9 subzone · Primary-source rule projection
            </p>
          </div>
          <button
            type="button"
            onClick={onResetParcel}
            title="Reset parcel"
            aria-label="Reset parcel"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <label htmlFor="preset-select" className="sr-only">
            Parcel preset
          </label>
          <select
            id="preset-select"
            data-testid="preset-select"
            value={activePresetId}
            onChange={(event) => onSelectPreset(event.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-sm outline-none transition focus:border-emerald-500"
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
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              drawMode
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <PencilRuler className="h-3.5 w-3.5" aria-hidden="true" />
            {drawMode ? 'Drawing…' : 'Draw plot'}
          </button>
        </div>
      </header>

      {frontageNotice ? (
        <div
          role="status"
          data-testid="frontage-notice"
          className="mx-3 mt-3 flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-800"
        >
          <p>
            Custom plot drawn — click any parcel edge on the map to mark road frontage
            (road-dependent rules stay INDETERMINATE until selected).
          </p>
          <button
            type="button"
            onClick={onDismissFrontageNotice}
            className="shrink-0 rounded border border-amber-300 bg-white/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 transition hover:bg-white"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {/* Site & road live controls ------------------------------------- */}
        <Section
          title="Site & road"
          eyebrow="Live controls"
          action={<Ruler className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
        >
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Building type
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  data-testid="building-type-condo"
                  aria-pressed={buildingType === 'condo'}
                  onClick={() => onBuildingTypeChange('condo')}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition ${
                    buildingType === 'condo'
                      ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Condominium
                </button>
                <button
                  type="button"
                  data-testid="building-type-apartment"
                  aria-pressed={buildingType === 'apartment'}
                  onClick={() => onBuildingTypeChange('apartment')}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition ${
                    buildingType === 'apartment'
                      ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Serviced Apartment
                </button>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-slate-400">
                Both are Bangkok ย.9 collective residential (อาคารอยู่อาศัยรวม) under the same
                rules. The toggle changes floor-to-floor height, floor count, and net
                sellable / leasable yield.
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="road-width-slider" className="text-xs font-semibold text-slate-700">
                  Road right-of-way
                </label>
                <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                  {oneDecimalFormat.format(roadWidthM)} m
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
                aria-valuetext={`${oneDecimalFormat.format(roadWidthM)} metres`}
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {ROAD_WIDTH_THRESHOLDS.map((threshold) => {
                  const active = Math.abs(threshold - roadWidthM) < 0.001;
                  return (
                    <button
                      key={threshold}
                      type="button"
                      data-testid={`road-width-pill-${String(threshold).replace('.', '-')}`}
                      onClick={() => onRoadWidthChange(threshold)}
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums transition ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {threshold} m
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10px] leading-4 text-slate-400">
                Watch the envelope and rule states flip across the 10 m and 18 m statutory
                thresholds.
              </p>
            </div>

            <ToggleRow
              testId="row-verified-toggle"
              label={roadWidthVerified ? 'Verified legal ROW' : 'Unverified / estimated ROW'}
              detail={
                roadWidthVerified
                  ? 'Road width is confirmed from a primary source.'
                  : 'Assumption only — affected rules stay INDETERMINATE.'
              }
              checked={roadWidthVerified}
              onChange={onRoadWidthVerifiedChange}
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              tone={roadWidthVerified ? 'emerald' : 'amber'}
            />

            <ToggleRow
              testId="permeable-toggle"
              label={permeableFireSurface ? 'Permeable pavers' : 'Impermeable asphalt'}
              detail={
                permeableFireSurface
                  ? 'Permeable open space can qualify toward ย.9 open-space ratios.'
                  : 'Impermeable surface is excluded from the ย.9 50% permeable open-space test.'
              }
              checked={permeableFireSurface}
              onChange={onPermeableFireSurfaceChange}
              icon={<Droplets className="h-3.5 w-3.5" aria-hidden="true" />}
              tone={permeableFireSurface ? 'emerald' : 'amber'}
            />

            <ToggleRow
              testId="front-strip-toggle"
              label="12 m front strip"
              detail="BMA cl.52(6) front-strip setback, applied to the road frontage."
              checked={applyFullFrontStrip12m}
              onChange={onApplyFullFrontStrip12mChange}
              icon={<Ruler className="h-3.5 w-3.5" aria-hidden="true" />}
              tone="slate"
            />
          </div>
        </Section>

        {/* Developer summary -------------------------------------------- */}
        <Section
          title="Developer summary"
          eyebrow="3-question read-out"
          action={<VerdictBadge verdict={summary.overallVerdict} />}
        >
          <div
            className={`rounded-lg border px-3 py-2.5 ${verdictBadge[summary.overallVerdict]}`}
          >
            <p className="text-xs font-semibold leading-5">{summary.headline}</p>
            {summary.bindingConstraintLabel ? (
              <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.1em] opacity-80">
                Binding constraint · {summary.bindingConstraintLabel}
              </p>
            ) : null}
          </div>

          <dl className="mt-2">
            <LedgerRow
              label="Plot area"
              value={formatSqm(ledger.plotAreaSqm)}
              secondary={`${oneDecimalFormat.format(ledger.plotAreaSqWah)} sq.wah`}
            />
            <LedgerRow
              label="Statutory FAR"
              value={ledger.statutoryFar === null ? '—' : `${ledger.statutoryFar}:1`}
            />
            <LedgerRow label="Modeled FAR GFA" value={formatSqm(ledger.modeledFarGfaSqm)} />
            <LedgerRow
              label="Est. sellable / leasable"
              value={formatSqm(ledger.sellableAreaSqm)}
              tag={ledger.sellableIsAssumption ? 'Assumption' : undefined}
            />
            <LedgerRow
              label="Qualifying open space"
              value={formatSqm(ledger.openSpaceSqm)}
              secondary={`${formatPct(ledger.openSpacePctOfPlot)} plot · ${formatPct(
                ledger.openSpacePctOfGfa,
              )} GFA`}
            />
          </dl>
        </Section>

        {/* Concept plays ------------------------------------------------ */}
        <Section
          title="Concept plays"
          eyebrow="Massing options"
          action={<span className="font-mono text-[10px] text-slate-400">{concepts.length} plays</span>}
        >
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
            <Layers3 className="h-3 w-3 text-slate-400" aria-hidden="true" />
            {fittingConceptCount} of {concepts.length} designs fit under stated inputs
          </div>
          <div className="space-y-2">
            {concepts.map((concept, index) => {
              const active = concept.id === activeConceptId;
              return (
                <button
                  key={concept.id}
                  type="button"
                  data-testid={conceptTestId(concept)}
                  aria-pressed={active}
                  onClick={() => onSelectConcept(concept.id)}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    active
                      ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
                        <span className="rounded bg-emerald-100 px-1 py-px text-emerald-800">
                          Play {String.fromCharCode(65 + index)}
                        </span>
                      </p>
                      <p className="mt-1 truncate text-xs font-semibold text-slate-900">{concept.name}</p>
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-slate-400">
                        {concept.strategyTag}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <ScenarioFitBadge fit={concept.scenarioFit} />
                      <EvidenceStatusBadge status={concept.evidenceStatus} />
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2">
                    <div>
                      <p className="text-[9px] uppercase tracking-wide text-slate-400">Floors</p>
                      <p className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                        {concept.floorCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-wide text-slate-400">Height</p>
                      <p className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                        {oneDecimalFormat.format(concept.heightM)} m
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-wide text-slate-400">GFA</p>
                      <p className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                        {numberFormat.format(concept.gfaSqm)} m²
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Section>

        {/* Compliance checklist ---------------------------------------- */}
        <Section
          title="Compliance checklist"
          eyebrow="Pass / fail / indeterminate"
          action={
            <span className="font-mono text-[10px] text-slate-400">
              {rules.length} rules
            </span>
          }
        >
          <ul className="-mx-1 divide-y divide-slate-100">
            {rules.map((rule) => (
              <li key={rule.id}>
                <button
                  type="button"
                  data-testid={`rule-row-${rule.id}`}
                  onClick={() => setSelectedRule(rule.provenance)}
                  className="group flex w-full items-start gap-2 rounded-md px-1 py-2 text-left transition hover:bg-slate-50"
                >
                  <span className="mt-0.5 shrink-0">
                    <VerdictBadge verdict={rule.verdict} compact />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-slate-800">
                        {rule.label}
                      </span>
                      {rule.binding ? (
                        <span className="rounded border border-slate-900 bg-slate-900 px-1 py-px text-[8px] font-bold uppercase tracking-[0.12em] text-white">
                          Binding
                        </span>
                      ) : null}
                    </span>
                    {rule.clause ? (
                      <span className="mt-0.5 block truncate text-[9px] uppercase tracking-[0.1em] text-slate-400">
                        {rule.clause}
                      </span>
                    ) : null}
                    <span className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-[10px] tabular-nums text-slate-500">
                      <span>actual {rule.actual}</span>
                      <span className="text-slate-300">/</span>
                      <span>required {rule.required}</span>
                    </span>
                  </span>
                  <ChevronRight
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:text-slate-600"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-2.5">
        <p className="text-[9px] font-medium leading-4 text-slate-500">{activeLawLabel}</p>
        <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] text-slate-400">
          <span className="uppercase tracking-[0.12em]">evalId</span>
          <span data-testid="sidebar-eval-id" className="truncate text-slate-600">
            {evalId}
          </span>
        </p>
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
