import { useEffect } from 'react';
import { ExternalLink, FileText, X } from 'lucide-react';
import type { BindingStatus, Verdict } from '../engine/types';

/** Complete primary-source provenance for one rule, as projected by the engine. */
export interface RuleProvenance {
  ruleId: string;
  instrument: string;
  clause: string;
  evidenceStatus: string;
  verdict: Verdict;
  bindingStatus: BindingStatus;
  thaiExcerpt: string;
  englishGloss: string;
  comparator: string;
  actual: string;
  required: string;
  explanation: string;
  gazetteUrl: string;
}

export interface RuleProvenanceDrawerProps {
  open: boolean;
  rule: RuleProvenance | null;
  onClose: () => void;
}

const verdictStyle: Record<Verdict, string> = {
  SATISFIED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  VIOLATED: 'border-rose-200 bg-rose-50 text-rose-700',
  INDETERMINATE: 'border-amber-200 bg-amber-50 text-amber-700',
  NOT_APPLICABLE: 'border-slate-200 bg-slate-50 text-slate-600',
};

const bindingStyle: Record<BindingStatus, string> = {
  BINDING: 'border-slate-900 bg-slate-900 text-white',
  TIED_BINDING: 'border-slate-300 bg-slate-100 text-slate-700',
  SLACK: 'border-slate-200 bg-white text-slate-500',
};

const verdictLabel: Record<Verdict, string> = {
  SATISFIED: 'Satisfied',
  VIOLATED: 'Violated',
  INDETERMINATE: 'Indeterminate',
  NOT_APPLICABLE: 'Not applicable',
};

function bindingLabel(status: BindingStatus): string {
  return status === 'TIED_BINDING' ? 'Tied binding' : status === 'BINDING' ? 'Binding' : 'Slack';
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
        {label}
      </dt>
      <dd className="mt-1 text-sm leading-6 text-slate-700">{children}</dd>
    </div>
  );
}

/**
 * Read-only slide-over showing a rule's Thai primary excerpt, English gloss,
 * comparator, actual vs required values and the Royal Gazette citation.
 */
export function RuleProvenanceDrawer({ open, rule, onClose }: RuleProvenanceDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !rule) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rule-provenance-title"
      data-testid="rule-provenance-drawer"
    >
      <div
        className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Primary-source provenance
            </p>
            <h2
              id="rule-provenance-title"
              className="mt-1 truncate text-lg font-semibold tracking-tight text-slate-900"
            >
              {rule.ruleId}
            </h2>
            <p className="mt-0.5 truncate text-sm text-slate-500">
              {rule.instrument} · {rule.clause}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="rule-drawer-close"
            aria-label="Close rule provenance"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-6 py-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${verdictStyle[rule.verdict]}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
            {verdictLabel[rule.verdict]}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${bindingStyle[rule.bindingStatus]}`}
          >
            {bindingLabel(rule.bindingStatus)}
          </span>
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            Evidence: {rule.evidenceStatus}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <section aria-labelledby="thai-excerpt-heading">
            <h3
              id="thai-excerpt-heading"
              className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400"
            >
              Thai primary excerpt
            </h3>
            <blockquote className="mt-2 rounded-r-lg border-l-4 border-amber-400 bg-amber-50/70 px-4 py-3 text-[15px] leading-7 text-slate-800">
              {rule.thaiExcerpt}
            </blockquote>
          </section>

          <section className="mt-6" aria-labelledby="english-gloss-heading">
            <h3
              id="english-gloss-heading"
              className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400"
            >
              English gloss
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">{rule.englishGloss}</p>
          </section>

          <section className="mt-6" aria-labelledby="comparator-heading">
            <h3
              id="comparator-heading"
              className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400"
            >
              Exact comparator
            </h3>
            <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
              {rule.comparator}
            </p>
          </section>

          <dl className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                Actual
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900" data-numeric>
                {rule.actual}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                Required
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900" data-numeric>
                {rule.required}
              </dd>
            </div>
          </dl>

          <section className="mt-6" aria-labelledby="explanation-heading">
            <h3
              id="explanation-heading"
              className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400"
            >
              Why this verdict
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">{rule.explanation}</p>
          </section>

          <div className="mt-6 border-t border-slate-100 pt-4">
            <Field label="Royal Gazette citation">
              <a
                href={rule.gazetteUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 font-medium text-emerald-700 underline decoration-emerald-300 underline-offset-4 transition hover:text-emerald-800"
              >
                Open primary source
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Field>
          </div>
        </div>

        <footer className="border-t border-slate-200 bg-slate-50 px-6 py-3 text-[11px] leading-5 text-slate-500">
          Assumptions never upgrade evidence quality. This panel is a projection of the
          headless rule evaluation.
        </footer>
      </div>
    </div>
  );
}
