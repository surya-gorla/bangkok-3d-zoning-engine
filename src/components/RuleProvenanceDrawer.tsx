import { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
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
  NOT_APPLICABLE: 'border-[#dddddd] bg-[#f7f8fa] text-[#6a6a6a]',
};

const bindingStyle: Record<BindingStatus, string> = {
  BINDING: 'border-[#222222] bg-[#222222] text-white',
  TIED_BINDING: 'border-[#dddddd] bg-[#e2e5ea] text-[#3f3f3f]',
  SLACK: 'border-[#dddddd] bg-white text-[#6a6a6a]',
};

function bindingLabel(status: BindingStatus): string {
  return status === 'TIED_BINDING' ? 'Tied binding' : status === 'BINDING' ? 'Binding' : 'Slack';
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#929292]">
      {children}
    </h3>
  );
}

/**
 * Read-only slide-over showing a rule's Thai primary excerpt, English gloss,
 * comparator, actual vs required values and the Royal Gazette citation.
 */
export function RuleProvenanceDrawer({ open, rule, onClose }: RuleProvenanceDrawerProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusableSelector =
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(focusableSelector),
      ).filter((element) => element.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    closeButtonRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  if (!open || !rule) return null;

  const clauseEvidence = rule.evidenceStatus === 'VERIFIED' ? 'VERIFIED' : 'INDETERMINATE';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rule-provenance-title"
      data-testid="rule-provenance-drawer"
    >
      <div
        className="absolute inset-0 bg-black/25"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[#dddddd] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.12)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-[#dddddd] bg-[#f7f8fa] px-4 py-3">
          <div className="min-w-0">
            <h2
              id="rule-provenance-title"
              className="truncate text-[14px] font-semibold tracking-tight text-[#222222]"
            >
              {rule.ruleId}
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-[#6a6a6a]">
              {rule.instrument} · {rule.clause}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            data-testid="rule-drawer-close"
            aria-label="Close rule provenance"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#dddddd] bg-white text-[#6a6a6a] transition hover:bg-[#f0f2f5] hover:text-[#222222]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#ebebeb] bg-white px-4 py-2">
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${verdictStyle[rule.verdict]}`}
          >
            Verdict: {rule.verdict}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${bindingStyle[rule.bindingStatus]}`}
          >
            {bindingLabel(rule.bindingStatus)}
          </span>
          <span
            data-testid="rule-clause-evidence"
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
              clauseEvidence === 'VERIFIED'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            Clause: {clauseEvidence}
          </span>
          <span
            data-testid="site-fact-evidence"
            className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700"
          >
            Site Fact: INDETERMINATE
          </span>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <section aria-labelledby="thai-excerpt-heading">
            <div id="thai-excerpt-heading">
              <SectionLabel>Thai primary excerpt</SectionLabel>
            </div>
            <blockquote className="mt-1.5 rounded-md border border-[#ebebeb] border-l-2 border-l-amber-400 bg-[#f7f8fa] px-3 py-2.5 text-[13px] leading-6 text-[#222222]">
              {rule.thaiExcerpt}
            </blockquote>
          </section>

          <section aria-labelledby="english-gloss-heading">
            <div id="english-gloss-heading">
              <SectionLabel>English gloss</SectionLabel>
            </div>
            <p className="mt-1.5 text-[12px] leading-5 text-[#3f3f3f]">{rule.englishGloss}</p>
          </section>

          <section aria-labelledby="comparator-heading">
            <div id="comparator-heading">
              <SectionLabel>Exact comparator</SectionLabel>
            </div>
            <p className="mt-1.5 rounded-md border border-[#ebebeb] bg-[#f7f8fa] px-2.5 py-1.5 font-mono text-[11px] text-[#3f3f3f]">
              {rule.comparator}
            </p>
          </section>

          <dl className="grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-md border border-[#dddddd] bg-white p-2.5">
              <dt className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#929292]">
                Actual
              </dt>
              <dd
                className="mt-0.5 break-words whitespace-normal font-mono text-[12px] font-semibold text-[#222222]"
                data-numeric
              >
                {rule.actual.includes('; ') ? (
                  <ul className="space-y-1">
                    {rule.actual
                      .split('; ')
                      .map((part) => part.trim())
                      .filter((part) => part.length > 0)
                      .map((part, index) => (
                        <li key={`${index}-${part}`} className="break-words whitespace-normal">
                          {part}
                        </li>
                      ))}
                  </ul>
                ) : (
                  rule.actual
                )}
              </dd>
            </div>
            <div className="min-w-0 rounded-md border border-[#dddddd] bg-white p-2.5">
              <dt className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#929292]">
                Required
              </dt>
              <dd
                className="mt-0.5 break-words whitespace-normal font-mono text-[12px] font-semibold text-[#222222]"
                data-numeric
              >
                {rule.required}
              </dd>
            </div>
          </dl>

          <section aria-labelledby="explanation-heading">
            <div id="explanation-heading">
              <SectionLabel>Why this verdict</SectionLabel>
            </div>
            <p className="mt-1.5 text-[12px] leading-5 text-[#3f3f3f]">{rule.explanation}</p>
          </section>

          <div className="border-t border-[#ebebeb] pt-3">
            <SectionLabel>Royal Gazette citation</SectionLabel>
            <a
              href={rule.gazetteUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-[#0284c7] underline decoration-[#9bc9e5] underline-offset-2 transition hover:text-[#0369a1]"
            >
              Open primary source
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        <footer className="border-t border-[#dddddd] bg-white px-4 py-2 text-[10px] leading-4 text-[#6a6a6a]">
          Assumptions never upgrade evidence quality. This panel projects the headless
          rule evaluation.
        </footer>
      </div>
    </div>
  );
}
