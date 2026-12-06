import { useMemo, useState } from 'react';
import BangkokMap3D, {
  type FloorPlate as MapFloorPlate,
} from './components/BangkokMap3D';
import {
  FeasibilitySidebar,
  type ConceptOption,
  type DeveloperSummary,
  type PresetOption,
  type RuleCheckView,
  type ScenarioFit,
} from './components/FeasibilitySidebar';
import type { RuleProvenance } from './components/RuleProvenanceDrawer';
import {
  compileFeasibility,
  type BuildingType,
  type ConceptEvaluation,
  type FeasibilitySnapshot,
  type LngLat,
  type RuleEvaluation,
  type SiteLegalInputs,
} from './engine';
import {
  PRESET_PARCELS,
  SW38_PLACE_PRESET,
  type PresetParcel,
} from './data/presets';

/* -------------------------------------------------------------------------- */
/* Local site state                                                           */
/* -------------------------------------------------------------------------- */

interface SiteState {
  presetId: string;
  isCustomPlot: boolean;
  ring: LngLat[];
  frontage: number[];
  roadName: string;
  roadWidthM: number;
  /** True on a freshly drawn plot until the user states a ROW width. */
  roadWidthUnset: boolean;
  roadWidthVerified: boolean;
  cadastralVerified: boolean;
  roadContinuityVerified: boolean | null;
  fireCorridorWidthM: number | null;
  permeableFireSurface: boolean;
  applyFullFrontStrip12m: boolean;
  buildingType: BuildingType;
  /** Monotonic revision -> deterministic `evalId` counter. */
  revision: number;
}

function siteFromPreset(preset: PresetParcel, revision: number): SiteState {
  return {
    presetId: preset.id,
    ring: preset.ring.map((point): LngLat => [point[0], point[1]]),
    frontage: [...preset.frontageEdgeIndices],
    roadName: preset.roadName,
    roadWidthM: preset.defaultRoadWidthM,
    roadWidthUnset: false,
    roadWidthVerified: preset.roadWidthVerified,
    cadastralVerified: preset.cadastralVerified,
    roadContinuityVerified: null,
    fireCorridorWidthM: null,
    permeableFireSurface: true,
    applyFullFrontStrip12m: true,
    buildingType: 'condo',
    isCustomPlot: false,
    revision,
  };
}

function inputsFromSite(site: SiteState): SiteLegalInputs {
  return {
    parcelWgs84: site.ring,
    frontageEdgeIndices: site.frontage,
    roadName: site.roadName,
    roadWidthM: site.roadWidthM,
    roadWidthVerified: site.roadWidthVerified,
    roadContinuityVerified: site.roadContinuityVerified,
    fireCorridorWidthM: site.fireCorridorWidthM,
    cadastralVerified: site.cadastralVerified,
    permeableFireSurface: site.permeableFireSurface,
    applyFullFrontStrip12m: site.applyFullFrontStrip12m,
    buildingType: site.buildingType,
    zoneCode: 'ย.9',
    // Editing a preset's vertices makes it custom: the ย.9 assumption is no
    // longer verified, so R-USE-01 must degrade to INDETERMINATE.
    zoneVerified: !site.isCustomPlot && site.presetId !== 'custom',
  };
}

/* -------------------------------------------------------------------------- */
/* Compiler-output -> view-model mapping (no legal math here)                  */
/* -------------------------------------------------------------------------- */

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

type PlayKey = 'playA' | 'playB' | 'playC';

function playKeyForConceptId(conceptId: string): PlayKey {
  const id = conceptId.toLowerCase();
  if (id.includes('tower')) return 'playA';
  if (id.includes('low')) return 'playB';
  return 'playC';
}

function pickDefaultConcept(snapshot: FeasibilitySnapshot): string {
  const playA = snapshot.concepts.playA;
  const playB = snapshot.concepts.playB;
  const playC = snapshot.concepts.playC;

  // Prefer the highest-yield concept that genuinely fits the stated scenario
  // (never open on a scenario-blocked tower when fitting low-rise plays exist).
  const candidates = [playA, playB, playC].filter(
    (evaluation) =>
      evaluation.concept.viable &&
      evaluation.concept.floorCount > 0 &&
      evaluation.scenarioVerdict !== 'VIOLATED',
  );
  candidates.sort(
    (a, b) => b.concept.ledger.modeledFarAreaSqm - a.concept.ledger.modeledFarAreaSqm,
  );

  const best = candidates[0];
  if (best) return best.concept.id;
  return playB.concept.id;
}

