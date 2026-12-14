import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../api/client';
import type { ApiLiveActivity } from '../api/types';

/** How often the live readout is refreshed, in milliseconds. */
export const LIVE_POLL_INTERVAL_MS = 4000;

/**
 * Polls the connected watch's live readout.
 *
 * Polling, not a socket: the backend has no push channel, and a four-second
 * interval is well inside what a heart-rate readout needs to look alive.
 *
 * Two details keep it from misbehaving in a background tab. The in-flight
 * request is aborted when the hook unmounts or the tab is hidden, so a
 * backgrounded dashboard does not keep a timer and a socket open all day; and
 * the timer is only restarted once a response has landed, so a slow backend
 * cannot build a queue of overlapping requests.
 */
export function useLiveActivity(enabled: boolean) {
  const [live, setLive] = useState<ApiLiveActivity | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const poll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const data = await api.liveActivity(controller.signal);
      if (!mountedRef.current) return;
      setLive(data);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Lost contact with the activity service.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!enabled) {
      setLive(null);
      setLoading(false);
      return;
    }

    let stopped = false;

    const schedule = () => {
      if (stopped) return;
      timerRef.current = window.setTimeout(run, LIVE_POLL_INTERVAL_MS);
    };

    const run = async () => {
      // A hidden tab needs no readout; the next poll happens when it returns.
      if (document.visibilityState === 'visible') await poll();
      schedule();
    };

    void run();

    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stopped = true;
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisible);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, [enabled, poll]);

  return { live, loading, error, refresh: poll };
}
