import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Home,
  LocateFixed,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  Phone,
  PlusCircle,
  RotateCcw,
  Settings,
  Star,
  TrendingUp,
  Truck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  CashSettlementRecord,
  DeliveryZone,
  DriverDeliveryStage,
  LatLngCoords,
  Order,
  OrderStatus,
  Restaurant,
  UserAccount,
} from '../types';
import { DeliveryCompletionModal } from './DeliveryCompletionModal';
import { DriverRouteMap } from './DriverRouteMap';
import { ThemeToggleButton } from './ThemeToggleButton';
import { ContinuousGeoState } from '../hooks/useContinuousGeolocation';

type DriverNavTab = 'home' | 'wallet' | 'earnings' | 'settings';

interface RolePortalViewProps {
  user: UserAccount;
  orders: Order[];
  restaurants: Restaurant[];
  zones?: DeliveryZone[];
  settlements?: CashSettlementRecord[];
  hasMapsKey: boolean;
  isDark: boolean;
  initialDriverCoords?: LatLngCoords | null;
  liveGeo?: ContinuousGeoState;
  onToggleTheme: () => void;
  onUpdateOrderStatus: (orderId: string, nextStatus: OrderStatus) => void;
  onAcceptOrder?: (orderId: string) => void;
  onRejectOrder?: (orderId: string) => void;
  onRestoreRejectedOrder?: (orderId: string) => void;
  onDriverStageChange?: (
    orderId: string,
    nextStage: DriverDeliveryStage,
    completion?: {
      rating: number;
      tipAmount: number;
      deliveryNote?: string;
    }
  ) => void;
  onCreateDemoOrder?: () => void;
  onUpdateUserProfile?: (updates: {
    name?: string;
    zoneId?: string;
    vehicleType?: string;
  }) => void;
  onDriverLivePosition?: (
    coords: LatLngCoords,
    meta: {
      accuracyMeters?: number;
      heading?: number | null;
      speedKmh?: number | null;
    }
  ) => void;
  onLogout: () => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  confirmed: 'تم تأكيد الطلب',
  preparing: 'جاري التحضير بالمطعم',
  on_the_way: 'المندوب في الطريق',
  delivered: 'تم التوصيل',
};

const DRIVER_EXECUTION_STAGES = [
  { id: 'heading_to_restaurant', label: 'التوجه للمطعم' },
  { id: 'picked_up', label: 'استلام الطلب' },
  { id: 'heading_to_customer', label: 'التوجه للعميل' },
  { id: 'delivered', label: 'تأكيد التسليم' },
] as const;

const DRIVER_SIDEBAR_ITEMS: {
  id: DriverNavTab;
  label: string;
  icon: typeof Home;
}[] = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'wallet', label: 'المحفظة', icon: Wallet },
  { id: 'earnings', label: 'الأرباح', icon: TrendingUp },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

const VEHICLE_OPTIONS = [
  'دراجة نارية',
  'اسكوتر كهربائي',
  'سيارة',
  'دراجة هوائية',
];

function getDriverStageProgress(order: Order): {
  completedCount: number;
  activeStepIndex: number;
  isToCustomerPhase: boolean;
} {
  if (order.driverStage === 'delivered' || order.status === 'delivered') {
    return {
      completedCount: 4,
      activeStepIndex: 3,
      isToCustomerPhase: true,
    };
  }
  if (
    order.driverStage === 'heading_to_customer' ||
    order.driverStage === 'picked_up' ||
    order.status === 'on_the_way'
  ) {
    return {
      completedCount: 2,
      activeStepIndex: 2,
      isToCustomerPhase: true,
    };
  }
  return {
    completedCount: 0,
    activeStepIndex: 0,
    isToCustomerPhase: false,
  };
}

function isDeliveredToday(order: Order, now: Date): boolean {
  if (order.status !== 'delivered') return false;
  if (order.deliveredAtIso) {
    const d = new Date(order.deliveredAtIso);
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }
  return order.createdAt.startsWith('اليوم');
}

function isDeliveredThisWeek(order: Order, now: Date): boolean {
  if (order.status !== 'delivered') return false;
  if (order.deliveredAtIso) {
    const d = new Date(order.deliveredAtIso);
    const startOfWeek = new Date(now);
    const dayOfWeek = (now.getDay() + 1) % 7; // Saturday = 0 in Egypt week
    startOfWeek.setDate(now.getDate() - dayOfWeek);
    startOfWeek.setHours(0, 0, 0, 0);
    return d >= startOfWeek && d <= now;
  }
  return order.createdAt.startsWith('اليوم');
}

