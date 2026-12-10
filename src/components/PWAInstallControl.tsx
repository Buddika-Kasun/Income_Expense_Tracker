import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  Laptop,
  Share,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { FINPULSE_EASE } from '../lib/motion';
import { usePWAInstall } from '../lib/usePWAInstall';
import { useConfirm } from './ConfirmDialog';

export type PWAModalMode = 'install' | 'uninstall';

interface PWAAppModalProps {
  open: boolean;
  initialMode: PWAModalMode;
  onClose: () => void;
  pwa: ReturnType<typeof usePWAInstall>;
}

export function PWAAppModal({
  open,
  initialMode,
  onClose,
  pwa,
}: PWAAppModalProps) {
  const [mode, setMode] = useState<PWAModalMode>(initialMode);
  const [installing, setInstalling] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const confirm = useConfirm();

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setStatusMessage(null);
      pwa.refreshOfflineStatus();
    }
  }, [open, initialMode, pwa.refreshOfflineStatus]);

  const activeMode = mode;

  const handleInstallClick = async () => {
    if (installing) return;
    setInstalling(true);
    setStatusMessage(null);
    try {
      const outcome = await pwa.install();
      if (outcome === 'accepted') {
        setStatusMessage(
          'FinPulse has been added to your device! You can launch it directly from your desktop or home screen.',
        );
      } else if (outcome === 'dismissed') {
        setStatusMessage(
          'Installation prompt was dismissed. You can install anytime from this menu.',
        );
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleUninstallCache = async () => {
    const ok = await confirm({
      title: 'Uninstall Offline App & Clear Cache?',
      description:
        'This unregisters the FinPulse offline service worker and clears cached app files on this browser. Your cloud financial data remains safely stored in your account.',
      confirmText: 'Clear App Cache',
    });
    if (!ok) return;
    setUninstalling(true);
    setStatusMessage(null);
    try {
      const { unregisteredCount, clearedCaches } =
        await pwa.uninstallOfflineApp();
      setStatusMessage(
        `Offline app removed (${unregisteredCount} service worker${unregisteredCount === 1 ? '' : 's'} unregistered, ${clearedCaches} cache${clearedCaches === 1 ? '' : 's'} cleared). Follow the browser step above to delete the home-screen or desktop icon if still present.`,
      );
    } finally {
      setUninstalling(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  FinPulse Desktop &amp; Mobile App
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {pwa.isInstalled
                    ? 'Currently running as an installed standalone app.'
                    : 'Create an app shortcut for quick launch on desktop or mobile.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close app manager"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('install');
                  setStatusMessage(null);
                }}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeMode === 'install'
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install App</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('uninstall');
                  setStatusMessage(null);
                }}
                className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeMode === 'uninstall'
                    ? 'bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Uninstall App</span>
              </button>
            </div>

            {activeMode === 'install' ? (
              <div className="space-y-3">
                {pwa.isInstalled ? (
                  <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>
                      FinPulse is already installed and running in app mode.
                    </span>
                  </div>
                ) : pwa.isInstallable ? (
                  <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-3">
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      One click creates a FinPulse shortcut with its own window
                      on your {pwa.isMobile ? 'home screen' : 'desktop & app launcher'}.
                    </p>
                    <button
                      type="button"
                      disabled={installing}
                      onClick={handleInstallClick}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {installing
                          ? 'Opening Prompt...'
                          : 'Install FinPulse Now'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                    {pwa.isInIframe && (
                      <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200">
                        You are viewing FinPulse inside an embedded frame. Open
                        the direct app URL in a browser tab to enable the
                        one-click Install button.
                      </div>
                    )}

                    {pwa.isIOS ? (
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-2">
                        <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                          <Share className="w-3.5 h-3.5 text-emerald-500" />
                          <span>iPhone / iPad (Safari)</span>
                        </div>
                        <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                          <li>
                            Tap the <strong>Share</strong> icon in Safari&apos;s
                            toolbar.
                          </li>
                          <li>
                            Scroll down and tap{' '}
                            <strong>Add to Home Screen</strong>.
                          </li>
                          <li>
                            Tap <strong>Add</strong> to create your FinPulse
                            icon.
                          </li>
                        </ol>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-1.5">
                          <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                            <Laptop className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Desktop (Chrome / Edge)</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                            Click the <strong>Install</strong> icon in the
                            address bar, or open browser menu{' '}
                            <strong>⋮ → Cast, save, and share → Install FinPulse</strong>.
                          </p>
                        </div>
                        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-1.5">
                          <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                            <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Android (Chrome)</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                            Tap the browser menu <strong>⋮ → Add to home screen</strong>{' '}
                            (or <strong>Install app</strong>).
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-2 text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Remove Shortcut Icon from Your Device
                  </div>
                  {pwa.isIOS ? (
                    <p className="leading-relaxed">
                      Touch and hold the <strong>FinPulse</strong> icon on your
                      Home Screen, then tap <strong>Delete Bookmark / Remove App</strong>.
                    </p>
                  ) : pwa.isMobile ? (
                    <p className="leading-relaxed">
                      Long-press the <strong>FinPulse</strong> icon on your
                      Android Home Screen or app drawer, then drag to{' '}
                      <strong>Uninstall</strong> or tap <strong>App info → Uninstall</strong>.
                    </p>
                  ) : (
                    <p className="leading-relaxed">
                      In the installed FinPulse window, click the{' '}
                      <strong>⋮</strong> button at the top-right title bar and
                      choose <strong>Uninstall FinPulse</strong> (or visit{' '}
                      <span className="font-mono">chrome://apps</span> /{' '}
                      <span className="font-mono">edge://apps</span> and remove
                      FinPulse).
                    </p>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-red-200/80 dark:border-red-900/50 bg-red-50/60 dark:bg-red-950/20 space-y-2.5">
                  <div className="font-semibold text-red-700 dark:text-red-300">
                    Unregister Offline App &amp; Clear Cache
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Removes the offline service worker and cached assets from
                    this browser. Your account and financial records stay safe.
                  </p>
                  <button
                    type="button"
                    disabled={uninstalling}
                    onClick={handleUninstallCache}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {uninstalling
                        ? 'Removing Offline Cache...'
                        : 'Unregister Service Worker & Clear Cache'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {statusMessage && (
              <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
                {statusMessage}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface PWAHeaderButtonProps {
  pwa: ReturnType<typeof usePWAInstall>;
  onOpenModal: (mode: PWAModalMode) => void;
}

export function PWAHeaderButton({ pwa, onOpenModal }: PWAHeaderButtonProps) {
  if (pwa.isInstalled) {
    return (
      <button
        type="button"
        onClick={() => onOpenModal('uninstall')}
        title="App Installed — Manage or Uninstall Shortcut"
        aria-label="App Installed — Manage or Uninstall Shortcut"
        className="inline-flex items-center justify-center p-2 sm:gap-1.5 sm:px-2.5 md:py-2 sm:py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium hover:bg-emerald-500/20 cursor-pointer whitespace-nowrap transition-colors"
      >
        <CheckCircle2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
        <span className="hidden sm:inline">App</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenModal('install')}
      title="Install FinPulse on Desktop or Mobile"
      aria-label="Install FinPulse on Desktop or Mobile"
      className={`inline-flex items-center justify-center p-2 sm:gap-1.5 sm:px-2.5 md:py-2 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
        pwa.isInstallable
          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400'
      }`}
    >
      <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
      <span className="hidden sm:inline">Install App</span>
    </button>
  );
}