function scenarioFitFor(evaluation: ConceptEvaluation): ScenarioFit {
  if (!evaluation.concept.viable || evaluation.concept.floorCount <= 0) return 'UNVIABLE';
  if (evaluation.scenarioVerdict === 'VIOLATED') return 'BLOCKED';
  if (evaluation.scenarioVerdict === 'INDETERMINATE') return 'CONDITIONAL';
  return evaluation.scenarioVerdict === 'SATISFIED' ? 'FITS' : 'CONDITIONAL';
}

function toConceptOption(
  evaluation: ConceptEvaluation,
  evidenceStatus: ConceptOption['evidenceStatus'],
  inputsPending: boolean,
): ConceptOption {
  return {
    id: evaluation.concept.id,
    name: evaluation.concept.name,
    strategyTag: evaluation.concept.strategyTag,
    floorCount: evaluation.concept.floorCount,
    heightM: evaluation.concept.totalHeightM,
    gfaSqm: evaluation.concept.ledger.modeledFarAreaSqm,
    verdict: evaluation.overallVerdict,
    scenarioFit: inputsPending ? 'PENDING' : scenarioFitFor(evaluation),
    evidenceStatus,
  };
}

function buildSummary(
  evaluation: ConceptEvaluation,
  siteEvidenceVerified: boolean,
): DeveloperSummary {
  const { concept, rules, overallVerdict } = evaluation;
  const ledger = concept.ledger;
  const violated = rules.filter((rule) => rule.verdict === 'VIOLATED');
  const indeterminate = rules.filter((rule) => rule.verdict === 'INDETERMINATE');
  const binding = rules.filter(
    (rule) => rule.bindingStatus === 'BINDING' || rule.bindingStatus === 'TIED_BINDING',
  );

  let headline: string;
  if (!concept.viable) {
    headline = `Not buildable: ${concept.unviableReason ?? 'no viable massing under the caps'}.`;
  } else if (overallVerdict === 'VIOLATED') {
    headline = `Deal risk: ${violated
      .slice(0, 2)
      .map((rule) => rule.name)
      .join(' · ')} violated.`;
  } else if (overallVerdict === 'INDETERMINATE') {
    headline = `Conditional: ${indeterminate
      .slice(0, 2)
      .map((rule) => rule.name)
      .join(' · ')} need primary-source confirmation.`;
  } else {
    headline = `Feasible: ${concept.floorCount} floors · ${numberFormat.format(
      ledger.modeledFarAreaSqm,
    )} m² GFA within all checked caps.`;
  }

  const summary: DeveloperSummary = {
    overallVerdict,
    headline,
    ledger: {
      plotAreaSqm: ledger.plotAreaSqm,
      plotAreaSqWah: ledger.plotAreaSqWah,
      statutoryBaseFar: evaluation.statutoryBaseFarRatio,
      achievedFar: evaluation.achievedFarRatio,
      modeledFarGfaSqm: ledger.modeledFarAreaSqm,
      sellableAreaSqm: ledger.estimatedSellableAreaSqm,
      sellableIsAssumption: true,
      openSpaceSqm: ledger.groundOpenSpaceSqm,
      openSpacePctOfPlot: ledger.groundOpenSpaceRatioPct,
      openSpacePctOfGfa: ledger.osrAgainstFarPct,
      groundCoveragePct: ledger.groundCoveragePct,
      openSpaceIsModeledResidual: !siteEvidenceVerified,
    },
  };

  const bindingLabel = binding
    .slice(0, 2)
    .map((rule) => rule.name)
    .join(' · ');
  if (bindingLabel.length > 0) summary.bindingConstraintLabel = bindingLabel;
  return summary;
}

