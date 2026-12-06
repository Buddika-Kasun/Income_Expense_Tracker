import { useEffect, useRef, useState } from "react";

interface Options {
  onRefresh: () => Promise<unknown>;
  threshold?: number;
  maxPull?: number;
}

export function usePullToRefresh({
  onRefresh,
  threshold = 64,
  maxPull = 120,
}: Options) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef<number | null>(null);
  const refreshingRef = useRef(false);
  const pullRef = useRef(0);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      console.log("[PTR] touchstart", {
        scrollY: window.scrollY,
        docScrollTop: document.documentElement.scrollTop,
        bodyScrollTop: document.body.scrollTop,
        refreshing: refreshingRef.current,
      });
      if (window.scrollY <= 2 && !refreshingRef.current) {
        startYRef.current = e.touches[0].clientY;
        console.log("[PTR] armed at Y=", startYRef.current);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || refreshingRef.current) return;
      const delta = e.touches[0].clientY - startYRef.current;
      if (delta > 5) {
        console.log("[PTR] move", {
          delta,
          scrollY: window.scrollY,
          cancelable: e.cancelable,
        });
      }
      if (delta > 0 && window.scrollY <= 2) {
        const damped = Math.min(delta * 0.5, maxPull);
        pullRef.current = damped;
        setPullDistance(damped);
        if (damped > 8 && e.cancelable) e.preventDefault();
      } else if (delta < 0) {
        startYRef.current = null;
        pullRef.current = 0;
        setPullDistance(0);
      }
    };

    const endGesture = async () => {
      console.log("[PTR] endGesture, pullRef=", pullRef.current);
      if (startYRef.current === null) return;
      const shouldRefresh =
        pullRef.current >= threshold && !refreshingRef.current;
      startYRef.current = null;

      if (shouldRefresh) {
        console.log("[PTR] TRIGGERING REFRESH");
        refreshingRef.current = true;
        setRefreshing(true);
        setPullDistance(threshold);
        try {
          await onRefreshRef.current();
        } finally {
          refreshingRef.current = false;
          setRefreshing(false);
          pullRef.current = 0;
          setPullDistance(0);
        }
      } else {
        pullRef.current = 0;
        setPullDistance(0);
      }
    };

    console.log("[PTR] attaching listeners");
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", endGesture);
    window.addEventListener("touchcancel", endGesture);

    return () => {
      console.log("[PTR] removing listeners");
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", endGesture);
      window.removeEventListener("touchcancel", endGesture);
    };
  }, [threshold, maxPull]);

  return { pullDistance, refreshing, threshold };
}
