import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const DemoContext = createContext(null);

export function DemoProvider({ children }) {
  const [snapshot, setSnapshot] = useState(null);
  const [studentView, setStudentView] = useState(null);
  const [foodStatus, setFoodStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sseMode, setSseMode] = useState('connecting'); // 'sse' | 'polling' | 'connecting'
  const [demoDrawerOpen, setDemoDrawerOpen] = useState(false);
  const [recordingMode, setRecordingMode] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const latestRef = useRef({ generation: 0, revision: 0 });
  const mountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  const announce = useCallback((msg) => {
    setAnnouncement('');
    requestAnimationFrame(() => setAnnouncement(msg));
  }, []);

  const refreshAll = useCallback(async ({ force = false } = {}) => {
    const reqSeq = ++fetchSeqRef.current;
    const [stateRes, meRes, foodRes] = await Promise.all([
      api.getState(),
      api.getStudentMe(),
      api.getFoodStatus(),
    ]);
    if (!mountedRef.current || reqSeq !== fetchSeqRef.current) return;

    if (!stateRes.ok) {
      setError(stateRes.error?.message || 'Could not load demo state.');
      setLoading(false);
      return;
    }

    const nextSnap = stateRes.data;
    const cur = latestRef.current;
    const isStale =
      !force &&
      nextSnap.generation < cur.generation;
    const isOlderSameGen =
      !force &&
      nextSnap.generation === cur.generation &&
      nextSnap.revision < cur.revision;

    if (!isStale && !isOlderSameGen) {
      latestRef.current = { generation: nextSnap.generation, revision: nextSnap.revision };
      setSnapshot(nextSnap);
      setError(null);
    }

    if (meRes.ok) {
      const nextMe = meRes.data;
      if (force || nextMe.generation >= latestRef.current.generation) {
        setStudentView(nextMe);
      }
    }

    if (foodRes.ok) {
      setFoodStatus(foodRes.data);
    }

    setLoading(false);
  }, []);

  const refreshFoodStatus = useCallback(async () => {
    const res = await api.getFoodStatus();
    if (mountedRef.current && res.ok) setFoodStatus(res.data);
  }, []);

  // Single EventSource per browser tab (Strict Mode safe) with automatic polling fallback
  useEffect(() => {
    mountedRef.current = true;
    refreshAll({ force: true });

    let es = null;
    let pollTimer = null;
    let reconnectTimer = null;
    let closed = false;

    const startPolling = () => {
      if (pollTimer || closed) return;
      setSseMode('polling');
      pollTimer = setInterval(() => {
        refreshAll();
      }, 2500);
    };

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const connectSse = () => {
      if (closed || typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
      es = new EventSource('/api/events');
      es.addEventListener('state', (evt) => {
        if (closed) return;
        setSseMode('sse');
        stopPolling();
        try {
          const payload = JSON.parse(evt.data);
          const cur = latestRef.current;
          if (
            payload.generation !== cur.generation ||
            payload.revision > cur.revision ||
            payload.reason === 'connected'
          ) {
            refreshAll({ force: payload.generation !== cur.generation });
          }
        } catch {
          refreshAll({ force: true });
        }
      });
      es.onerror = () => {
        if (closed) return;
        es?.close();
        es = null;
        startPolling();
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectSse, 4000);
      };
    };

    connectSse();

    const onFocus = () => refreshAll();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshAll();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      closed = true;
      mountedRef.current = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(reconnectTimer);
      stopPolling();
      es?.close();
    };
  }, [refreshAll]);

  // Escape exits recording mode (and closes demo drawer)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (demoDrawerOpen) setDemoDrawerOpen(false);
        else if (recordingMode) setRecordingMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [demoDrawerOpen, recordingMode]);

  const switchScene = useCallback(
    async (sceneId) => {
      const res = await api.loadScene(sceneId);
      if (res.ok) {
        latestRef.current = { generation: res.data.generation, revision: res.data.revision };
        setSnapshot(res.data);
        await refreshAll({ force: true });
        announce(`Loaded scene: ${res.data.scene}`);
      }
      return res;
    },
    [refreshAll, announce]
  );

  const runDemoAction = useCallback(
    async (action) => {
      const gen = latestRef.current.generation;
      const res = await api.demoAction({ generation: gen, action });
      if (res.ok) {
        await refreshAll({ force: true });
      }
      return res;
    },
    [refreshAll]
  );

  const value = {
    snapshot,
    studentView,
    foodStatus,
    loading,
    error,
    sseMode,
    demoDrawerOpen,
    setDemoDrawerOpen,
    recordingMode,
    setRecordingMode,
    announcement,
    announce,
    refreshAll,
    refreshFoodStatus,
    switchScene,
    runDemoAction,
  };

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside DemoProvider');
  return ctx;
}