function toRuleCheckView(rule: RuleEvaluation): RuleCheckView {
  const provenance: RuleProvenance = {
    ruleId: rule.id,
    instrument: rule.instrument,
    clause: rule.clause,
    evidenceStatus: rule.evidenceStatus,
    verdict: rule.verdict,
    bindingStatus: rule.bindingStatus,
    thaiExcerpt: rule.thaiExcerpt,
    englishGloss: rule.englishGloss,
    comparator: rule.comparatorText,
    actual: rule.actualValueText,
    required: rule.requiredValueText,
    explanation: rule.explanation,
    gazetteUrl: rule.url,
  };
  return {
    id: rule.id,
    label: rule.name,
    clause: rule.clause,
    verdict: rule.verdict,
    binding: rule.bindingStatus === 'BINDING' || rule.bindingStatus === 'TIED_BINDING',
    actual: rule.actualValueText,
    required: rule.requiredValueText,
    provenance,
  };
}

function toFloorPlates(evaluation: ConceptEvaluation): MapFloorPlate[] {
  return evaluation.concept.floors.map((floor) => ({
    floorIndex: floor.floorIndex,
    zBase: floor.zBase,
    floorHeight: floor.floorHeight,
    polygon: floor.polygon,
    kind: floor.kind,
  }));
}

/* -------------------------------------------------------------------------- */
/* App                                                                        */
/* -------------------------------------------------------------------------- */

