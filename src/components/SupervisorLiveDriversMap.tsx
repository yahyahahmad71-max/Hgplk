import { useEffect, useMemo, useRef, useState } from 'react';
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
  Crosshair,
  LocateFixed,
  MapPin,
  Maximize2,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { DriverLiveLocation, LatLngCoords, Order } from '../types';

const DEFAULT_AMREYA_CENTER: LatLngCoords = { lat: 31.0124, lng: 29.7966 };
const STALE_THRESHOLD_MS = 2 * 60 * 1000;

type DriverFilterMode = 'all' | 'delivering' | 'available';

export type FleetStreamStatus =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'error';

interface EnrichedDriverMarker extends DriverLiveLocation {
  activeOrder: Order | null;
  isRecent: boolean;
  statusCategory: 'delivering' | 'available' | 'offline';
}

function getStageArabicLabel(stage?: string): string {
  switch (stage) {
    case 'heading_to_restaurant':
      return 'متجه إلى المطعم';
    case 'picked_up':
    case 'heading_to_customer':
      return 'في الطريق للعميل';
    case 'delivered':
      return 'تم التسليم';
    default:
      return 'في توصيل طلب';
  }
}

function formatRelativeSeconds(updatedAtIso: string, nowMs: number): string {
  const updatedMs = new Date(updatedAtIso).getTime();
  if (!Number.isFinite(updatedMs)) return 'الآن';
  const diffSec = Math.max(0, Math.round((nowMs - updatedMs) / 1000));
  if (diffSec < 8) return 'الآن';
  if (diffSec < 60) return `منذ ${diffSec} ث`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.floor(mins / 60);
  return `منذ ${hours} س`;
}

function MapViewportController({
  focusTarget,
  focusNonce,
  fitBoundsPoints,
  fitAllNonce,
}: {
  focusTarget: LatLngCoords | null;
  focusNonce: number;
  fitBoundsPoints: LatLngCoords[];
  fitAllNonce: number;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const focusTargetRef = useRef(focusTarget);
  const fitPointsRef = useRef(fitBoundsPoints);

  useEffect(() => {
    focusTargetRef.current = focusTarget;
    fitPointsRef.current = fitBoundsPoints;
  });

  useEffect(() => {
    if (!map || focusNonce === 0 || !focusTargetRef.current) return;
    map.panTo(focusTargetRef.current);
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < 15) {
      map.setZoom(15);
    }
  }, [map, focusNonce]);

  useEffect(() => {
    if (!map || !coreLib || fitAllNonce === 0) return;
    const points = fitPointsRef.current;
    if (points.length === 0) {
      map.panTo(DEFAULT_AMREYA_CENTER);
      map.setZoom(13);
      return;
    }
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(15);
      return;
    }
    const bounds = new coreLib.LatLngBounds();
    points.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds, 64);
  }, [map, coreLib, fitAllNonce]);

  return null;
}