export function RolePortalView({
  user,
  orders,
  restaurants,
  zones = [],
  settlements = [],
  hasMapsKey,
  isDark,
  initialDriverCoords = null,
  liveGeo,
  onToggleTheme,
  onUpdateOrderStatus,
  onAcceptOrder,
  onRejectOrder,
  onRestoreRejectedOrder,
  onDriverStageChange,
  onCreateDemoOrder,
  onUpdateUserProfile,
  onDriverLivePosition,
  onLogout,
}: RolePortalViewProps) {
  const isRestaurant = user.role === 'restaurant';
  const [selectedDriverOrderId, setSelectedDriverOrderId] = useState<
    string | null
  >(null);
  const [showRejectedOrders, setShowRejectedOrders] = useState(false);
  const [activeDriverTab, setActiveDriverTab] = useState<DriverNavTab>('home');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [completingOrderId, setCompletingOrderId] = useState<string | null>(
    null
  );

  // Settings tab local form state
  const [profileName, setProfileName] = useState(user.name);
  const [profileZoneId, setProfileZoneId] = useState(user.zoneId);
  const [profileVehicle, setProfileVehicle] = useState(
    user.vehicleType || 'دراجة نارية'
  );

  useEffect(() => {
    setProfileName(user.name);
    setProfileZoneId(user.zoneId);
    setProfileVehicle(user.vehicleType || 'دراجة نارية');
  }, [user.name, user.zoneId, user.vehicleType]);

  const managedRestaurant = isRestaurant
    ? restaurants.find((r) => r.id === user.restaurantId) || restaurants[0]
    : null;

  const restaurantActiveOrders = isRestaurant
    ? orders.filter(
        (o) =>
          o.status !== 'delivered' &&
          (!user.restaurantId ||
            o.restaurantId === user.restaurantId ||
            o.restaurantName === user.name)
      )
    : [];

  const restaurantCompletedOrders = isRestaurant
    ? orders.filter(
        (o) =>
          o.status === 'delivered' &&
          (!user.restaurantId ||
            o.restaurantId === user.restaurantId ||
            o.restaurantName === user.name)
      )
    : [];

  const myActiveDriverOrders = !isRestaurant
    ? orders.filter(
        (o) => o.assignedDriverPhone === user.phone && o.status !== 'delivered'
      )
    : [];

  const availableDriverOrders = !isRestaurant
    ? orders.filter(
        (o) =>
          !o.assignedDriverPhone &&
          o.status !== 'delivered' &&
          !(o.rejectedByDrivers || []).includes(user.phone)
      )
    : [];

  const rejectedDriverOrders = !isRestaurant
    ? orders.filter(
        (o) =>
          o.status !== 'delivered' &&
          (o.rejectedByDrivers || []).includes(user.phone)
      )
    : [];

  const completedOrders = isRestaurant
    ? restaurantCompletedOrders
    : orders.filter(
        (o) =>
          o.status === 'delivered' &&
          (!o.assignedDriverPhone || o.assignedDriverPhone === user.phone)
      );

  const activeRouteOrder =
    !isRestaurant && myActiveDriverOrders.length > 0
      ? myActiveDriverOrders.find((o) => o.id === selectedDriverOrderId) ||
        myActiveDriverOrders[0]
      : null;

  const activeRouteRestaurant = activeRouteOrder
    ? restaurants.find(
        (r) =>
          r.id === activeRouteOrder.restaurantId ||
          r.name === activeRouteOrder.restaurantName
      ) || null
    : null;

  const completingOrder =
    completingOrderId !== null
      ? orders.find((o) => o.id === completingOrderId) || null
      : null;

  const now = useMemo(() => new Date(), [orders.length]);

  const todayFormattedDate = useMemo(
    () =>
      now.toLocaleDateString('ar-EG', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    [now]
  );

  const weekRangeLabel = useMemo(() => {
    const startOfWeek = new Date(now);
    const dayOfWeek = (now.getDay() + 1) % 7;
    startOfWeek.setDate(now.getDate() - dayOfWeek);
    const startStr = startOfWeek.toLocaleDateString('ar-EG', {
      day: 'numeric',
      month: 'short',
    });
    const endStr = now.toLocaleDateString('ar-EG', {
      day: 'numeric',
      month: 'short',
    });
    return `${startStr} – ${endStr}`;
  }, [now]);

  const driverSettlements = useMemo(
    () => settlements.filter((s) => s.driverPhone === user.phone),
    [settlements, user.phone]
  );

  const earningsMetrics = useMemo(() => {
    const todayOrders = completedOrders.filter((o) =>
      isDeliveredToday(o, now)
    );
    const weekOrders = completedOrders.filter((o) =>
      isDeliveredThisWeek(o, now)
    );
    const unsettledOrders = completedOrders.filter((o) => !o.cashSettledAtIso);
    const settledOrders = completedOrders.filter((o) =>
      Boolean(o.cashSettledAtIso)
    );

    const dailyTipsTotal = todayOrders.reduce(
      (sum, o) => sum + (o.tipAmount ?? 0),
      0
    );
    const weeklyDeliveryFeesTotal = weekOrders.reduce(
      (sum, o) => sum + o.deliveryFee,
      0
    );
    const totalAllDeliveryFees = completedOrders.reduce(
      (sum, o) => sum + o.deliveryFee,
      0
    );
    const totalAllTips = completedOrders.reduce(
      (sum, o) => sum + (o.tipAmount ?? 0),
      0
    );

    // Current active balance & cash-in-hand (cleared to 0 when Supervisor settles)
    const currentDriverBalance = unsettledOrders.reduce(
      (sum, o) => sum + o.deliveryFee + (o.tipAmount ?? 0),
      0
    );
    const currentCashInHand = unsettledOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((sum, o) => sum + o.total, 0);

    // Settled / deducted totals
    const settledCashTotal = settledOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((sum, o) => sum + o.total, 0);
    const settledBalanceTotal = settledOrders.reduce(
      (sum, o) => sum + o.deliveryFee + (o.tipAmount ?? 0),
      0
    );

    const cashOrderCollections = completedOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((sum, o) => sum + o.total, 0);

    const ratedOrders = completedOrders.filter(
      (o) => typeof o.deliveryRating === 'number' && o.deliveryRating > 0
    );
    const averageRating =
      ratedOrders.length > 0
        ? (
            ratedOrders.reduce((s, o) => s + (o.deliveryRating ?? 0), 0) /
            ratedOrders.length
          ).toFixed(1)
        : null;

    return {
      dailyTipsTotal,
      weeklyDeliveryFeesTotal,
      todayOrdersCount: todayOrders.length,
      weekOrdersCount: weekOrders.length,
      totalAllDeliveryFees,
      totalAllTips,
      totalNetEarnings: totalAllDeliveryFees + totalAllTips,
      currentDriverBalance,
      currentCashInHand,
      settledCashTotal,
      settledBalanceTotal,
      cashOrderCollections,
      averageRating,
      ratedCount: ratedOrders.length,
    };
  }, [completedOrders, now]);

  const scrollToRouteMap = () => {
    const mapEl = document.getElementById('driver-route-map');
    if (mapEl) {
      mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectRouteOrder = (orderId: string) => {
    setSelectedDriverOrderId(orderId);
    scrollToRouteMap();
  };

  const handleAcceptDriverOrderClick = (orderId: string) => {
    onAcceptOrder?.(orderId);
    setSelectedDriverOrderId(orderId);
    setActiveDriverTab('home');
    window.setTimeout(scrollToRouteMap, 60);
  };

  const handleSelectDriverTab = (tab: DriverNavTab) => {
    setActiveDriverTab(tab);
    setMobileSidebarOpen(false);
  };

  const handleSaveDriverSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = profileName.trim();
    if (cleanName.length < 2) return;
    onUpdateUserProfile?.({
      name: cleanName,
      zoneId: profileZoneId,
      vehicleType: profileVehicle,
    });
  };

  // Restaurant Portal Layout (Preserved)
  if (isRestaurant) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100">
        <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border-b border-stone-200 dark:border-zinc-800">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
            <a
              href="#portal-top"
              className="font-display text-2xl font-bold tracking-tight text-[#18181B] dark:text-zinc-100 whitespace-nowrap shrink-0"
            >
              هاتلي
            </a>

            <nav
              aria-label="تنقل لوحة التحكم"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600 dark:text-zinc-300"
            >
              <a
                href="#active-orders"
                className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
              >
                الطلبات الواردة
              </a>
              <a
                href="#completed-orders"
                className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
              >
                الطلبات المكتملة
              </a>
              <a
                href="#kitchen-menu"
                className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
              >
                قائمة المطعم
              </a>
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-2 bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-950 text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </header>

        <main
          id="portal-top"
          className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-12"
        >
          <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-stone-200 dark:border-zinc-800">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#C84300] dark:text-[#FF7A33]">
                بوابة شريك المطعم · {managedRestaurant?.name || user.name}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
                أهلاً، {user.name}
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-300 tabular-nums">
                رقم الحساب: <span dir="ltr">{user.phone}</span> · الطلبات
                النشطة: {restaurantActiveOrders.length} · المكتملة:{' '}
                {completedOrders.length}
              </p>
            </div>
          </section>

          <section id="active-orders" className="space-y-5">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#18181B] dark:text-zinc-100">
              الطلبات الواردة قيد المتابعة
            </h2>

            {restaurantActiveOrders.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-10 text-center">
                <ChefHat
                  className="w-8 h-8 text-stone-400 dark:text-zinc-500 mx-auto mb-3"
                  strokeWidth={1.5}
                />
                <p className="font-display text-base font-semibold text-[#18181B] dark:text-zinc-100 mb-1">
                  لا توجد طلبات نشطة حالياً
                </p>
                <p className="text-sm text-stone-600 dark:text-zinc-300">
                  عند إرسال أي عميل لطلب جديد من واجهة العملاء، سيظهر هنا فوراً
                  للمتابعة والتحديث.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {restaurantActiveOrders.map((order) => (
                  <article
                    key={order.id}
                    className="bg-white dark:bg-zinc-900 rounded-xl p-6 flex flex-col justify-between gap-5 border border-stone-200 dark:border-zinc-800"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                        <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
                          طلب #{order.id}
                        </span>
                        <span>{order.createdAt}</span>
                      </div>

                      <div>
                        <h3 className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100">
                          {order.restaurantName}
                        </h3>
                        <p className="text-xs font-medium text-stone-600 dark:text-zinc-300 mt-0.5">
                          الحالة الحالية: {STATUS_LABELS[order.status]}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 space-y-1.5 text-xs text-stone-700 dark:text-zinc-300">
                        <p className="font-semibold text-[#18181B] dark:text-zinc-100">
                          العميل: {order.customerName}
                        </p>
                        <p className="flex items-center gap-1.5 tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-500 shrink-0" />
                          <span dir="ltr">{order.customerPhone}</span>
                        </p>
                        <p className="flex items-start gap-1.5">
                          {order.coordinates ? (
                            <LocateFixed className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33] shrink-0 mt-0.5" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-500 shrink-0 mt-0.5" />
                          )}
                          <span>
                            {order.zoneName} — {order.address}
                          </span>
                        </p>
                      </div>

                      <div className="text-xs text-stone-600 dark:text-zinc-300 space-y-1">
                        <p className="font-semibold text-[#18181B] dark:text-zinc-100">
                          الأصناف:
                        </p>
                        <p>
                          {order.items
                            .map(
                              (i) =>
                                `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} × ${i.quantity}`
                            )
                            .join('، ')}
                        </p>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-bold text-[#18181B] dark:text-zinc-100 tabular-nums">
                        الإجمالي: {order.total} ج.م
                      </span>

                      <div className="flex items-center gap-2">
                        {order.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderStatus(order.id, 'preparing')
                            }
                            className="px-4 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                          >
                            بدء التحضير
                          </button>
                        )}
                        {order.status === 'preparing' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderStatus(order.id, 'on_the_way')
                            }
                            className="px-4 py-2 rounded-lg bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                          >
                            تسليم للمندوب
                          </button>
                        )}
                        {order.status === 'on_the_way' && (
                          <span className="text-xs font-semibold text-stone-500 dark:text-zinc-400">
                            خرج مع المندوب
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section
            id="completed-orders"
            className="pt-8 border-t border-stone-200 dark:border-zinc-800 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100">
              الطلبات المكتملة ({completedOrders.length})
            </h2>

            {completedOrders.length === 0 ? (
              <p className="text-sm text-stone-500 dark:text-zinc-400">
                لا توجد طلبات مكتملة مسجلة حتى الآن.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {completedOrders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                        <span>#{order.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{order.zoneName}</span>
                      </div>
                      <p className="font-display text-sm font-bold text-[#18181B] dark:text-zinc-100">
                        {order.customerName} — {order.restaurantName}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                      <Check className="w-4 h-4" />
                      <span>{order.total} ج.م</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {managedRestaurant && (
            <section
              id="kitchen-menu"
              className="pt-8 border-t border-stone-200 dark:border-zinc-800 space-y-4"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100">
                  قائمة أصناف {managedRestaurant.name}
                </h2>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1">
                  {managedRestaurant.menu.length} صنف متاح للطلب حالياً
                </p>
              </div>
              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl divide-y divide-stone-200 dark:divide-zinc-800">
                {managedRestaurant.menu.slice(0, 12).map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-[#18181B] dark:text-zinc-100">
                        {item.name}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-zinc-400">
                        {item.category}
                      </p>
                    </div>
                    <span className="font-bold text-[#18181B] dark:text-zinc-100 tabular-nums shrink-0">
                      {item.price} ج.م
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    );
  }

  // Driver Portal Layout: Left Sidebar (on the visual left in RTL) + Compact Top Earnings Overview + Compact Horizontal Available Order Rows + Mandatory Delivery Rating Modal
  const currentTabTitle =
    DRIVER_SIDEBAR_ITEMS.find((t) => t.id === activeDriverTab)?.label ||
    'الرئيسية';

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100">
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border-b border-stone-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <a
              href="#portal-top"
              onClick={(e) => {
                e.preventDefault();
                setActiveDriverTab('home');
              }}
              className="font-display text-xl font-bold tracking-tight text-[#18181B] dark:text-zinc-100 whitespace-nowrap shrink-0"
            >
              هاتلي
            </a>
            <span
              className="hidden sm:inline text-stone-300 dark:text-zinc-700"
              aria-hidden="true"
            >
              /
            </span>
            <span className="hidden sm:inline text-xs font-medium text-stone-600 dark:text-zinc-400 whitespace-nowrap">
              بوابة المندوب · {currentTabTitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((prev) => !prev)}
              aria-label="فتح قائمة التنقل"
              aria-expanded={mobileSidebarOpen}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-[#18181B] dark:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              {mobileSidebarOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
              <span>القائمة</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="hidden sm:inline-flex items-center gap-1.5 bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Body: Main Viewport on Right/Center + Sidebar on Left (second flex item in RTL) */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col lg:flex-row">
        {/* Main Content Area */}
        <main
          id="portal-top"
          className="flex-1 min-w-0 px-4 sm:px-6 py-6 space-y-7"
        >
          {/* Compact Top Earnings Overview Strip (Daily Tips separated from Weekly Delivery Fees + Date) */}
          <section
            aria-label="نظرة سريعة على الأرباح"
            className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-display font-bold text-sm text-[#18181B] dark:text-zinc-100">
                أهلاً، {user.name}
              </span>
              <span
                className="text-stone-300 dark:text-zinc-700"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-stone-600 dark:text-zinc-400 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33] shrink-0" />
                <span>{todayFormattedDate}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 sm:gap-5 tabular-nums">
              <div className="flex items-baseline gap-2">
                <span className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                  التيبس اليومي:
                </span>
                <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {earningsMetrics.dailyTipsTotal} ج.م
                </span>
              </div>

              <span
                className="hidden sm:block w-px h-5 bg-stone-200 dark:bg-zinc-800"
                aria-hidden="true"
              />

              <div className="flex items-baseline gap-2">
                <span className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                  رسوم التوصيل الأسبوعية ({weekRangeLabel}):
                </span>
                <span className="text-sm font-bold text-[#18181B] dark:text-zinc-100">
                  {earningsMetrics.weeklyDeliveryFeesTotal} ج.م
                </span>
              </div>

              {activeDriverTab !== 'earnings' && (
                <button
                  type="button"
                  onClick={() => handleSelectDriverTab('earnings')}
                  className="text-xs font-semibold text-[#C84300] dark:text-[#FF7A33] hover:underline cursor-pointer whitespace-nowrap"
                >
                  التفاصيل
                </button>
              )}
            </div>
          </section>

          {/* Continuous GPS Sharing Status Bar (Active across all Driver Portal states, even with 0 orders) */}
          {liveGeo && (
            <section
              aria-label="حالة مشاركة الموقع الجغرافي"
              className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
                liveGeo.coords && liveGeo.status === 'active'
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    liveGeo.coords && liveGeo.status === 'active'
                      ? 'bg-emerald-600 animate-pulse'
                      : 'bg-amber-600'
                  }`}
                />
                <span className="font-bold">
                  {liveGeo.coords && liveGeo.status === 'active'
                    ? 'مشاركة الموقع الجغرافي مفعّلة باستمرار مع لوحة المشرف'
                    : 'يلزم تفعيل الموقع الجغرافي ومشاركته باستمرار'}
                </span>
                {liveGeo.coords && (
                  <span dir="ltr" className="text-[11px] opacity-85">
                    {liveGeo.coords.lat.toFixed(5)}, {liveGeo.coords.lng.toFixed(5)}
                    {typeof liveGeo.accuracyMeters === 'number'
                      ? ` (±${liveGeo.accuracyMeters} م)`
                      : ''}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={liveGeo.requestNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 hover:bg-stone-50 dark:hover:bg-zinc-800 text-[11px] font-semibold text-[#18181B] dark:text-zinc-100 cursor-pointer whitespace-nowrap"
              >
                <LocateFixed className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33]" />
                <span>تحديث الموقع الآن</span>
              </button>
            </section>
          )}

          {activeDriverTab === 'home' && (
            <div className="space-y-8">
              {/* Driver Route Map Section */}
              <DriverRouteMap
                order={activeRouteOrder}
                restaurant={activeRouteRestaurant}
                hasMapsKey={hasMapsKey}
                isDark={isDark}
                initialDriverCoords={initialDriverCoords}
                liveGeo={liveGeo}
                onLivePositionUpdate={onDriverLivePosition}
              />

              {/* Active Deliveries (Accepted Orders) */}
              <section id="active-orders" className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#18181B] dark:text-zinc-100">
                    طلباتي النشطة قيد التنفيذ ({myActiveDriverOrders.length})
                  </h2>
                </div>

                {myActiveDriverOrders.length === 0 ? (
                  <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-6 text-center">
                    <Truck
                      className="w-6 h-6 text-stone-400 dark:text-zinc-500 mx-auto mb-2"
                      strokeWidth={1.5}
                    />
                    <p className="font-display text-sm font-semibold text-[#18181B] dark:text-zinc-100 mb-0.5">
                      لا توجد طلبات مقبولة قيد التنفيذ حالياً
                    </p>
                    <p className="text-xs text-stone-600 dark:text-zinc-400">
                      اقبل أحد الطلبات المتاحة بالأسفل لبدء التوصيل وتفعيل خط
                      السير على الخريطة.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {myActiveDriverOrders.map((order) => {
                      const isSelectedRoute = activeRouteOrder?.id === order.id;
                      const progress = getDriverStageProgress(order);

                      return (
                        <article
                          key={order.id}
                          className={`bg-white dark:bg-zinc-900 rounded-xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                            isSelectedRoute
                              ? 'border-[#C84300] dark:border-[#FF7A33] ring-1 ring-[#C84300]/25 dark:ring-[#FF7A33]/30'
                              : 'border-stone-200 dark:border-zinc-800'
                          }`}
                        >
                          <div className="space-y-3.5">
                            <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                              <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
                                طلب نشط #{order.id}
                              </span>
                              <span>{order.createdAt}</span>
                            </div>

                            <div>
                              <h3 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                                {order.restaurantName}
                              </h3>
                              <p className="text-xs font-medium text-stone-600 dark:text-zinc-300 mt-0.5">
                                {progress.isToCustomerPhase
                                  ? 'تم الاستلام من المطعم — في الطريق إلى العميل'
                                  : 'المرحلة الأولى: توجه إلى المطعم لاستلام الطلب'}
                              </p>
                            </div>

                            {/* 4-Stage Execution Stepper */}
                            <div className="grid grid-cols-4 gap-1.5">
                              {DRIVER_EXECUTION_STAGES.map((stage, idx) => {
                                const isCompleted =
                                  idx < progress.completedCount;
                                const isCurrent =
                                  idx === progress.activeStepIndex;
                                return (
                                  <div
                                    key={stage.id}
                                    className={`rounded-lg px-1.5 py-2 border text-center space-y-1 transition-colors ${
                                      isCompleted
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                        : isCurrent
                                          ? 'bg-[#C84300]/10 dark:bg-[#FF7A33]/15 border-[#C84300] dark:border-[#FF7A33] text-[#C84300] dark:text-[#FF7A33]'
                                          : 'bg-stone-50 dark:bg-zinc-800/60 border-stone-200 dark:border-zinc-700 text-stone-400 dark:text-zinc-500'
                                    }`}
                                  >
                                    <div className="flex items-center justify-center">
                                      {isCompleted ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      ) : (
                                        <span className="text-[11px] font-bold tabular-nums">
                                          {idx + 1}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] sm:text-[11px] font-semibold leading-tight">
                                      {stage.label}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="p-3 rounded-lg bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 space-y-1 text-xs text-stone-700 dark:text-zinc-300">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#18181B] dark:text-zinc-100">
                                  العميل: {order.customerName}
                                </span>
                                <span
                                  className="text-stone-500 dark:text-zinc-400 tabular-nums"
                                  dir="ltr"
                                >
                                  {order.customerPhone}
                                </span>
                              </div>
                              <p className="flex items-start gap-1.5">
                                {order.coordinates ? (
                                  <LocateFixed className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33] shrink-0 mt-0.5" />
                                ) : (
                                  <MapPin className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-500 shrink-0 mt-0.5" />
                                )}
                                <span>
                                  {order.zoneName} — {order.address}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="pt-3 border-t border-stone-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="text-xs tabular-nums">
                              <span className="font-bold text-sm text-[#18181B] dark:text-zinc-100">
                                {order.total} ج.م
                              </span>
                              <span className="text-stone-500 dark:text-zinc-400 mr-1.5">
                                (توصيل {order.deliveryFee} ج.م)
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSelectRouteOrder(order.id)}
                                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                                  isSelectedRoute
                                    ? 'border-[#C84300] dark:border-[#FF7A33] bg-[#C84300]/10 dark:bg-[#FF7A33]/15 text-[#C84300] dark:text-[#FF7A33]'
                                    : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100'
                                }`}
                              >
                                <Navigation className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {isSelectedRoute
                                    ? 'المسار معروض'
                                    : 'عرض على الخريطة'}
                                </span>
                              </button>

                              {!progress.isToCustomerPhase ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onDriverStageChange?.(
                                      order.id,
                                      'heading_to_customer'
                                    )
                                  }
                                  className="px-4 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  تأكيد استلام الطلب
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setCompletingOrderId(order.id)}
                                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  تأكيد التسليم للعميل
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Available New Orders: Compact Horizontal Cards Stacked Vertically */}
              <section className="pt-6 border-t border-stone-200 dark:border-zinc-800 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#18181B] dark:text-zinc-100">
                      طلبات متاحة للقبول ({availableDriverOrders.length})
                    </h2>
                    <p className="text-xs text-stone-600 dark:text-zinc-400 mt-0.5">
                      عرض مضغوط للطلبات الجديدة — اقبل الأوردر للبدء أو ارفضه
                      لاستبعاده من قائمتك.
                    </p>
                  </div>

                  {onCreateDemoOrder && (
                    <button
                      type="button"
                      onClick={onCreateDemoOrder}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-[#18181B] dark:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <PlusCircle className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33]" />
                      <span>إضافة طلب تجريبي</span>
                    </button>
                  )}
                </div>

                {availableDriverOrders.length === 0 ? (
                  <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-8 text-center space-y-3">
                    <Truck
                      className="w-7 h-7 text-stone-400 dark:text-zinc-500 mx-auto"
                      strokeWidth={1.5}
                    />
                    <div className="space-y-1">
                      <p className="font-display text-sm font-semibold text-[#18181B] dark:text-zinc-100">
                        لا توجد طلبات متاحة جديدة حالياً
                      </p>
                      <p className="text-xs text-stone-600 dark:text-zinc-400 max-w-md mx-auto">
                        عند إرسال أي عميل لطلب جديد سيظهر هنا كبطاقة مختصرة
                        للقبول أو الرفض.
                      </p>
                    </div>
                    {onCreateDemoOrder && (
                      <button
                        type="button"
                        onClick={onCreateDemoOrder}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4" />
                        <span>إنشاء طلب تجريبي للاختبار</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {availableDriverOrders.map((order) => (
                      <article
                        key={order.id}
                        className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 hover:border-stone-300 dark:hover:border-zinc-700 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                      >
                        {/* Order Summary Info */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                            <span className="font-bold text-[#C84300] dark:text-[#FF7A33] tabular-nums">
                              #{order.id}
                            </span>
                            <span
                              className="text-stone-300 dark:text-zinc-700"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <h3 className="font-display text-sm font-bold text-[#18181B] dark:text-zinc-100 truncate">
                              {order.restaurantName}
                            </h3>
                            <span
                              className="text-stone-300 dark:text-zinc-700"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <span className="text-stone-500 dark:text-zinc-400 tabular-nums">
                              {order.createdAt}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-stone-600 dark:text-zinc-300">
                            <span className="inline-flex items-center gap-1 min-w-0 truncate">
                              {order.coordinates ? (
                                <LocateFixed className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33] shrink-0" />
                              ) : (
                                <MapPin className="w-3.5 h-3.5 text-stone-400 dark:text-zinc-500 shrink-0" />
                              )}
                              <span className="truncate">
                                {order.zoneName} — {order.address}
                              </span>
                            </span>
                            <span
                              className="text-stone-300 dark:text-zinc-700"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <span className="text-stone-500 dark:text-zinc-400 shrink-0 tabular-nums">
                              {order.items.reduce(
                                (sum, i) => sum + i.quantity,
                                0
                              )}{' '}
                              أصناف ({order.customerName})
                            </span>
                          </div>
                        </div>

                        {/* Compact Financial + Accept/Reject Actions */}
                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100 dark:border-zinc-800">
                          <div className="text-right sm:text-left tabular-nums">
                            <p className="text-xs font-bold text-[#18181B] dark:text-zinc-100">
                              توصيل: {order.deliveryFee} ج.م
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                              الطلب: {order.total} ج.م
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onRejectOrder?.(order.id)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>رفض الأوردر</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(liveGeo && !liveGeo.coords)}
                              onClick={() =>
                                handleAcceptDriverOrderClick(order.id)
                              }
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] disabled:bg-stone-400 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {liveGeo && !liveGeo.coords
                                  ? 'فعّل الموقع أولاً'
                                  : 'قبول الأوردر'}
                              </span>
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Rejected / Excluded Orders Toggle */}
              {rejectedDriverOrders.length > 0 && (
                <section className="pt-4 border-t border-stone-200 dark:border-zinc-800 space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowRejectedOrders((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-stone-600 dark:text-zinc-400 hover:text-[#18181B] dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <span>
                      الطلبات المرفوضة / المستبعدة من قائمتك (
                      {rejectedDriverOrders.length})
                    </span>
                    {showRejectedOrders ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showRejectedOrders && (
                    <div className="flex flex-col gap-2">
                      {rejectedDriverOrders.map((order) => (
                        <div
                          key={order.id}
                          className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl px-4 py-3 flex items-center justify-between gap-4"
                        >
                          <div className="space-y-0.5 text-xs">
                            <span className="text-stone-500 dark:text-zinc-400 tabular-nums">
                              #{order.id} · مرفوض من قبلك
                            </span>
                            <p className="font-display text-sm font-bold text-[#18181B] dark:text-zinc-100">
                              {order.restaurantName} — {order.zoneName}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRestoreRejectedOrder?.(order.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 hover:bg-stone-100 dark:hover:bg-zinc-700 text-xs font-semibold text-[#18181B] dark:text-zinc-100 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>استعادة للقائمة</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {activeDriverTab === 'wallet' && (
            <section className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                  المحفظة والتسويات
                </h1>
                <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
                  ملخص مستحقاتك من رسوم التوصيل والتيبس والتحصيلات النقدية.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    الرصيد الحالي للمندوب
                  </p>
                  <p
                    className={`font-display text-2xl font-bold ${
                      earningsMetrics.currentDriverBalance > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-stone-500 dark:text-zinc-400'
                    }`}
                  >
                    {earningsMetrics.currentDriverBalance} ج.م
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {earningsMetrics.currentDriverBalance === 0 &&
                    earningsMetrics.settledBalanceTotal > 0
                      ? `مصفّى مع المشرف (إجمالي مصفّى: ${earningsMetrics.settledBalanceTotal} ج.م)`
                      : 'رصيد غير مصفّى (رسوم + تيبس)'}
                  </p>
                </div>

                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    الكاش الحالي المطلوب توريده
                  </p>
                  <p
                    className={`font-display text-2xl font-bold ${
                      earningsMetrics.currentCashInHand > 0
                        ? 'text-[#C84300] dark:text-[#FF7A33]'
                        : 'text-stone-500 dark:text-zinc-400'
                    }`}
                  >
                    {earningsMetrics.currentCashInHand} ج.م
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {earningsMetrics.settledCashTotal > 0
                      ? `تم تسليم وخصم ${earningsMetrics.settledCashTotal} ج.م كاش للمشرف`
                      : 'مبالغ التحصيل النقدي في عهدتك'}
                  </p>
                </div>

                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    إجمالي التيبس التراكمي
                  </p>
                  <p className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                    {earningsMetrics.totalAllTips} ج.م
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    خالص للمندوب 100%
                  </p>
                </div>
              </div>

              {driverSettlements.length > 0 && (
                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800">
                    <h2 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                      إيصالات استلام الكاش وتصفية الرصيد (
                      {driverSettlements.length})
                    </h2>
                  </div>
                  <div className="divide-y divide-stone-200 dark:divide-zinc-800">
                    {driverSettlements.map((s) => (
                      <div
                        key={s.id}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                      >
                        <div className="space-y-0.5">
                          <p className="font-bold text-[#18181B] dark:text-zinc-100">
                            إيصال #{s.id} · تم خصم الكاش وتصفية الرصيد
                          </p>
                          <p className="text-stone-500 dark:text-zinc-400">
                            {new Date(s.settledAtIso).toLocaleString('ar-EG')} ·{' '}
                            {s.ordersCount} طلبات
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
                            كاش مخصوم: -{s.cashCollectedSettled} ج.م
                          </span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            رصيد مصفّى: {s.driverBalanceSettled} ج.م
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                    سجل المعاملات ({completedOrders.length})
                  </h2>
                </div>

                {completedOrders.length === 0 ? (
                  <p className="p-8 text-center text-xs text-stone-500 dark:text-zinc-400">
                    لا توجد معاملات مكتملة في المحفظة بعد. عند تأكيد تسليم أي
                    طلب ستظهر تفاصيله هنا فوراً.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200 dark:divide-zinc-800">
                    {completedOrders.map((order) => (
                      <div
                        key={order.id}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                      >
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[#18181B] dark:text-zinc-100">
                            طلب #{order.id} · {order.restaurantName}
                          </p>
                          <p className="text-stone-500 dark:text-zinc-400">
                            {order.customerName} ·{' '}
                            {order.paymentMethod === 'cash'
                              ? `تحصيل نقدي (${order.total} ج.م)`
                              : 'محفظة إلكترونية'}{' '}
                            · {order.createdAt}
                            {order.cashSettledAtIso
                              ? ` · تم الاستلام والتصفية (${order.cashSettlementId || 'مؤكد'})`
                              : ' · معلق للتصفية'}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-stone-600 dark:text-zinc-300">
                            توصيل: {order.deliveryFee} ج.م
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            تيبس: {order.tipAmount ?? 0} ج.م
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeDriverTab === 'earnings' && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                    تفاصيل الأرباح والتقييمات
                  </h1>
                  <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 tabular-nums">
                    التاريخ: {todayFormattedDate} · نطاق الأسبوع: {weekRangeLabel}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    إجمالي التيبس اليومي
                  </p>
                  <p className="font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                    {earningsMetrics.dailyTipsTotal} ج.م
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    من {earningsMetrics.todayOrdersCount} توصيلة اليوم
                  </p>
                </div>

                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    رسوم التوصيل الأسبوعية
                  </p>
                  <p className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                    {earningsMetrics.weeklyDeliveryFeesTotal} ج.م
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {earningsMetrics.weekOrdersCount} طلب خلال الأسبوع
                  </p>
                </div>

                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    إجمالي الأرباح التراكمية
                  </p>
                  <p className="font-display text-2xl font-bold text-[#C84300] dark:text-[#FF7A33]">
                    {earningsMetrics.totalNetEarnings} ج.م
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {completedOrders.length} توصيلة مكتملة
                  </p>
                </div>

                <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    متوسط تقييم التوصيل
                  </p>
                  <p className="font-display text-2xl font-bold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
                    <span>{earningsMetrics.averageRating || '—'}</span>
                    <Star className="w-5 h-5 fill-current" />
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {earningsMetrics.ratedCount} تقييمات مسجلة
                  </p>
                </div>
              </div>

              <div
                id="completed-orders"
                className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800">
                  <h2 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                    سجل الطلبات المكتملة والتيبس ({completedOrders.length})
                  </h2>
                </div>

                {completedOrders.length === 0 ? (
                  <p className="p-8 text-center text-xs text-stone-500 dark:text-zinc-400">
                    لا توجد طلبات مكتملة مسجلة حتى الآن.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200 dark:divide-zinc-800">
                    {completedOrders.map((order) => (
                      <div
                        key={order.id}
                        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs tabular-nums"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-stone-500 dark:text-zinc-400">
                            <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
                              #{order.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{order.zoneName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{order.createdAt}</span>
                          </div>
                          <p className="font-display text-sm font-bold text-[#18181B] dark:text-zinc-100">
                            {order.customerName} — {order.restaurantName}
                          </p>
                          {order.deliveryNote && (
                            <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                              ملاحظة: {order.deliveryNote}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 shrink-0">
                          {typeof order.deliveryRating === 'number' && (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                              <Star className="w-3.5 h-3.5 fill-current" />
                              <span>{order.deliveryRating}/5</span>
                            </span>
                          )}
                          <span className="text-stone-700 dark:text-zinc-300 font-semibold">
                            رسوم: {order.deliveryFee} ج.م
                          </span>
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                            <Banknote className="w-3.5 h-3.5" />
                            <span>تيبس: {order.tipAmount ?? 0} ج.م</span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeDriverTab === 'settings' && (
            <section className="max-w-xl space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                  إعدادات حساب المندوب
                </h1>
                <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
                  حدّث بيانات المركبة ومنطقة العمل المفضلة ومظهر التطبيق.
                </p>
              </div>

              <form
                onSubmit={handleSaveDriverSettings}
                className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="driver-settings-name"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    الاسم الكامل
                  </label>
                  <input
                    id="driver-settings-name"
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-stone-700 dark:text-zinc-300">
                    رقم الموبايل المسجل
                  </span>
                  <p
                    dir="ltr"
                    className="h-11 px-3.5 rounded-lg border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-800/60 flex items-center justify-end text-sm text-stone-600 dark:text-zinc-400 tabular-nums"
                  >
                    {user.phone}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="driver-settings-vehicle"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    وسيلة التوصيل
                  </label>
                  <select
                    id="driver-settings-vehicle"
                    value={profileVehicle}
                    onChange={(e) => setProfileVehicle(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                  >
                    {VEHICLE_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                {zones.length > 0 && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="driver-settings-zone"
                      className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                    >
                      نطاق التوصيل الافتراضي
                    </label>
                    <select
                      id="driver-settings-zone"
                      value={profileZoneId}
                      onChange={(e) => setProfileZoneId(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                    >
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-between gap-4 border-t border-stone-200 dark:border-zinc-800">
                  <span className="text-xs font-medium text-stone-700 dark:text-zinc-300">
                    المظهر الحالي: {isDark ? 'الوضع الداكن' : 'الوضع الفاتح'}
                  </span>
                  <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full h-11 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    حفظ التعديلات
                  </button>
                </div>
              </form>
            </section>
          )}
        </main>

        {/* Left Sidebar Navigation (2nd flex child renders on visual LEFT in RTL) */}
        <aside
          aria-label="القائمة الجانبية للمندوب"
          className={`${
            mobileSidebarOpen
              ? 'fixed inset-y-14 left-0 z-30 w-64 shadow-2xl flex'
              : 'hidden lg:flex'
          } lg:static lg:w-64 lg:shrink-0 lg:shadow-none flex-col justify-between bg-white dark:bg-zinc-900 border-r border-stone-200 dark:border-zinc-800 p-4`}
        >
          <div className="space-y-6">
            <div className="px-2 pt-1 pb-3 border-b border-stone-200 dark:border-zinc-800 space-y-0.5">
              <p className="text-[11px] font-semibold text-[#C84300] dark:text-[#FF7A33]">
                بوابة مندوب التوصيل
              </p>
              <p className="font-display text-sm font-bold text-[#18181B] dark:text-zinc-100 truncate">
                {user.name}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                {user.vehicleType || 'دراجة نارية'} ·{' '}
                <span dir="ltr" className="tabular-nums">
                  {user.phone}
                </span>
              </p>
            </div>

            <nav className="flex flex-col gap-1">
              {DRIVER_SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeDriverTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectDriverTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full h-11 px-3.5 rounded-lg flex items-center justify-between gap-3 text-sm transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#C84300]/10 dark:bg-[#FF7A33]/15 text-[#C84300] dark:text-[#FF7A33] font-bold'
                        : 'text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 font-medium'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'home' && availableDriverOrders.length > 0 && (
                      <span className="text-xs font-bold tabular-nums text-[#C84300] dark:text-[#FF7A33]">
                        {availableDriverOrders.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-stone-200 dark:border-zinc-800 space-y-2">
            <button
              type="button"
              onClick={onLogout}
              className="w-full h-10 px-3.5 rounded-lg border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 text-xs font-semibold text-stone-700 dark:text-zinc-200 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Mandatory Delivery Completion Rating & Tip Modal */}
      <DeliveryCompletionModal
        order={completingOrder}
        onCancel={() => setCompletingOrderId(null)}
        onConfirm={(payload) => {
          if (!completingOrder) return;
          onDriverStageChange?.(completingOrder.id, 'delivered', payload);
          setCompletingOrderId(null);
        }}
      />
    </div>
  );
}