export default function App() {
  const [site, setSite] = useState<SiteState>(() => siteFromPreset(SW38_PLACE_PRESET, 1));
  const [drawMode, setDrawMode] = useState(false);
  /** True after Draw Mode commits a brand-new ring, until the user dismisses it. */
  const [frontageNotice, setFrontageNotice] = useState(false);
  /** Bumped only on preset switches so the map recenters without remounting on edits. */
  const [mapRevision, setMapRevision] = useState(0);
  /** True when the current parcel interior crosses a mapped public road. */
  const [crossesPublicRoad, setCrossesPublicRoad] = useState(false);

  const inputs = useMemo<SiteLegalInputs>(() => inputsFromSite(site), [site]);
  /** A road-dependent model is only honest once frontage and ROW width exist. */
  const inputsPending = site.frontage.length === 0 || site.roadWidthUnset;

  const snapshot = useMemo(
    () => compileFeasibility(inputs, site.revision),
    [inputs, site.revision],
  );

  // Picked once on mount only. Later edits never silently jump the user's play;
  // preset switches/resets explicitly re-pick inside their handlers.
  const [activeConceptId, setActiveConceptId] = useState(() => pickDefaultConcept(snapshot));

  const activePlayKey = playKeyForConceptId(activeConceptId);
  const activeEvaluation = snapshot.concepts[activePlayKey];
  const activeEnvelope = snapshot.envelopes[activePlayKey];
  const scenarioFit = scenarioFitFor(activeEvaluation);
  const legalEvidenceStatus: ConceptOption['evidenceStatus'] =
    site.roadWidthVerified && site.cadastralVerified ? 'VERIFIED' : 'INDETERMINATE';

  const presetOptions = useMemo<PresetOption[]>(() => {
    const options: PresetOption[] = PRESET_PARCELS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      meta: `${preset.subzoneCode} · ${preset.defaultRoadWidthM.toFixed(1)} m`,
    }));
    if (site.presetId === 'custom') {
      options.push({
        id: 'custom',
        name: 'Custom plot (modeled under ย.9 assumption)',
        meta: 'Unverified geometry',
      });
    }
    return options;
  }, [site.presetId]);

  const conceptOptions = useMemo(
    () => [
      toConceptOption(snapshot.concepts.playA, legalEvidenceStatus, inputsPending),
      toConceptOption(snapshot.concepts.playB, legalEvidenceStatus, inputsPending),
      toConceptOption(snapshot.concepts.playC, legalEvidenceStatus, inputsPending),
    ],
    [snapshot, legalEvidenceStatus, inputsPending],
  );
  const summary = useMemo(
    () => buildSummary(activeEvaluation, legalEvidenceStatus === 'VERIFIED'),
    [activeEvaluation, legalEvidenceStatus],
  );
  const ruleViews = useMemo(
    () => activeEvaluation.rules.map(toRuleCheckView),
    [activeEvaluation],
  );
  const floorPlates = useMemo(
    () => (inputsPending ? [] : toFloorPlates(activeEvaluation)),
    [activeEvaluation, inputsPending],
  );
  const envelopeSlices = useMemo(
    () => (inputsPending ? [] : snapshot.envelopes[activePlayKey].slices),
    [snapshot, activePlayKey, inputsPending],
  );

  const fitAssumptions = useMemo(() => {
    if (inputsPending) return null;
    const mr33Applies = activeEvaluation.rules.some(
      (rule) =>
        (rule.id === 'MR33-ROAD-10' || rule.id === 'MR33-ROAD-18') &&
        rule.verdict !== 'NOT_APPLICABLE',
    );
    const hardstandRule = activeEvaluation.rules.find(
      (rule) => rule.id === 'MR69-FIRE-HARDSTAND',
    );
    const hardstandText = hardstandRule?.actualValueText.toLowerCase() ?? '';
    return {
      mr33Applies,
      fireAccessM: site.applyFullFrontStrip12m ? 12 : 6,
      mr69ResidualProxy:
        hardstandRule !== undefined &&
        hardstandRule.verdict !== 'NOT_APPLICABLE' &&
        (hardstandText.includes('residual') || hardstandText.includes('not supplied')),
    };
  }, [activeEvaluation, inputsPending, site.applyFullFrontStrip12m]);

  /* ----------------------------- Handlers -------------------------------- */

  const applyPreset = (preset: PresetParcel) => {
    const nextSite = siteFromPreset(preset, site.revision + 1);
    setDrawMode(false);
    setFrontageNotice(false);
    setCrossesPublicRoad(false);
    setActiveConceptId(
      pickDefaultConcept(compileFeasibility(inputsFromSite(nextSite), nextSite.revision)),
    );
    setSite(nextSite);
    setMapRevision((value) => value + 1);
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = PRESET_PARCELS.find((candidate) => candidate.id === presetId);
    if (preset) applyPreset(preset);
  };

  const handleResetParcel = () => {
    const preset =
      PRESET_PARCELS.find((candidate) => candidate.id === site.presetId) ?? SW38_PLACE_PRESET;
    applyPreset(preset);
  };

  const handleParcelChange = (ring: LngLat[], nextFrontageEdgeIndices?: number[]) => {
    if (drawMode) {
      setDrawMode(false);
      setFrontageNotice(true);
      setSite((previous) => ({
        ...previous,
        ring,
        frontage: [],
        roadName: '',
        roadWidthUnset: true,
        roadWidthVerified: false,
        cadastralVerified: false,
        roadContinuityVerified: null,
        fireCorridorWidthM: null,
        permeableFireSurface: true,
        applyFullFrontStrip12m: true,
        presetId: 'custom',
        isCustomPlot: true,
        revision: previous.revision + 1,
      }));
      return;
    }
    setSite((previous) => ({
      ...previous,
      ring,
      frontage:
        nextFrontageEdgeIndices !== undefined
          ? nextFrontageEdgeIndices.filter((index) => index < ring.length)
          : previous.frontage.filter((index) => index < ring.length),
      presetId: 'custom',
      revision: previous.revision + 1,
    }));
  };

  const handleToggleFrontageEdge = (edgeIndex: number) => {
    setFrontageNotice(false);
    setSite((previous) => {
      const exists = previous.frontage.includes(edgeIndex);
      const frontage = exists
        ? previous.frontage.filter((index) => index !== edgeIndex)
        : [...previous.frontage, edgeIndex].sort((a, b) => a - b);
      return {
        ...previous,
        frontage,
        presetId: 'custom',
        revision: previous.revision + 1,
      };
    });
  };

  const handleToggleDrawMode = () => setDrawMode((value) => !value);

  const handleBuildingTypeChange = (buildingType: BuildingType) => {
    setSite((previous) => ({
      ...previous,
      buildingType,
      revision: previous.revision + 1,
    }));
  };

  const handleRoadWidthChange = (roadWidthM: number) => {
    setSite((previous) => ({
      ...previous,
      roadWidthM,
      roadWidthUnset: false,
      // An interactive road-width assumption can never remain a verified ROW.
      roadWidthVerified: false,
      revision: previous.revision + 1,
    }));
  };

  const handleRoadWidthVerifiedChange = (roadWidthVerified: boolean) => {
    setSite((previous) => ({
      ...previous,
      roadWidthVerified,
      revision: previous.revision + 1,
    }));
  };

  const handlePermeableFireSurfaceChange = (permeableFireSurface: boolean) => {
    setSite((previous) => ({
      ...previous,
      permeableFireSurface,
      revision: previous.revision + 1,
    }));
  };

  const handleApplyFullFrontStrip12mChange = (applyFullFrontStrip12m: boolean) => {
    setSite((previous) => ({
      ...previous,
      applyFullFrontStrip12m,
      revision: previous.revision + 1,
    }));
  };

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-[#f0f2f5] lg:h-screen lg:flex-row lg:overflow-hidden">
      <div className="order-2 w-full bg-[#f0f2f5] lg:order-1 lg:h-full lg:w-[396px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-[#dddddd]">
        <FeasibilitySidebar
          presets={presetOptions}
          activePresetId={site.presetId}
          isCustomPlot={site.isCustomPlot || site.presetId === 'custom'}
          onSelectPreset={handleSelectPreset}
          drawMode={drawMode}
          onToggleDrawMode={handleToggleDrawMode}
          onResetParcel={handleResetParcel}
          buildingType={site.buildingType}
          onBuildingTypeChange={handleBuildingTypeChange}
          roadWidthM={site.roadWidthM}
          roadWidthUnset={site.roadWidthUnset}
          onRoadWidthChange={handleRoadWidthChange}
          roadWidthVerified={site.roadWidthVerified}
          onRoadWidthVerifiedChange={handleRoadWidthVerifiedChange}
          permeableFireSurface={site.permeableFireSurface}
          onPermeableFireSurfaceChange={handlePermeableFireSurfaceChange}
          applyFullFrontStrip12m={site.applyFullFrontStrip12m}
          onApplyFullFrontStrip12mChange={handleApplyFullFrontStrip12mChange}
          geometryInvalid={snapshot.geometryDiagnostic.selfIntersecting}
          roadOverlapWarning={
            site.isCustomPlot && crossesPublicRoad
              ? 'Parcel crosses a mapped public road — verify boundaries or drag vertices in Edit mode.'
              : undefined
          }
          inputsPending={inputsPending}
          frontageCount={site.frontage.length}
          fitAssumptions={fitAssumptions}
          geometryWarning={
            snapshot.geometryDiagnostic.selfIntersecting
              ? 'Invalid self-intersecting parcel — drag vertices to remove crossing edges'
              : snapshot.geometryDiagnostic.warnings[0]
          }
          unviableReason={
            activeEvaluation.concept.viable
              ? undefined
              : activeEvaluation.concept.unviableReason
          }
          summary={summary}
          concepts={conceptOptions}
          fittingConceptCount={inputsPending ? 0 : snapshot.fittingScenarioPlayIds.length}
          frontageNotice={frontageNotice}
          onDismissFrontageNotice={() => setFrontageNotice(false)}
          activeConceptId={activeConceptId}
          onSelectConcept={setActiveConceptId}
          rules={ruleViews}
          evalId={snapshot.evalId}
          activeLawLabel={snapshot.activePlanLabel}
        />
      </div>

      <div className="relative order-1 h-[44vh] min-h-[300px] w-full shrink-0 border-b border-[#dddddd] lg:order-2 lg:h-full lg:flex-1 lg:border-b-0">
        <BangkokMap3D
          key={`map-${mapRevision}`}
          center={snapshot.origin}
          origin={snapshot.origin}
          evalId={snapshot.evalId}
          parcelRing={site.ring}
          frontageEdgeIndices={site.frontage}
          drawMode={drawMode}
          envelopeSlices={envelopeSlices}
          floorPlates={floorPlates}
          modeledSetbacks={
            inputsPending || snapshot.geometryDiagnostic.selfIntersecting
              ? null
              : {
                  frontM: activeEnvelope.setbacks.frontM,
                  sideRearM: activeEnvelope.setbacks.sideRearM,
                }
          }
          activeConceptName={activeEvaluation.concept.name}
          {...(inputsPending
            ? {}
            : {
                activeConceptHeightM: activeEvaluation.concept.totalHeightM,
                activeConceptFloors: activeEvaluation.concept.floorCount,
              })}
          activeConceptStatus={inputsPending ? 'Pending' : scenarioFit}
          onParcelChange={handleParcelChange}
          onToggleFrontageEdge={handleToggleFrontageEdge}
          onRoadOverlapChange={setCrossesPublicRoad}
        />
      </div>
    </div>
  );
}