function DriverPinMarker({
  driver,
  isSelected,
  nowMs,
  onSelect,
  onClose,
}: {
  driver: EnrichedDriverMarker;
  isSelected: boolean;
  nowMs: number;
  onSelect: (phone: string) => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinColors =
    driver.statusCategory === 'delivering'
      ? { bg: '#C84300', border: '#9A3400' }
      : driver.statusCategory === 'available'
        ? { bg: '#059669', border: '#047857' }
        : { bg: '#52525B', border: '#3F3F46' };

  const activeStageText = driver.activeOrder
    ? getStageArabicLabel(driver.activeOrder.driverStage)
    : driver.activeOrderStage
      ? getStageArabicLabel(driver.activeOrderStage)
      : null;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: driver.lat, lng: driver.lng }}
        title={`${driver.name} (${driver.vehicleType})`}
        onClick={() => onSelect(driver.phone)}
        zIndex={isSelected ? 30 : driver.statusCategory === 'delivering' ? 20 : 10}
      >
        <Pin
          background={pinColors.bg}
          borderColor={pinColors.border}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1.05}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={290}
          onCloseClick={onClose}
        >
          <div className="text-right space-y-2 p-1 text-[#18181B]" dir="rtl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold leading-tight">{driver.name}</p>
                <p className="text-[11px] text-stone-600 mt-0.5">
                  {driver.vehicleType} ·{' '}
                  <span dir="ltr" className="tabular-nums">
                    {driver.phone}
                  </span>
                </p>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                  driver.statusCategory === 'delivering'
                    ? 'bg-orange-100 text-[#9A3400]'
                    : driver.statusCategory === 'available'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-stone-200 text-stone-700'
                }`}
              >
                {driver.statusCategory === 'delivering'
                  ? 'في توصيل'
                  : driver.statusCategory === 'available'
                    ? 'متاح متصل'
                    : 'غير نشط'}
              </span>
            </div>

            {(driver.activeOrder || driver.activeOrderId) && (
              <div className="rounded-md bg-stone-100 px-2.5 py-1.5 text-[11px] space-y-0.5 border border-stone-200">
                <p className="font-bold text-[#C84300]">
                  طلب #{driver.activeOrder?.id || driver.activeOrderId}
                  {activeStageText ? ` · ${activeStageText}` : ''}
                </p>
                {(driver.activeOrder?.restaurantName || driver.restaurantName) && (
                  <p className="text-stone-700">
                    المطعم:{' '}
                    {driver.activeOrder?.restaurantName || driver.restaurantName}
                  </p>
                )}
                {(driver.activeOrder?.zoneName || driver.customerZone) && (
                  <p className="text-stone-600">
                    الوجهة:{' '}
                    {driver.activeOrder?.zoneName || driver.customerZone}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-500 pt-1 border-t border-stone-200 tabular-nums">
              <span>
                آخر تحديث: {formatRelativeSeconds(driver.updatedAtIso, nowMs)}
              </span>
              {typeof driver.accuracyMeters === 'number' && (
                <span>دقة ±{driver.accuracyMeters} م</span>
              )}
              {typeof driver.speedKmh === 'number' && driver.speedKmh > 0 && (
                <span>{driver.speedKmh} كم/س</span>
              )}
            </div>

            <p
              dir="ltr"
              className="text-[10px] text-stone-400 tabular-nums text-left"
            >
              {driver.lat.toFixed(5)}, {driver.lng.toFixed(5)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function DestinationPinMarker({
  position,
  customerName,
  zoneName,
  address,
}: {
  position: LatLngCoords;
  customerName: string;
  zoneName: string;
  address: string;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`وجهة العميل: ${customerName}`}
        onClick={() => setOpen(true)}
      >
        <Pin
          background="#18181B"
          borderColor="#09090B"
          glyphColor="#FBBF24"
          scale={0.95}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={240}
          onCloseClick={() => setOpen(false)}
        >
          <div className="text-right space-y-0.5 p-0.5 text-[#18181B]" dir="rtl">
            <p className="text-xs font-bold">وجهة العميل: {customerName}</p>
            <p className="text-[11px] text-stone-600">
              {zoneName} — {address}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface SupervisorLiveDriversMapProps {
  drivers: DriverLiveLocation[];
  orders: Order[];
  hasMapsKey: boolean;
  isDark: boolean;
  streamStatus: FleetStreamStatus;
  selectedDriverPhone: string | null;
  focusNonce: number;
  onSelectDriver: (phone: string | null, shouldPan?: boolean) => void;
  onManualRefresh: () => void;
  refreshing?: boolean;
}

export function SupervisorLiveDriversMap({
  drivers,
  orders,
  hasMapsKey,
  isDark,
  streamStatus,
  selectedDriverPhone,
  focusNonce,
  onSelectDriver,
  onManualRefresh,
  refreshing = false,
}: SupervisorLiveDriversMapProps) {
  const [filterMode, setFilterMode] = useState<DriverFilterMode>('all');
  const [fitAllNonce, setFitAllNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const didInitialFitRef = useRef(false);

  // Relative timestamp ticker for "منذ X ث" labels (does not mutate coordinates)
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  const enrichedDrivers = useMemo<EnrichedDriverMarker[]>(() => {
    return drivers
      .map((driver) => {
        const activeOrder =
          orders.find(
            (o) =>
              o.assignedDriverPhone === driver.phone && o.status !== 'delivered'
          ) || null;
        const updatedMs = new Date(driver.updatedAtIso).getTime();
        const isRecent =
          Number.isFinite(updatedMs) && nowMs - updatedMs <= STALE_THRESHOLD_MS;

        let statusCategory: EnrichedDriverMarker['statusCategory'] = 'offline';
        if (driver.isOnline && (activeOrder || driver.activeOrderId)) {
          statusCategory = 'delivering';
        } else if (driver.isOnline && isRecent) {
          statusCategory = 'available';
        } else if (driver.isOnline) {
          statusCategory = 'available';
        }

        return {
          ...driver,
          activeOrder,
          isRecent,
          statusCategory,
        };
      })
      .sort((a, b) => {
        if (a.statusCategory === 'delivering' && b.statusCategory !== 'delivering') {
          return -1;
        }
        if (b.statusCategory === 'delivering' && a.statusCategory !== 'delivering') {
          return 1;
        }
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return (
          new Date(b.updatedAtIso).getTime() -
          new Date(a.updatedAtIso).getTime()
        );
      });
  }, [drivers, orders, nowMs]);

  const filteredDrivers = useMemo(() => {
    if (filterMode === 'delivering') {
      return enrichedDrivers.filter((d) => d.statusCategory === 'delivering');
    }
    if (filterMode === 'available') {
      return enrichedDrivers.filter((d) => d.statusCategory === 'available');
    }
    return enrichedDrivers;
  }, [enrichedDrivers, filterMode]);

  const activeDriversCount = useMemo(
    () => enrichedDrivers.filter((d) => d.isOnline).length,
    [enrichedDrivers]
  );

  const deliveringCount = useMemo(
    () =>
      enrichedDrivers.filter((d) => d.statusCategory === 'delivering').length,
    [enrichedDrivers]
  );

  useEffect(() => {
    if (!didInitialFitRef.current && filteredDrivers.length > 0) {
      didInitialFitRef.current = true;
      setFitAllNonce((n) => n + 1);
    }
  }, [filteredDrivers.length]);

  const selectedDriver = useMemo(
    () =>
      enrichedDrivers.find((d) => d.phone === selectedDriverPhone) || null,
    [enrichedDrivers, selectedDriverPhone]
  );

  const selectedFocusCoords = useMemo<LatLngCoords | null>(
    () =>
      selectedDriver
        ? { lat: selectedDriver.lat, lng: selectedDriver.lng }
        : null,
    [selectedDriver]
  );

  const fitBoundsPoints = useMemo<LatLngCoords[]>(
    () => filteredDrivers.map((d) => ({ lat: d.lat, lng: d.lng })),
    [filteredDrivers]
  );

  const selectedDestinationCoords =
    selectedDriver?.activeOrder?.coordinates || null;

  return (
    <section
      id="supervisor-live-map"
      aria-label="خريطة تتبع المناديب النشطين في الوقت الفعلي"
      className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100 flex items-center gap-2">
              <Navigation className="w-4 h-4 text-[#C84300] dark:text-[#FF7A33]" />
              <span>خريطة تتبع المناديب النشطين</span>
            </h2>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                streamStatus === 'live'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : streamStatus === 'error'
                    ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              }`}
            >
              <Radio
                className={`w-3 h-3 ${
                  streamStatus === 'live' ? 'animate-pulse' : ''
                }`}
              />
              <span>
                {streamStatus === 'live'
                  ? 'بث مباشر في الوقت الفعلي'
                  : streamStatus === 'reconnecting'
                    ? 'جاري إعادة الاتصال...'
                    : streamStatus === 'error'
                      ? 'تعذر البث المباشر'
                      : 'جاري الاتصال بالبث...'}
              </span>
            </span>
          </div>

          <p className="text-xs text-stone-600 dark:text-zinc-400 tabular-nums">
            نشطون على الخريطة: {activeDriversCount} · في توصيل طلبات:{' '}
            {deliveringCount} · إجمالي المسجلين: {enrichedDrivers.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="تصفية المناديب على الخريطة"
            className="inline-flex rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 p-0.5 text-xs"
          >
            {(
              [
                { id: 'all', label: `الكل (${enrichedDrivers.length})` },
                { id: 'delivering', label: `في توصيل (${deliveringCount})` },
                {
                  id: 'available',
                  label: `متاحون (${
                    enrichedDrivers.filter(
                      (d) => d.statusCategory === 'available'
                    ).length
                  })`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filterMode === tab.id}
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-white dark:bg-zinc-800 text-[#18181B] dark:text-zinc-100 shadow-xs'
                    : 'text-stone-600 dark:text-zinc-400 hover:text-[#18181B] dark:hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFitAllNonce((n) => n + 1)}
            disabled={filteredDrivers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-xs font-semibold text-[#18181B] dark:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>توسيط الكل</span>
          </button>

          <button
            type="button"
            onClick={onManualRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-[#18181B] dark:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Main Split: Map Canvas (8 cols) + Live Roster (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative">
          {hasMapsKey ? (
            <div className="w-full h-[380px] sm:h-[440px] bg-stone-100 dark:bg-zinc-800 relative">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={[
                  'gmp_mcp_codeassist_v1_aistudio',
                ]}
                colorScheme={isDark ? 'DARK' : 'LIGHT'}
                defaultCenter={DEFAULT_AMREYA_CENTER}
                defaultZoom={13}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
              >
                <MapViewportController
                  focusTarget={selectedFocusCoords}
                  focusNonce={focusNonce}
                  fitBoundsPoints={fitBoundsPoints}
                  fitAllNonce={fitAllNonce}
                />

                {filteredDrivers.map((driver) => (
                  <DriverPinMarker
                    key={driver.phone}
                    driver={driver}
                    isSelected={selectedDriverPhone === driver.phone}
                    nowMs={nowMs}
                    onSelect={(phone) => onSelectDriver(phone, true)}
                    onClose={() => onSelectDriver(null, false)}
                  />
                ))}

                {selectedDriver?.activeOrder && selectedDestinationCoords && (
                  <DestinationPinMarker
                    position={selectedDestinationCoords}
                    customerName={selectedDriver.activeOrder.customerName}
                    zoneName={selectedDriver.activeOrder.zoneName}
                    address={selectedDriver.activeOrder.address}
                  />
                )}
              </GoogleMap>

              {/* Map Legend Overlay */}
              <div className="absolute bottom-3 right-3 z-10 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border border-stone-200 dark:border-zinc-700 rounded-lg px-3 py-2 flex flex-wrap items-center gap-3 text-[11px] font-medium text-stone-700 dark:text-zinc-200 shadow-sm">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C84300]" />
                  <span>في توصيل</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  <span>متاح متصل</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
                  <span>آخر موقع</span>
                </span>
              </div>

              {filteredDrivers.length === 0 && (
                <div className="absolute top-3 left-3 right-3 z-10 pointer-events-none flex justify-center">
                  <div className="bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border border-stone-200 dark:border-zinc-700 rounded-lg px-4 py-2.5 text-xs text-stone-700 dark:text-zinc-200 shadow-sm text-center max-w-md">
                    لا توجد مواقع GPS نشطة مطابقة حالياً — بمجرد فتح بوابة المندوب
                    وتفعيل الموقع سيظهر المندوب هنا تلقائياً في الوقت الفعلي.
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-[340px] flex flex-col items-center justify-center p-6 text-center bg-stone-50 dark:bg-zinc-950 text-xs text-stone-600 dark:text-zinc-400 space-y-2">
              <MapPin className="w-6 h-6 text-stone-400" />
              <p className="font-semibold text-[#18181B] dark:text-zinc-200">
                خريطة Google Maps غير متاحة حالياً لعدم توفر مفتاح API.
              </p>
              <p>
                يمكنك متابعة إحداثيات المناديب النشطين في القائمة الجانبية
                لحظياً.
              </p>
            </div>
          )}
        </div>

        {/* Live Drivers Roster Side Panel */}
        <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-r border-stone-200 dark:border-zinc-800 flex flex-col max-h-[440px]">
          <div className="px-4 py-3 bg-stone-50 dark:bg-zinc-950/60 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between text-xs">
            <span className="font-bold text-[#18181B] dark:text-zinc-100">
              المناديب المتصلون ({filteredDrivers.length})
            </span>
            <span className="text-[11px] text-stone-500 dark:text-zinc-400">
              اضغط للتتبع على الخريطة
            </span>
          </div>

          {filteredDrivers.length === 0 ? (
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-2">
              <Truck
                className="w-7 h-7 text-stone-400 dark:text-zinc-600"
                strokeWidth={1.5}
              />
              <p className="text-xs font-semibold text-[#18181B] dark:text-zinc-200">
                في انتظار إشارات GPS من المناديب
              </p>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400 leading-relaxed">
                افتح بوابة المندوب من حساب مندوب مع السماح بالموقع الجغرافي
                لمشاهدة تحركه المباشر هنا لحظة بلحظة.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-stone-200 dark:divide-zinc-800">
              {filteredDrivers.map((driver) => {
                const isSelected = selectedDriverPhone === driver.phone;
                return (
                  <button
                    key={driver.phone}
                    type="button"
                    onClick={() => onSelectDriver(driver.phone, true)}
                    className={`w-full text-right px-4 py-3.5 transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-[#C84300]/10 dark:bg-[#FF7A33]/10'
                        : 'hover:bg-stone-50 dark:hover:bg-zinc-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            driver.statusCategory === 'delivering'
                              ? 'bg-[#C84300]'
                              : driver.statusCategory === 'available'
                                ? 'bg-emerald-600'
                                : 'bg-zinc-400'
                          }`}
                        />
                        <span className="font-display text-sm font-bold text-[#18181B] dark:text-zinc-100 truncate">
                          {driver.name}
                        </span>
                      </div>
                      <span className="text-[11px] text-stone-500 dark:text-zinc-400 tabular-nums shrink-0">
                        {formatRelativeSeconds(driver.updatedAtIso, nowMs)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-zinc-300">
                      <span>{driver.vehicleType}</span>
                      <span
                        dir="ltr"
                        className="inline-flex items-center gap-1 tabular-nums text-stone-500 dark:text-zinc-400"
                      >
                        <Phone className="w-3 h-3" />
                        {driver.phone}
                      </span>
                    </div>

                    {driver.activeOrder || driver.activeOrderId ? (
                      <div className="text-[11px] font-semibold text-[#C84300] dark:text-[#FF7A33] flex items-center gap-1.5">
                        <LocateFixed className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          طلب #{driver.activeOrder?.id || driver.activeOrderId}{' '}
                          ·{' '}
                          {getStageArabicLabel(
                            driver.activeOrder?.driverStage ||
                              driver.activeOrderStage
                          )}
                        </span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <Crosshair className="w-3 h-3 shrink-0" />
                        <span>
                          {driver.isOnline
                            ? 'متاح ومتصل عبر GPS'
                            : 'تم تسجيل الخروج'}
                        </span>
                      </div>
                    )}

                    <p
                      dir="ltr"
                      className="text-[10px] text-stone-400 dark:text-zinc-500 tabular-nums text-left"
                    >
                      {driver.lat.toFixed(5)}, {driver.lng.toFixed(5)}
                      {typeof driver.accuracyMeters === 'number'
                        ? ` (±${driver.accuracyMeters}m)`
                        : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
