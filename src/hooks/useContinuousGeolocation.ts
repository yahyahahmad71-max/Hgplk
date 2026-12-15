import { useCallback, useEffect, useRef, useState } from 'react';
import { LatLngCoords } from '../types';
import {
  checkGeolocationSupport,
  GeoErrorDetails,
  GeoPermissionState,
  getAutoRetryDelayMs,
  getPositionOptionsForAttempt,
  mapGeolocationPositionError,
  MAX_GEO_AUTO_RETRIES,
  observeGeolocationPermission,
  queryGeolocationPermission,
} from '../utils/geolocation';

export type ContinuousGeoStatus =
  | 'locating'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported';

export interface ContinuousGeoState {
  coords: LatLngCoords | null;
  accuracyMeters: number | null;
  heading: number | null;
  speedKmh: number | null;
  status: ContinuousGeoStatus;
  permissionState: GeoPermissionState;
  error: GeoErrorDetails | null;
  retryCount: number;
  autoRetrySecondsLeft: number | null;
  lastUpdatedAtIso: string | null;
  promptTimedOut: boolean;
  requestNow: () => void;
  stopAutoRetry: () => void;
}

function mapCodeToStatus(code: GeoErrorDetails['code']): ContinuousGeoStatus {
  switch (code) {
    case 'permission_denied':
      return 'denied';
    case 'position_unavailable':
      return 'unavailable';
    case 'timeout':
      return 'timeout';
    case 'unsupported':
    case 'insecure_context':
      return 'unsupported';
    default:
      return 'unavailable';
  }
}

