import { AnimatePresence, motion } from 'motion/react';
import { Info, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CardInfoSpec, getBuilderCardInfo, getCardInfo } from '../lib/cardInfoCatalog';
import { FINPULSE_EASE } from '../lib/motion';
import { SafeCardConfig } from '../shared/types';

interface CardInfoButtonProps {
  info?: CardInfoSpec | null;
  infoKey?: string;
  title?: string;
  builderConfig?: SafeCardConfig;
  className?: string;
  iconClassName?: string;
}

export function CardInfoButton({
  info,
  infoKey,
  title,
  builderConfig,
  className = '',
  iconClassName = 'w-3.5 h-3.5',
}: CardInfoButtonProps) {
  const [open, setOpen] = useState(false);

  const resolved: CardInfoSpec | null =
    info ||
    (infoKey ? getCardInfo(infoKey) : null) ||
    (builderConfig?.source === 'builder'
      ? getBuilderCardInfo(title || 'Custom Card', builderConfig)
      : null) ||
    (title
      ? {
          title,
          summary: `Displays live metrics and breakdowns for "${title}" based on your recorded financial data.`,
        }
      : null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!resolved) return null;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        title={`Info about ${resolved.title}`}
        aria-label={`Info about ${resolved.title}`}
        className={`inline-flex items-center justify-center p-1 rounded-full text-slate-400 hover:text-emerald-600 dark:text-slate-500 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0 ${className}`}
      >
        <Info className={iconClassName} />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
                role="dialog"
                aria-modal="true"
                aria-label={`${resolved.title} information`}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.18, ease: FINPULSE_EASE }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md max-h-[85vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3.5 shadow-xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Info className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Card Information
                        </div>
                        <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white break-words">
                          {resolved.title}
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close card info"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {resolved.summary}
                  </p>

                  {resolved.howCalculated && (
                    <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        How It Works
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {resolved.howCalculated}
                      </p>
                    </div>
                  )}

                  {resolved.tip && (
                    <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 rounded-lg p-3 leading-relaxed">
                      <strong className="font-semibold">Tip: </strong>
                      {resolved.tip}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer"
                    >
                      Got it
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
