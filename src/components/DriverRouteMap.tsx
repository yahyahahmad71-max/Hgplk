import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Crosshair,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  Store,
} from 'lucide-react';
import { LatLngCoords, Order, Restaurant } from '../types';
import { ContinuousGeoState } from '../hooks/useContinuousGeolocation';
import {
  checkGeolocationSupport,
  GeoErrorDetails,
  getAutoRetryDelayMs,
  getPositionOptionsForAttempt,
  mapGeolocationPositionError,
  MAX_GEO_AUTO_RETRIES,
  observeGeolocationPermission,
  queryGeolocationPermission,
} from '../utils/geolocation';

const DEFAULT_AMREYA_CENTER: LatLngCoords = { lat: 31.0124, lng: 29.7966 };
const ROUTE_RECOMPUTE_THRESHOLD_METERS = 100;

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  originCoords: LatLngCoords | null;
  destinationCoords: LatLngCoords | null;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

type GpsStatus =
  | 'locating'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported'
  | 'fallback';

function haversineMeters(a: LatLngCoords, b: LatLngCoords): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function serializeEndpoint(
  value: string | google.maps.LatLngLiteral | null
): string {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (value?.lat != null && value?.lng != null) {
    return `${value.lat},${value.lng}`;
  }
  return '';
}

function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return (
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('Quota') ||
    text.includes('429')
  );
}

