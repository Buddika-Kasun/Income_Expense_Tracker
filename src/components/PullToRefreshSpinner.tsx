interface Props {
  pullDistance: number;
  refreshing: boolean;
  threshold?: number;
}

export function PullToRefreshSpinner({
  pullDistance,
  refreshing,
  threshold = 64,
}: Props) {
  const visible = refreshing || pullDistance > 0;
  const progress = Math.min(pullDistance / threshold, 1);
  const topOffset = refreshing ? 72 : Math.min(pullDistance, 96) + 24;
  const rotation = refreshing ? 0 : progress * 360;

  return (
    <>
      {/* Blurred overlay behind the spinner */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[59] bg-slate-900/20 dark:bg-black/40 backdrop-blur-[2px]"
        style={{
          opacity: visible ? (refreshing ? 1 : progress * 0.6) : 0,
          transition:
            refreshing || pullDistance === 0 ? "opacity 250ms ease" : "none",
        }}
      />

      {/* The spinner itself */}
      <div
        aria-hidden={!visible}
        className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center"
        style={{
          top: 0,
          transform: `translateY(${topOffset}px)`,
          opacity: visible ? 1 : 0,
          transition:
            refreshing || pullDistance === 0
              ? "transform 250ms ease, opacity 250ms ease"
              : "none",
        }}
      >
        <div className="w-10 h-10 rounded-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-lg flex items-center justify-center">
          <svg
            viewBox="0 0 24 24"
            className={`w-5 h-5 text-emerald-500 ${
              refreshing ? "animate-spin" : ""
            }`}
            style={
              refreshing
                ? undefined
                : {
                    transform: `rotate(${rotation}deg)`,
                    transition: "transform 80ms linear",
                  }
            }
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        </div>
      </div>
    </>
  );
}
