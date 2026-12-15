import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  LocateFixed,
  MapPin,
  PenLine,
  RefreshCw,
} from 'lucide-react';
import { LatLngCoords, LocationMode } from '../types';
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

interface CheckoutLocationPickerProps {
  zoneName: string;
  locationMode: LocationMode;
  coordinates: LatLngCoords | null;
  address: string;
  hasMapsKey: boolean;
  isDark: boolean;
  onChangeMode: (mode: LocationMode) => void;
  onChangeCoordinates: (coords: LatLngCoords | null) => void;
  onChangeAddress: (address: string) => void;
}

function MapViewportSync({
  targetCenter,
  panTrigger,
}: {
  targetCenter: LatLngCoords | null;
  panTrigger: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !targetCenter || panTrigger === 0) return;
    map.panTo(targetCenter);
    map.setZoom(16);
  }, [map, targetCenter, panTrigger]);

  return null;
}

export function CheckoutLocationPicker({
  zoneName,
  locationMode,
  coordinates,
  address,
  hasMapsKey,
  isDark,
  onChangeMode,
  onChangeCoordinates,
  onChangeAddress,
}: CheckoutLocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<GeoErrorDetails | null>(null);
  const [panTrigger, setPanTrigger] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [autoRetrySecondsLeft, setAutoRetrySecondsLeft] = useState<
    number | null
  >(null);

  const retryTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const attemptFnRef = useRef<(attemptIdx: number) => void>(() => {});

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

  const runGeolocationAttempt = useCallback(
    (attemptIndex: number) => {
      clearScheduledRetries();

      const supportError = checkGeolocationSupport();
      if (supportError) {
        setLocating(false);
        setGpsError(supportError);
        return;
      }

      setLocating(true);
      if (attemptIndex === 0) {
        setGpsError(null);
        setRetryCount(0);
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!mountedRef.current) return;
          clearScheduledRetries();
          const nextCoords: LatLngCoords = {
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
          };
          onChangeCoordinates(nextCoords);
          setPanTrigger((prev) => prev + 1);
          setLocating(false);
          setGpsError(null);
          setRetryCount(0);
        },
        (err) => {
          if (!mountedRef.current) return;
          const details = mapGeolocationPositionError(err);
          setLocating(false);
          setGpsError(details);

          const nextAttempt = attemptIndex + 1;
          if (details.canAutoRetry && nextAttempt <= MAX_GEO_AUTO_RETRIES) {
            const delayMs = getAutoRetryDelayMs(details.code, nextAttempt);
            setRetryCount(nextAttempt);
            setAutoRetrySecondsLeft(Math.ceil(delayMs / 1000));

            countdownIntervalRef.current = window.setInterval(() => {
              setAutoRetrySecondsLeft((prev) =>
                prev !== null && prev > 1 ? prev - 1 : prev
              );
            }, 1000);

            retryTimerRef.current = window.setTimeout(() => {
              attemptFnRef.current(nextAttempt);
            }, delayMs);
          }
        },
        getPositionOptionsForAttempt(attemptIndex)
      );
    },
    [clearScheduledRetries, onChangeCoordinates]
  );

  useEffect(() => {
    attemptFnRef.current = runGeolocationAttempt;
  }, [runGeolocationAttempt]);

  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    if (
      locationMode === 'gps' &&
      !coordinates &&
      !autoTriggeredRef.current
    ) {
      autoTriggeredRef.current = true;
      runGeolocationAttempt(0);
    } else if (locationMode !== 'gps') {
      autoTriggeredRef.current = false;
    }
  }, [locationMode, coordinates, runGeolocationAttempt]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearScheduledRetries();
    };
  }, [clearScheduledRetries]);

  // Auto-retry immediately if browser geolocation permission changes to granted,
  // or when the user returns to the tab after updating site/device settings.
  useEffect(() => {
    if (locationMode !== 'gps' || !gpsError) return;
    if (gpsError.code !== 'permission_denied') return;

    let lastObservedState: string | null = null;
    const stopPermissionObserver = observeGeolocationPermission((state) => {
      if (lastObservedState && lastObservedState !== 'granted' && state === 'granted') {
        runGeolocationAttempt(0);
      }
      lastObservedState = state;
    });

    const handleReturnToPage = async () => {
      if (document.visibilityState === 'hidden') return;
      const perm = await queryGeolocationPermission();
      if (perm === 'granted' || perm === 'prompt') {
        runGeolocationAttempt(0);
      }
    };

    window.addEventListener('focus', handleReturnToPage);
    document.addEventListener('visibilitychange', handleReturnToPage);

    return () => {
      stopPermissionObserver();
      window.removeEventListener('focus', handleReturnToPage);
      document.removeEventListener('visibilitychange', handleReturnToPage);
    };
  }, [locationMode, gpsError, runGeolocationAttempt]);

  const handleDetectGps = () => {
    runGeolocationAttempt(0);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-medium text-stone-700 dark:text-zinc-300">
          موقع التوصيل داخل {zoneName}
        </span>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setGpsError(null);
            clearScheduledRetries();
            onChangeMode('gps');
          }}
          className={`h-11 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
            locationMode === 'gps'
              ? 'border-[#C84300] bg-[#C84300]/10 dark:bg-[#C84300]/20 text-[#C84300] dark:text-[#FF7A33]'
              : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800'
          }`}
        >
          <LocateFixed className="w-3.5 h-3.5 shrink-0" />
          <span>تحديد عبر الخريطة (GPS)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setGpsError(null);
            clearScheduledRetries();
            onChangeMode('manual');
          }}
          className={`h-11 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
            locationMode === 'manual'
              ? 'border-[#C84300] bg-[#C84300]/10 dark:bg-[#C84300]/20 text-[#C84300] dark:text-[#FF7A33]'
              : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800'
          }`}
        >
          <PenLine className="w-3.5 h-3.5 shrink-0" />
          <span>كتابة العنوان بالتفصيل</span>
        </button>
      </div>

      {locationMode === 'gps' ? (
        <div className="space-y-3 rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800/60 p-3">
          <button
            type="button"
            onClick={handleDetectGps}
            disabled={locating}
            className="w-full h-10 px-3 rounded-lg bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white disabled:bg-stone-400 dark:disabled:bg-zinc-700 text-white dark:text-zinc-950 dark:disabled:text-zinc-400 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <LocateFixed className="w-4 h-4 shrink-0" />
            <span>
              {locating
                ? retryCount > 0
                  ? `جاري إعادة المحاولة (${retryCount}/${MAX_GEO_AUTO_RETRIES})...`
                  : 'جاري التقاط موقعك عبر GPS...'
                : 'تحديد موقعي التلقائي (GPS)'}
            </span>
          </button>

          {gpsError && (
            <div
              role="alert"
              className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 p-3 text-xs text-amber-950 dark:text-amber-100 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">{gpsError.title}</p>
                  <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                    {gpsError.message}
                  </p>
                  {autoRetrySecondsLeft !== null && (
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 tabular-nums flex items-center gap-1.5 pt-0.5">
                      <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                      <span>
                        إعادة محاولة تلقائية ({retryCount}/{MAX_GEO_AUTO_RETRIES})
                        خلال {autoRetrySecondsLeft} ث...
                      </span>
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleDetectGps}
                  className="px-2.5 py-1.5 rounded-md bg-amber-900 dark:bg-amber-600 hover:bg-amber-800 dark:hover:bg-amber-500 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  إعادة المحاولة الآن
                </button>
                {autoRetrySecondsLeft !== null && (
                  <button
                    type="button"
                    onClick={clearScheduledRetries}
                    className="px-2.5 py-1.5 rounded-md border border-amber-400 dark:border-amber-700 bg-white/80 dark:bg-zinc-900 text-amber-950 dark:text-amber-200 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    إيقاف المحاولة التلقائية
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setGpsError(null);
                    clearScheduledRetries();
                    onChangeMode('manual');
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-amber-400 dark:border-amber-700 bg-white dark:bg-zinc-900 hover:bg-amber-100 dark:hover:bg-zinc-800 text-amber-950 dark:text-amber-200 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  التبديل لكتابة العنوان
                </button>
              </div>
            </div>
          )}

          {hasMapsKey ? (
            <div className="w-full h-56 rounded-lg overflow-hidden border border-stone-300 dark:border-zinc-700 bg-stone-200 dark:bg-zinc-800">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                colorScheme={isDark ? 'DARK' : 'LIGHT'}
                defaultCenter={coordinates || DEFAULT_AMREYA_CENTER}
                defaultZoom={coordinates ? 16 : 13}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={false}
                onClick={(ev) => {
                  const latLng = ev.detail.latLng;
                  if (latLng) {
                    onChangeCoordinates({
                      lat: Number(latLng.lat.toFixed(6)),
                      lng: Number(latLng.lng.toFixed(6)),
                    });
                    setGpsError(null);
                    clearScheduledRetries();
                  }
                }}
              >
                <MapViewportSync
                  targetCenter={coordinates}
                  panTrigger={panTrigger}
                />
                {coordinates && (
                  <AdvancedMarker
                    position={coordinates}
                    draggable={true}
                    title="موقع التوصيل المحدد"
                    onDragEnd={(ev) => {
                      if (ev.latLng) {
                        onChangeCoordinates({
                          lat: Number(ev.latLng.lat().toFixed(6)),
                          lng: Number(ev.latLng.lng().toFixed(6)),
                        });
                      }
                    }}
                  >
                    <Pin
                      background="#C84300"
                      borderColor="#9A3400"
                      glyphColor="#FFFFFF"
                    />
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </div>
          ) : (
            <div className="rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 text-xs text-stone-600 dark:text-zinc-300 text-center">
              الخريطة غير متاحة حالياً، يمكنك استخدام زر تحديد GPS أعلاه أو
              التحويل إلى كتابة العنوان بالتفصيل.
            </div>
          )}

          {coordinates ? (
            <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-md px-3 py-2">
              <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  تم تثبيت موقعك لإرساله مباشرة لمندوب التوصيل
                </p>
                <p
                  className="text-[11px] text-emerald-700 dark:text-emerald-300 tabular-nums"
                  dir="ltr"
                >
                  {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-stone-600 dark:text-zinc-400 leading-relaxed">
              اضغط على زر التحديد التلقائي أو انقر مباشرة على الخريطة لتثبيت
              دبوس موقعك وإرساله لمسار المندوب.
            </p>
          )}

          <div>
            <label
              htmlFor="checkout-gps-landmark"
              className="block text-[11px] font-medium text-stone-600 dark:text-zinc-300 mb-1"
            >
              تفاصيل إضافية للمندوب (اختياري: رقم العمارة، الدور، علامة مميزة)
            </label>
            <input
              id="checkout-gps-landmark"
              type="text"
              value={address}
              onChange={(e) => onChangeAddress(e.target.value)}
              placeholder="مثال: عمارة 12، الدور الثالث، بجوار صيدلية..."
              className="w-full h-10 px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
            />
          </div>
        </div>
      ) : (
        <div>
          <label
            htmlFor="checkout-address"
            className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
          >
            العنوان بالتفصيل داخل {zoneName}
          </label>
          <input
            id="checkout-address"
            type="text"
            required
            value={address}
            onChange={(e) => onChangeAddress(e.target.value)}
            placeholder="الشارع، رقم العمارة، الدور، أقرب علامة مميزة"
            className="w-full h-11 px-3.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
          />
        </div>
      )}
    </div>
  );
}