function mapGeoCodeToStatus(code: GeoErrorDetails['code']): GpsStatus {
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

function RouteOverlay({
  origin,
  destination,
  strokeColor,
  onRouteResolved,
  onRouteStatusChange,
}: {
  origin: string | google.maps.LatLngLiteral | null;
  destination: string | google.maps.LatLngLiteral | null;
  strokeColor: string;
  onRouteResolved: (summary: RouteSummary | null) => void;
  onRouteStatusChange: (status: {
    loading: boolean;
    error: string | null;
  }) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const strokeColorRef = useRef(strokeColor);
  const onRouteResolvedRef = useRef(onRouteResolved);
  const onRouteStatusRef = useRef(onRouteStatusChange);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    strokeColorRef.current = strokeColor;
    onRouteResolvedRef.current = onRouteResolved;
    onRouteStatusRef.current = onRouteStatusChange;
  });

  const originKey = serializeEndpoint(origin);
  const destinationKey = serializeEndpoint(destination);

  useEffect(() => {
    if (
      !originKey ||
      !destinationKey ||
      !originRef.current ||
      !destinationRef.current
    ) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onRouteResolvedRef.current(null);
      onRouteStatusRef.current({ loading: false, error: null });
      return;
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originKey}->${destinationKey}:DRIVING:${strokeColor}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      onRouteStatusRef.current({ loading: false, error: null });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current,
        destination: destinationRef.current,
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onRouteStatusRef.current({ loading: true, error: null });

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onRouteResolvedRef.current(null);
          onRouteStatusRef.current({
            loading: false,
            error:
              'تعذر حساب مسار قيادة دقيق لهذه الوجهة، يمكنك استخدام مسار الحي أو فتح خرائط جوجل.',
          });
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: strokeColorRef.current,
            strokeOpacity: 0.95,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        const firstLeg = primaryRoute.legs?.[0];
        const startLoc = firstLeg?.startLocation;
        const endLoc = firstLeg?.endLocation;

        const originCoords: LatLngCoords | null =
          startLoc?.lat != null && startLoc?.lng != null
            ? { lat: startLoc.lat, lng: startLoc.lng }
            : null;
        const destinationCoords: LatLngCoords | null =
          endLoc?.lat != null && endLoc?.lng != null
            ? { lat: endLoc.lat, lng: endLoc.lng }
            : null;

        onRouteResolvedRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          originCoords,
          destinationCoords,
        });
        onRouteStatusRef.current({ loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteResolvedRef.current(null);
        onRouteStatusRef.current({
          loading: false,
          error:
            'تعذر تحميل مسار التوصيل من الخريطة. تحقق من الاتصال أو تفاصيل الوجهة.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, strokeColor]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function WaypointMarker({
  position,
  title,
  subtitle,
  pinBg,
  pinBorder,
}: {
  position: LatLngCoords;
  title: string;
  subtitle: string;
  pinBg: string;
  pinBorder: string;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={title}
        onClick={() => setOpen(true)}
      >
        <Pin background={pinBg} borderColor={pinBorder} glyphColor="#FFFFFF" />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={240}
          onCloseClick={() => setOpen(false)}
        >
          <div className="text-right space-y-0.5 p-0.5" dir="rtl">
            <p className="text-xs font-bold text-[#18181B]">{title}</p>
            <p className="text-[11px] text-stone-600">{subtitle}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface DriverRouteMapProps {
  order: Order | null;
  restaurant: Restaurant | null;
  hasMapsKey: boolean;
  isDark: boolean;
  initialDriverCoords?: LatLngCoords | null;
  liveGeo?: ContinuousGeoState;
  onLivePositionUpdate?: (
    coords: LatLngCoords,
    meta: {
      accuracyMeters?: number;
      heading?: number | null;
      speedKmh?: number | null;
    }
  ) => void;
}

export function DriverRouteMap({
  order,
  restaurant,
  hasMapsKey,
  isDark,
  initialDriverCoords = null,
  liveGeo,
  onLivePositionUpdate,
}: DriverRouteMapProps) {
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeStatus, setRouteStatus] = useState<{
    loading: boolean;
    error: string | null;
  }>({ loading: false, error: null });
  const [fallbackToZone, setFallbackToZone] = useState(false);

  const [driverCoords, setDriverCoords] = useState<LatLngCoords | null>(
    liveGeo?.coords || initialDriverCoords
  );
  const [routeOriginCoords, setRouteOriginCoords] =
    useState<LatLngCoords | null>(liveGeo?.coords || initialDriverCoords);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>(
    liveGeo?.coords || initialDriverCoords ? 'active' : 'locating'
  );
  const [gpsError, setGpsError] = useState<GeoErrorDetails | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(
    liveGeo?.accuracyMeters ?? null
  );
  const [useFallbackOrigin, setUseFallbackOrigin] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [autoRetrySecondsLeft, setAutoRetrySecondsLeft] = useState<
    number | null
  >(null);
  const [watchAttemptIndex, setWatchAttemptIndex] = useState(0);
  const [watchEpoch, setWatchEpoch] = useState(0);

  const routeOriginRef = useRef<LatLngCoords | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    routeOriginRef.current = routeOriginCoords;
  }, [routeOriginCoords]);

  useEffect(() => {
    if (liveGeo) {
      setDriverCoords(liveGeo.coords);
      setGpsAccuracyMeters(liveGeo.accuracyMeters);
      setGpsError(liveGeo.error);
      setRetryCount(liveGeo.retryCount);
      setAutoRetrySecondsLeft(liveGeo.autoRetrySecondsLeft);
      if (liveGeo.coords) {
        setGpsStatus('active');
        setUseFallbackOrigin(false);
        const currentOrigin = routeOriginRef.current;
        if (
          !currentOrigin ||
          haversineMeters(currentOrigin, liveGeo.coords) >=
            ROUTE_RECOMPUTE_THRESHOLD_METERS
        ) {
          routeOriginRef.current = liveGeo.coords;
          setRouteOriginCoords(liveGeo.coords);
        }
      } else if (liveGeo.status !== 'active') {
        setGpsStatus(liveGeo.status);
      }
      return;
    }

    if (initialDriverCoords && !driverCoords) {
      setDriverCoords(initialDriverCoords);
      if (!routeOriginRef.current) {
        routeOriginRef.current = initialDriverCoords;
        setRouteOriginCoords(initialDriverCoords);
      }
      setGpsStatus('active');
    }
  }, [liveGeo, initialDriverCoords, driverCoords]);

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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearScheduledRetries();
    };
  }, [clearScheduledRetries]);

  const applyDriverPosition = useCallback(
    (pos: GeolocationPosition, forceRouteRefresh = false) => {
      if (!mountedRef.current) return;
      clearScheduledRetries();
      const next: LatLngCoords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
      };
      setDriverCoords(next);
      setGpsAccuracyMeters(pos.coords.accuracy ?? null);
      setGpsStatus('active');
      setGpsError(null);
      setRetryCount(0);
      setWatchAttemptIndex(0);
      setUseFallbackOrigin(false);

      const currentOrigin = routeOriginRef.current;
      if (
        forceRouteRefresh ||
        !currentOrigin ||
        haversineMeters(currentOrigin, next) >= ROUTE_RECOMPUTE_THRESHOLD_METERS
      ) {
        routeOriginRef.current = next;
        setRouteOriginCoords(next);
      }

      onLivePositionUpdate?.(next, {
        accuracyMeters: pos.coords.accuracy ?? undefined,
        heading:
          typeof pos.coords.heading === 'number' &&
          Number.isFinite(pos.coords.heading)
            ? pos.coords.heading
            : null,
        speedKmh:
          typeof pos.coords.speed === 'number' &&
          Number.isFinite(pos.coords.speed) &&
          pos.coords.speed >= 0
            ? Number((pos.coords.speed * 3.6).toFixed(1))
            : null,
      });
    },
    [clearScheduledRetries, onLivePositionUpdate]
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

  const handleGeolocationError = useCallback(
    (err: GeolocationPositionError, attemptIndex: number) => {
      if (!mountedRef.current) return;
      const details = mapGeolocationPositionError(err);
      setGpsStatus(mapGeoCodeToStatus(details.code));
      setGpsError(details);
      scheduleAutoRetry(details, attemptIndex);
    },
    [scheduleAutoRetry]
  );

  const requestDriverLocation = useCallback(
    (forceRouteRefresh = false, attemptIndex = 0) => {
      if (liveGeo) {
        if (forceRouteRefresh && liveGeo.coords) {
          routeOriginRef.current = liveGeo.coords;
          setRouteOriginCoords(liveGeo.coords);
        }
        liveGeo.requestNow();
        return;
      }

      clearScheduledRetries();
      const supportError = checkGeolocationSupport();
      if (supportError) {
        setGpsStatus(mapGeoCodeToStatus(supportError.code));
        setGpsError(supportError);
        return;
      }

      setGpsStatus('locating');
      if (attemptIndex === 0) {
        setGpsError(null);
        setRetryCount(0);
        setWatchAttemptIndex(0);
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          applyDriverPosition(pos, forceRouteRefresh);
          setWatchEpoch((prev) => prev + 1);
        },
        (err) => handleGeolocationError(err, attemptIndex),
        getPositionOptionsForAttempt(attemptIndex)
      );
    },
    [liveGeo, applyDriverPosition, clearScheduledRetries, handleGeolocationError]
  );

  useEffect(() => {
    setFallbackToZone(false);
    setRouteSummary(null);
    setRouteStatus({ loading: false, error: null });
  }, [order?.id, order?.driverStage]);

  // Continuous GPS watch even when no active order is assigned (skipped when centralized liveGeo is provided)
  useEffect(() => {
    if (liveGeo) {
      return;
    }

    const supportError = checkGeolocationSupport();
    if (supportError) {
      setGpsStatus(mapGeoCodeToStatus(supportError.code));
      setGpsError(supportError);
      return;
    }

    setGpsStatus((prev) => (driverCoords ? prev : 'locating'));

    const watchId = navigator.geolocation.watchPosition(
      (pos) => applyDriverPosition(pos, false),
      (err) => handleGeolocationError(err, watchAttemptIndex),
      getPositionOptionsForAttempt(watchAttemptIndex)
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [
    liveGeo,
    watchAttemptIndex,
    watchEpoch,
    applyDriverPosition,
    handleGeolocationError,
  ]);

  // Auto-retry immediately when permission is granted in browser settings
  // or when the driver returns to the tab after enabling device location.
  useEffect(() => {
    if (liveGeo || !gpsError) return;
    if (gpsError.code !== 'permission_denied') return;

    let lastObservedState: string | null = null;
    const stopPermissionObserver = observeGeolocationPermission((state) => {
      if (
        lastObservedState &&
        lastObservedState !== 'granted' &&
        state === 'granted'
      ) {
        requestDriverLocation(true, 0);
      }
      lastObservedState = state;
    });

    const handleReturnToPage = async () => {
      if (document.visibilityState === 'hidden') return;
      const perm = await queryGeolocationPermission();
      if (perm === 'granted' || perm === 'prompt') {
        requestDriverLocation(true, 0);
      }
    };

    window.addEventListener('focus', handleReturnToPage);
    document.addEventListener('visibilitychange', handleReturnToPage);

    return () => {
      stopPermissionObserver();
      window.removeEventListener('focus', handleReturnToPage);
      document.removeEventListener('visibilitychange', handleReturnToPage);
    };
  }, [liveGeo, gpsError, requestDriverLocation]);

  if (!order || !order.assignedDriverPhone) {
    return (
      <section
        id="driver-route-map"
        className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-6 sm:p-7 text-center space-y-3"
      >
        <Navigation
          className="w-7 h-7 text-[#C84300] dark:text-[#FF7A33] mx-auto"
          strokeWidth={1.6}
        />
        <div className="space-y-1">
          <p className="font-display text-base font-semibold text-[#18181B] dark:text-zinc-100">
            خريطة المسار المباشر للمندوب
          </p>
          <p className="text-xs text-stone-600 dark:text-zinc-400 max-w-lg mx-auto leading-relaxed">
            موقعك الجغرافي مفعّل ومشارك باستمرار الآن. اضغط على زر{' '}
            <strong className="text-[#18181B] dark:text-zinc-200">
              (قبول الأوردر)
            </strong>{' '}
            في أي طلب متاح بالأسفل لرسم مسار الطريق إلى المطعم أولاً ثم إلى
            العميل.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center justify-center gap-2.5 px-3.5 py-2 rounded-lg bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs tabular-nums">
          {driverCoords ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                GPS نشط ومشارك باستمرار
                {gpsAccuracyMeters
                  ? ` (±${Math.round(gpsAccuracyMeters)} م)`
                  : ''}
              </span>
              <span dir="ltr" className="text-stone-500 dark:text-zinc-400">
                {driverCoords.lat.toFixed(5)}, {driverCoords.lng.toFixed(5)}
              </span>
            </>
          ) : (
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              جاري التقاط وتفعيل الموقع الجغرافي باستمرار...
            </span>
          )}
        </div>
      </section>
    );
  }

  const isToCustomerPhase =
    order.driverStage === 'picked_up' ||
    order.driverStage === 'heading_to_customer' ||
    order.status === 'on_the_way';

  const restaurantAddressQuery = `${restaurant?.address || order.restaurantName}، العامرية، الإسكندرية، مصر`;

  const customerAddressQuery =
    !fallbackToZone && order.address.trim().length > 0
      ? `${order.address}، ${order.zoneName}، العامرية، الإسكندرية، مصر`
      : `${order.zoneName}، العامرية، الإسكندرية، مصر`;

  const liveDriverCoords =
    driverCoords || (useFallbackOrigin ? DEFAULT_AMREYA_CENTER : null);
  const activeOrigin =
    routeOriginCoords || (useFallbackOrigin ? DEFAULT_AMREYA_CENTER : null);

  const activeDestination: string | google.maps.LatLngLiteral =
    isToCustomerPhase
      ? !fallbackToZone && order.coordinates
        ? order.coordinates
        : customerAddressQuery
      : restaurantAddressQuery;

  const activeDestCoords: LatLngCoords | null = isToCustomerPhase
    ? (!fallbackToZone ? order.coordinates : null) ||
      routeSummary?.destinationCoords ||
      null
    : routeSummary?.destinationCoords || null;

  const previewCustomerCoords: LatLngCoords | null =
    !isToCustomerPhase && !fallbackToZone && order.coordinates
      ? order.coordinates
      : null;

  const distanceKm = routeSummary
    ? (routeSummary.distanceMeters / 1000).toFixed(1)
    : null;
  const durationMins = routeSummary
    ? Math.max(1, Math.round(routeSummary.durationMillis / 60000))
    : null;

  const googleMapsDestParam = isToCustomerPhase
    ? !fallbackToZone && order.coordinates
      ? `${order.coordinates.lat},${order.coordinates.lng}`
      : routeSummary?.destinationCoords
        ? `${routeSummary.destinationCoords.lat},${routeSummary.destinationCoords.lng}`
        : customerAddressQuery
    : routeSummary?.destinationCoords
      ? `${routeSummary.destinationCoords.lat},${routeSummary.destinationCoords.lng}`
      : restaurantAddressQuery;

  const googleMapsOriginParam = liveDriverCoords
    ? `&origin=${liveDriverCoords.lat},${liveDriverCoords.lng}`
    : '';

  const googleMapsNavUrl = `https://www.google.com/maps/dir/?api=1${googleMapsOriginParam}&destination=${encodeURIComponent(googleMapsDestParam)}&travelmode=driving`;

  return (
    <section
      id="driver-route-map"
      className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden"
    >
      {/* Header with Phase Indicator, Distance/ETA, and External Google Maps CTA */}
      <div className="p-5 sm:p-6 border-b border-stone-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
            <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
              طلب نشط #{order.id}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#18181B] dark:text-zinc-200">
              {isToCustomerPhase
                ? 'المرحلة الحالية: التوجه لتسليم العميل'
                : 'المرحلة الحالية: التوجه إلى المطعم للاستلام'}
            </span>
            {gpsStatus === 'active' && liveDriverCoords && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  GPS متصل
                  {gpsAccuracyMeters
                    ? ` (±${Math.round(gpsAccuracyMeters)} م)`
                    : ''}
                </span>
              </>
            )}
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#18181B] dark:text-zinc-100">
            {isToCustomerPhase
              ? `من موقعك إلى العميل (${order.customerName})`
              : `من موقعك إلى ${order.restaurantName}`}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {routeSummary && (
            <div className="flex items-center gap-3 text-xs sm:text-sm tabular-nums bg-stone-50 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 rounded-lg px-3.5 py-2">
              <div>
                <span className="text-stone-500 dark:text-zinc-400">
                  المسافة:{' '}
                </span>
                <span className="font-bold text-[#18181B] dark:text-zinc-100">
                  {distanceKm} كم
                </span>
              </div>
              <span
                className="text-stone-300 dark:text-zinc-600"
                aria-hidden="true"
              >
                |
              </span>
              <div>
                <span className="text-stone-500 dark:text-zinc-400">
                  الزمن المتوقع:{' '}
                </span>
                <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
                  {durationMins} دقيقة
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => requestDriverLocation(true, 0)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-700 text-xs font-semibold text-[#18181B] dark:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>تحديث موقعي</span>
          </button>

          <a
            href={googleMapsNavUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>فتح في Google Maps</span>
          </a>
        </div>
      </div>

      {/* Waypoints Info Bar */}
      <div className="px-5 sm:px-6 py-3.5 bg-stone-50 dark:bg-zinc-800/60 border-b border-stone-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="flex items-start gap-2">
          <Crosshair className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-[#18181B] dark:text-zinc-100">
              موقعك الحالي:{' '}
            </span>
            {liveDriverCoords ? (
              <span
                className="text-stone-600 dark:text-zinc-300 tabular-nums"
                dir="ltr"
              >
                {useFallbackOrigin
                  ? 'مركز العامرية (افتراضي مؤقت)'
                  : `${liveDriverCoords.lat.toFixed(5)}, ${liveDriverCoords.lng.toFixed(5)}`}
              </span>
            ) : (
              <span className="text-stone-500 dark:text-zinc-400">
                جاري التحديد عبر GPS...
              </span>
            )}
          </div>
        </div>

        <div
          className={`flex items-start gap-2 ${
            !isToCustomerPhase ? 'font-medium' : 'opacity-75'
          }`}
        >
          <Store className="w-4 h-4 text-[#18181B] dark:text-zinc-200 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-[#18181B] dark:text-zinc-100">
              1. المطعم:{' '}
            </span>
            <span className="text-stone-600 dark:text-zinc-300">
              {order.restaurantName} ({restaurant?.address || 'العامرية'})
            </span>
          </div>
        </div>

        <div
          className={`flex items-start gap-2 ${
            isToCustomerPhase ? 'font-medium' : 'opacity-80'
          }`}
        >
          {order.coordinates ? (
            <LocateFixed className="w-4 h-4 text-[#C84300] dark:text-[#FF7A33] shrink-0 mt-0.5" />
          ) : (
            <MapPin className="w-4 h-4 text-[#C84300] dark:text-[#FF7A33] shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <div>
              <span className="font-semibold text-[#18181B] dark:text-zinc-100">
                2. العميل ({order.zoneName}):{' '}
              </span>
              <span className="text-stone-600 dark:text-zinc-300">
                {order.address}
              </span>
            </div>
            {order.coordinates && (
              <p
                className="text-[11px] text-stone-500 dark:text-zinc-400 tabular-nums"
                dir="ltr"
              >
                GPS: {order.coordinates.lat.toFixed(5)},{' '}
                {order.coordinates.lng.toFixed(5)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Geolocation Status & Structured Error + Auto-Retry Alerts */}
      {gpsStatus === 'locating' && !activeOrigin && !gpsError && (
        <div className="px-5 py-3 bg-sky-50 dark:bg-sky-950/50 border-b border-sky-200 dark:border-sky-900 flex flex-wrap items-center justify-between gap-3 text-xs text-sky-900 dark:text-sky-200">
          <span>
            جاري تحديد موقع المندوب الحالي عبر GPS لرسم مسار الطريق المباشر...
          </span>
          <button
            type="button"
            onClick={() => {
              clearScheduledRetries();
              setUseFallbackOrigin(true);
              setGpsStatus('fallback');
            }}
            className="px-3 py-1.5 rounded-md bg-sky-800 dark:bg-sky-700 text-white font-semibold hover:bg-sky-700 cursor-pointer whitespace-nowrap"
          >
            بدء مؤقتاً من مركز العامرية
          </button>
        </div>
      )}

      {gpsError && (
        <div
          role="alert"
          className="px-5 py-3.5 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700 dark:text-red-400" />
            <div className="space-y-1">
              <p className="font-bold">{gpsError.title}</p>
              <p className="leading-relaxed">{gpsError.message}</p>
              {autoRetrySecondsLeft !== null && (
                <p className="text-[11px] font-semibold text-red-800 dark:text-red-300 tabular-nums flex items-center gap-1.5 pt-0.5">
                  <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                  <span>
                    إعادة محاولة تلقائية ({retryCount}/{MAX_GEO_AUTO_RETRIES})
                    خلال {autoRetrySecondsLeft} ث...
                  </span>
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => requestDriverLocation(true, 0)}
              className="px-3 py-1.5 rounded-md bg-red-800 dark:bg-red-700 text-white font-semibold hover:bg-red-700 cursor-pointer whitespace-nowrap"
            >
              إعادة المحاولة الآن
            </button>
            {autoRetrySecondsLeft !== null && (
              <button
                type="button"
                onClick={clearScheduledRetries}
                className="px-3 py-1.5 rounded-md border border-red-300 dark:border-red-700 bg-white/80 dark:bg-zinc-900 text-red-900 dark:text-red-200 font-semibold hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer whitespace-nowrap"
              >
                إيقاف المحاولة التلقائية
              </button>
            )}
            {!useFallbackOrigin && (
              <button
                type="button"
                onClick={() => {
                  clearScheduledRetries();
                  setUseFallbackOrigin(true);
                  setGpsStatus('fallback');
                }}
                className="px-3 py-1.5 rounded-md border border-red-300 dark:border-red-700 bg-white dark:bg-zinc-900 text-red-900 dark:text-red-200 font-semibold hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer whitespace-nowrap"
              >
                استخدام مركز العامرية مؤقتاً
              </button>
            )}
          </div>
        </div>
      )}

      {routeStatus.loading && (
        <div className="px-5 py-2.5 bg-stone-50 dark:bg-zinc-800/80 border-b border-stone-200 dark:border-zinc-800 text-xs font-medium text-stone-600 dark:text-zinc-300">
          {isToCustomerPhase
            ? 'جاري حساب مسار الطريق الفعلي من موقعك إلى موقع العميل...'
            : 'جاري حساب مسار الطريق الفعلي من موقعك إلى المطعم...'}
        </div>
      )}

      {routeStatus.error && (
        <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <span>{routeStatus.error}</span>
          {!fallbackToZone && isToCustomerPhase && !order.coordinates && (
            <button
              type="button"
              onClick={() => setFallbackToZone(true)}
              className="px-3 py-1.5 rounded-md bg-amber-900 dark:bg-amber-600 text-white font-semibold hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer whitespace-nowrap"
            >
              توجيه إلى مركز {order.zoneName}
            </button>
          )}
        </div>
      )}

      {hasMapsKey ? (
        <div className="w-full h-80 sm:h-96 bg-stone-100 dark:bg-zinc-800">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            colorScheme={isDark ? 'DARK' : 'LIGHT'}
            defaultCenter={
              liveDriverCoords || order.coordinates || DEFAULT_AMREYA_CENTER
            }
            defaultZoom={13}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
          >
            {activeOrigin && (
              <RouteOverlay
                origin={activeOrigin}
                destination={activeDestination}
                strokeColor={isToCustomerPhase ? '#C84300' : '#0284C7'}
                onRouteResolved={setRouteSummary}
                onRouteStatusChange={setRouteStatus}
              />
            )}

            {liveDriverCoords && (
              <WaypointMarker
                position={liveDriverCoords}
                title="موقعك الحالي (المندوب)"
                subtitle={
                  useFallbackOrigin
                    ? 'نقطة انطلاق مؤقتة — مركز العامرية'
                    : gpsAccuracyMeters
                      ? `موقع مباشر عبر GPS (دقة ±${Math.round(gpsAccuracyMeters)} م)`
                      : 'موقع مباشر عبر GPS'
                }
                pinBg="#0284C7"
                pinBorder="#0369A1"
              />
            )}

            {activeDestCoords && (
              <WaypointMarker
                position={activeDestCoords}
                title={
                  isToCustomerPhase
                    ? `العميل: ${order.customerName}`
                    : `المطعم: ${order.restaurantName}`
                }
                subtitle={
                  isToCustomerPhase
                    ? `${order.zoneName} — ${order.address}`
                    : `نقطة الاستلام: ${restaurant?.address || 'العامرية'}`
                }
                pinBg={isToCustomerPhase ? '#C84300' : '#18181B'}
                pinBorder={isToCustomerPhase ? '#9A3400' : '#09090B'}
              />
            )}

            {previewCustomerCoords && (
              <WaypointMarker
                position={previewCustomerCoords}
                title={`وجهة العميل النهائية: ${order.customerName}`}
                subtitle={`${order.zoneName} — ${order.address}`}
                pinBg="#EA580C"
                pinBorder="#C84300"
              />
            )}
          </GoogleMap>
        </div>
      ) : (
        <div className="p-8 text-center text-xs text-stone-600 dark:text-zinc-400 bg-stone-50 dark:bg-zinc-900">
          خريطة المسار غير متوفرة حالياً لعدم توفر مفتاح Google Maps API.
        </div>
      )}
    </section>
  );
}