export function useContinuousGeolocation(): ContinuousGeoState {
  const [coords, setCoords] = useState<LatLngCoords | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [speedKmh, setSpeedKmh] = useState<number | null>(null);
  const [status, setStatus] = useState<ContinuousGeoStatus>('locating');
  const [permissionState, setPermissionState] =
    useState<GeoPermissionState>('unknown');
  const [error, setError] = useState<GeoErrorDetails | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [autoRetrySecondsLeft, setAutoRetrySecondsLeft] = useState<
    number | null
  >(null);
  const [lastUpdatedAtIso, setLastUpdatedAtIso] = useState<string | null>(null);
  const [promptTimedOut, setPromptTimedOut] = useState(false);
  const [watchAttemptIndex, setWatchAttemptIndex] = useState(0);
  const [watchEpoch, setWatchEpoch] = useState(0);

  const retryTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const promptTimeoutRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const coordsRef = useRef<LatLngCoords | null>(null);

  useEffect(() => {
    coordsRef.current = coords;
  }, [coords]);

  const clearScheduledRetries = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setAutoRetrySecondsLeft(null);
  }, []);

  const clearPromptTimer = useCallback(() => {
    if (promptTimeoutRef.current !== null) {
      window.clearTimeout(promptTimeoutRef.current);
      promptTimeoutRef.current = null;
    }
  }, []);

  const applyPosition = useCallback(
    (position: GeolocationPosition) => {
      if (!mountedRef.current) return;
      clearScheduledRetries();
      clearPromptTimer();

      const next: LatLngCoords = {
        lat: Number(position.coords.latitude.toFixed(6)),
        lng: Number(position.coords.longitude.toFixed(6)),
      };
      coordsRef.current = next;
      setCoords(next);
      setAccuracyMeters(
        typeof position.coords.accuracy === 'number'
          ? Math.round(position.coords.accuracy)
          : null
      );
      setHeading(
        typeof position.coords.heading === 'number' &&
          Number.isFinite(position.coords.heading)
          ? Math.round(position.coords.heading)
          : null
      );
      setSpeedKmh(
        typeof position.coords.speed === 'number' &&
          Number.isFinite(position.coords.speed) &&
          position.coords.speed >= 0
          ? Number((position.coords.speed * 3.6).toFixed(1))
          : null
      );
      setStatus('active');
      setPermissionState('granted');
      setError(null);
      setRetryCount(0);
      setWatchAttemptIndex(0);
      setPromptTimedOut(false);
      setLastUpdatedAtIso(new Date().toISOString());
    },
    [clearPromptTimer, clearScheduledRetries]
  );

  const scheduleAutoRetry = useCallback(
    (details: GeoErrorDetails, currentAttempt: number) => {
      clearScheduledRetries();
      const nextAttempt = currentAttempt + 1;
      if (!details.canAutoRetry || nextAttempt > MAX_GEO_AUTO_RETRIES) {
        return;
      }

      const delayMs = getAutoRetryDelayMs(details.code, nextAttempt);
      setRetryCount(nextAttempt);
      setAutoRetrySecondsLeft(Math.ceil(delayMs / 1000));

      countdownIntervalRef.current = window.setInterval(() => {
        setAutoRetrySecondsLeft((prev) =>
          prev !== null && prev > 1 ? prev - 1 : prev
        );
      }, 1000);

      retryTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return;
        setAutoRetrySecondsLeft(null);
        setWatchAttemptIndex(nextAttempt);
        setWatchEpoch((prev) => prev + 1);
      }, delayMs);
    },
    [clearScheduledRetries]
  );

  const handlePositionError = useCallback(
    (err: GeolocationPositionError, attemptIndex: number) => {
      if (!mountedRef.current) return;
      clearPromptTimer();
      const details = mapGeolocationPositionError(err);

      if (details.code === 'permission_denied') {
        // Permission revoked/denied -> clear active coordinates so enforcement gate blocks immediately
        coordsRef.current = null;
        setCoords(null);
        setPermissionState('denied');
      }

      setStatus(mapCodeToStatus(details.code));
      setError(details);
      scheduleAutoRetry(details, attemptIndex);
    },
    [clearPromptTimer, scheduleAutoRetry]
  );

  const requestNow = useCallback(() => {
    clearScheduledRetries();
    clearPromptTimer();

    const supportError = checkGeolocationSupport();
    if (supportError) {
      setStatus(mapCodeToStatus(supportError.code));
      setError(supportError);
      return;
    }

    if (!coordsRef.current) {
      setStatus('locating');
    }
    setError(null);
    setRetryCount(0);
    setWatchAttemptIndex(0);
    setPromptTimedOut(false);

    promptTimeoutRef.current = window.setTimeout(() => {
      if (mountedRef.current && !coordsRef.current) {
        setPromptTimedOut(true);
      }
    }, 2500);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        applyPosition(position);
        setWatchEpoch((prev) => prev + 1);
      },
      (err) => handlePositionError(err, 0),
      getPositionOptionsForAttempt(0)
    );
  }, [
    applyPosition,
    clearPromptTimer,
    clearScheduledRetries,
    handlePositionError,
  ]);

  // Immediate continuous geolocation setup on app open
  useEffect(() => {
    mountedRef.current = true;
    const supportError = checkGeolocationSupport();
    if (supportError) {
      setStatus(mapCodeToStatus(supportError.code));
      setError(supportError);
      return () => {
        mountedRef.current = false;
      };
    }

    queryGeolocationPermission().then((perm) => {
      if (!mountedRef.current) return;
      setPermissionState(perm);
    });

    // If user hasn't responded to prompt within 2.5s, surface the activation prompt card
    promptTimeoutRef.current = window.setTimeout(() => {
      if (mountedRef.current && !coordsRef.current) {
        setPromptTimedOut(true);
      }
    }, 2500);

    // Trigger native browser permission prompt immediately on open
    navigator.geolocation.getCurrentPosition(
      applyPosition,
      (err) => handlePositionError(err, 0),
      getPositionOptionsForAttempt(0)
    );

    return () => {
      mountedRef.current = false;
      clearScheduledRetries();
      clearPromptTimer();
    };
  }, [
    applyPosition,
    clearPromptTimer,
    clearScheduledRetries,
    handlePositionError,
  ]);

  // Continuous watchPosition stream across the entire app session
  useEffect(() => {
    const supportError = checkGeolocationSupport();
    if (supportError) {
      setStatus(mapCodeToStatus(supportError.code));
      setError(supportError);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      applyPosition,
      (err) => handlePositionError(err, watchAttemptIndex),
      getPositionOptionsForAttempt(watchAttemptIndex)
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [watchAttemptIndex, watchEpoch, applyPosition, handlePositionError]);

  // Observe Permissions API + window focus to auto-unlock & resume immediately when enabled
  useEffect(() => {
    let lastObserved: GeoPermissionState | null = null;

    const stopObserver = observeGeolocationPermission((nextState) => {
      if (!mountedRef.current) return;
      setPermissionState(nextState);
      if (nextState === 'denied') {
        coordsRef.current = null;
        setCoords(null);
        setStatus('denied');
      } else if (
        nextState === 'granted' &&
        (lastObserved !== 'granted' || !coordsRef.current)
      ) {
        requestNow();
      }
      lastObserved = nextState;
    });

    const handleReturnToTab = async () => {
      if (document.visibilityState === 'hidden') return;
      const perm = await queryGeolocationPermission();
      if (!mountedRef.current) return;
      setPermissionState(perm);
      if (perm === 'granted' && !coordsRef.current) {
        requestNow();
      }
    };

    window.addEventListener('focus', handleReturnToTab);
    document.addEventListener('visibilitychange', handleReturnToTab);

    return () => {
      stopObserver();
      window.removeEventListener('focus', handleReturnToTab);
      document.removeEventListener('visibilitychange', handleReturnToTab);
    };
  }, [requestNow]);

  return {
    coords,
    accuracyMeters,
    heading,
    speedKmh,
    status,
    permissionState,
    error,
    retryCount,
    autoRetrySecondsLeft,
    lastUpdatedAtIso,
    promptTimedOut,
    requestNow,
    stopAutoRetry: clearScheduledRetries,
  };
}
