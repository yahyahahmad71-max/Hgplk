import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { MapPin, Search, X } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CartDrawer } from './components/CartDrawer';
import { LocationEnforcementGate } from './components/LocationEnforcementGate';
import { OrderTrackingSection } from './components/OrderTrackingSection';
import { ResilientImage } from './components/ResilientImage';
import { RestaurantMenuModal } from './components/RestaurantMenuModal';
import { RolePortalView } from './components/RolePortalView';
import { SupervisorDashboardView } from './components/SupervisorDashboardView';
import { TopBar } from './components/TopBar';
import { WelcomeRoleScreen } from './components/WelcomeRoleScreen';
import { useContinuousGeolocation } from './hooks/useContinuousGeolocation';
import {
  CATEGORY_TABS,
  DELIVERY_ZONES,
  FREE_DELIVERY_THRESHOLD,
  HERO_FEAST_IMAGE,
  RESTAURANTS,
} from './data/amreyaData';
import {
  CartItem,
  CashSettlementRecord,
  CategoryId,
  DriverDeliveryStage,
  LatLngCoords,
  LocationMode,
  MenuItem,
  Order,
  OrderStatus,
  PaymentMethod,
  Restaurant,
  UserAccount,
  UserRole,
} from './types';

const CART_STORAGE_KEY = 'hatly_amreya_cart_v1';
const ORDERS_STORAGE_KEY = 'hatly_amreya_orders_v1';
const SETTLEMENTS_STORAGE_KEY = 'hatly_amreya_settlements_v1';
const ZONE_STORAGE_KEY = 'hatly_amreya_zone_v1';
const USERS_STORAGE_KEY = 'hatly_amreya_users_v1';
const SESSION_STORAGE_KEY = 'hatly_amreya_session_v1';
const THEME_STORAGE_KEY = 'hatly_amreya_theme_v1';

type ThemeMode = 'light' | 'dark';

function isSupervisorLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    hash === '#supervisor' ||
    path.endsWith('/supervisor') ||
    path.endsWith('/supervisor/') ||
    params.get('portal') === 'supervisor'
  );
}

const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

const STATUS_SEQUENCE: OrderStatus[] = [
  'confirmed',
  'preparing',
  'on_the_way',
  'delivered',
];

function MapsProviderWrapper({
  apiKey,
  children,
}: {
  apiKey: string;
  children: ReactNode;
}) {
  if (!apiKey) {
    return <>{children}</>;
  }
  return (
    <APIProvider
      apiKey={apiKey}
      language="ar"
      region="EG"
      libraries={['marker', 'routes']}
    >
      {children}
    </APIProvider>
  );
}

export default function App() {
  const [selectedZoneId, setSelectedZoneId] = useState<string>(() => {
    try {
      return localStorage.getItem(ZONE_STORAGE_KEY) || DELIVERY_ZONES[0].id;
    } catch {
      return DELIVERY_ZONES[0].id;
    }
  });

  const [activeCategory, setActiveCategory] = useState<CategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRestaurant, setSelectedRestaurant] =
    useState<Restaurant | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Order[]) : [];
    } catch {
      return [];
    }
  });

  const [users, setUsers] = useState<UserAccount[]>(() => {
    try {
      const saved = localStorage.getItem(USERS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as UserAccount[]) : [];
    } catch {
      return [];
    }
  });

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as UserAccount) : null;
    } catch {
      return null;
    }
  });

  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);

  const [showAuth, setShowAuth] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return true;
    }
  });

  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [isSupervisorRoute, setIsSupervisorRoute] = useState<boolean>(() =>
    isSupervisorLocation()
  );

  const [settlements, setSettlements] = useState<CashSettlementRecord[]>(() => {
    try {
      const saved = localStorage.getItem(SETTLEMENTS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CashSettlementRecord[]) : [];
    } catch {
      return [];
    }
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const isDark = theme === 'dark';

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, isDark]);

  useEffect(() => {
    const handleQuotaExceeded = () => {
      setQuotaExceeded(true);
    };
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      setIsSupervisorRoute(isSupervisorLocation());
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTLEMENTS_STORAGE_KEY, JSON.stringify(settlements));
    } catch {
      // Ignore storage quota errors
    }
  }, [settlements]);

  const liveGeo = useContinuousGeolocation();
  const userGpsCoords = liveGeo.coords;

  const activeDriverTelemetryOrder = useMemo(() => {
    if (!currentUser || currentUser.role !== 'driver') return null;
    return (
      orders.find(
        (o) =>
          o.assignedDriverPhone === currentUser.phone &&
          o.status !== 'delivered'
      ) || null
    );
  }, [currentUser, orders]);

  const lastDriverBroadcastAtRef = useRef(0);

  const publishDriverLiveLocation = useCallback(
    (
      coords: LatLngCoords,
      meta?: {
        accuracyMeters?: number | null;
        heading?: number | null;
        speedKmh?: number | null;
      },
      force = false
    ) => {
      if (!currentUser || currentUser.role !== 'driver') return;
      const now = Date.now();
      if (!force && now - lastDriverBroadcastAtRef.current < 1500) {
        return;
      }
      lastDriverBroadcastAtRef.current = now;

      fetch('/api/drivers/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: currentUser.phone,
          name: currentUser.name,
          vehicleType: currentUser.vehicleType || 'دراجة نارية',
          lat: coords.lat,
          lng: coords.lng,
          accuracyMeters: meta?.accuracyMeters ?? undefined,
          heading: meta?.heading ?? null,
          speedKmh: meta?.speedKmh ?? null,
          activeOrderId: activeDriverTelemetryOrder?.id,
          activeOrderStage: activeDriverTelemetryOrder?.driverStage,
          restaurantName: activeDriverTelemetryOrder?.restaurantName,
          customerZone: activeDriverTelemetryOrder?.zoneName,
          isOnline: true,
        }),
      }).catch(() => {
        // Silently ignore transient network hiccups during telemetry updates
      });
    },
    [currentUser, activeDriverTelemetryOrder]
  );

  // Continuously broadcast driver location whenever liveGeo updates or order state changes (even with 0 active orders)
  useEffect(() => {
    if (
      !currentUser ||
      currentUser.role !== 'driver' ||
      isSupervisorRoute ||
      !liveGeo.coords
    ) {
      return;
    }

    publishDriverLiveLocation(
      liveGeo.coords,
      {
        accuracyMeters: liveGeo.accuracyMeters,
        heading: liveGeo.heading,
        speedKmh: liveGeo.speedKmh,
      },
      false
    );
  }, [
    currentUser,
    isSupervisorRoute,
    liveGeo.coords,
    liveGeo.accuracyMeters,
    liveGeo.heading,
    liveGeo.speedKmh,
    liveGeo.lastUpdatedAtIso,
    publishDriverLiveLocation,
  ]);

  // Immediately re-broadcast when driver accepts/advances an order, plus 20s heartbeat while idle/active
  useEffect(() => {
    if (
      !currentUser ||
      currentUser.role !== 'driver' ||
      isSupervisorRoute ||
      !liveGeo.coords
    ) {
      return;
    }

    const coords = liveGeo.coords;
    publishDriverLiveLocation(
      coords,
      {
        accuracyMeters: liveGeo.accuracyMeters,
        heading: liveGeo.heading,
        speedKmh: liveGeo.speedKmh,
      },
      true
    );

    const heartbeatId = window.setInterval(() => {
      publishDriverLiveLocation(
        coords,
        {
          accuracyMeters: liveGeo.accuracyMeters,
          heading: liveGeo.heading,
          speedKmh: liveGeo.speedKmh,
        },
        true
      );
    }, 20000);

    return () => {
      window.clearInterval(heartbeatId);
    };
  }, [
    currentUser,
    isSupervisorRoute,
    liveGeo.coords,
    liveGeo.accuracyMeters,
    liveGeo.heading,
    liveGeo.speedKmh,
    activeDriverTelemetryOrder?.id,
    activeDriverTelemetryOrder?.driverStage,
    publishDriverLiveLocation,
  ]);

  // Mark driver offline cleanly if tab closes
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'driver') return;
    const handlePageHide = () => {
      if (typeof navigator.sendBeacon !== 'function') return;
      const payload = new Blob(
        [
          JSON.stringify({
            phone: currentUser.phone,
            name: currentUser.name,
            isOnline: false,
          }),
        ],
        { type: 'application/json' }
      );
      navigator.sendBeacon('/api/drivers/location', payload);
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch {
      // Ignore storage quota errors
    }
  }, [users]);

  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(currentUser));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // Ignore storage quota errors
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(ZONE_STORAGE_KEY, selectedZoneId);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedZoneId]);

  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = window.setTimeout(() => setFeedbackMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [feedbackMessage]);

  const selectedZone = useMemo(
    () =>
      DELIVERY_ZONES.find((z) => z.id === selectedZoneId) || DELIVERY_ZONES[0],
    [selectedZoneId]
  );

  const totalCartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return RESTAURANTS.filter((rest) => {
      const matchesCategory =
        activeCategory === 'all' || rest.categoryId === activeCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      const matchesRest =
        rest.name.toLowerCase().includes(q) ||
        rest.cuisineText.toLowerCase().includes(q) ||
        rest.description.toLowerCase().includes(q);
      const matchesMenu = rest.menu.some(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q)
      );
      return matchesRest || matchesMenu;
    });
  }, [activeCategory, searchQuery]);

  const flagshipAlHaram = useMemo(() => {
    if (activeCategory !== 'all' || searchQuery.trim() !== '') return null;
    return RESTAURANTS.find((r) => r.id === 'al-haram') || null;
  }, [activeCategory, searchQuery]);

  const gridRestaurants = useMemo(() => {
    if (flagshipAlHaram) {
      return filteredRestaurants.filter((r) => r.id !== flagshipAlHaram.id);
    }
    return filteredRestaurants;
  }, [filteredRestaurants, flagshipAlHaram]);

  const handleAddItem = (
    restaurant: Restaurant,
    item: MenuItem,
    variantLabel: string | undefined,
    unitPrice: number,
    replaceCart = false
  ) => {
    const cartKey = `${restaurant.id}::${item.id}::${variantLabel || 'default'}`;

    setCart((prev) => {
      const base = replaceCart ? [] : prev;
      const existingIndex = base.findIndex((c) => c.cartKey === cartKey);
      if (existingIndex >= 0) {
        const updated = [...base];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + 1,
        };
        return updated;
      }
      return [
        ...base,
        {
          cartKey,
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          itemId: item.id,
          name: item.name,
          variantLabel,
          unitPrice,
          quantity: 1,
        },
      ];
    });

    setFeedbackMessage(
      `تمت إضافة ${item.name}${variantLabel ? ` (${variantLabel})` : ''} إلى السلة`
    );
  };

  const handleUpdateQuantity = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handlePlaceOrder = (payload: {
    customerName: string;
    customerPhone: string;
    address: string;
    locationMode: LocationMode;
    coordinates?: LatLngCoords;
    notes: string;
    paymentMethod: PaymentMethod;
  }) => {
    if (cart.length === 0) return;

    const subtotal = cart.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0
    );
    const deliveryFee =
      subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : selectedZone.deliveryFee;

    const now = new Date();
    const formattedTime = now.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const newOrder: Order = {
      id: `${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: `اليوم، ${formattedTime}`,
      restaurantId: cart[0].restaurantId,
      restaurantName: cart[0].restaurantName,
      zoneName: selectedZone.name,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      address: payload.address,
      locationMode: payload.locationMode,
      coordinates: payload.coordinates,
      notes: payload.notes || undefined,
      paymentMethod: payload.paymentMethod,
      items: [...cart],
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      status: 'confirmed',
    };

    setOrders((prev) => [newOrder, ...prev]);
    setCart([]);
    setIsCartOpen(false);
    setFeedbackMessage(
      `تم استلام طلبك رقم #${newOrder.id} من ${newOrder.restaurantName}`
    );

    const ordersEl = document.getElementById('orders');
    if (ordersEl) {
      ordersEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleAdvanceStatus = (orderId: string) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const currentIdx = STATUS_SEQUENCE.indexOf(order.status);
        const nextStatus =
          STATUS_SEQUENCE[Math.min(currentIdx + 1, STATUS_SEQUENCE.length - 1)];
        return { ...order, status: nextStatus };
      })
    );
  };

  const handleReorder = (order: Order) => {
    setCart(order.items);
    setIsCartOpen(true);
    setFeedbackMessage(`تمت إعادة إضافة أصناف ${order.restaurantName} للسلة`);
  };

  const handleSetOrderStatus = (orderId: string, nextStatus: OrderStatus) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId ? { ...order, status: nextStatus } : order
      )
    );
  };

  const handleAcceptDriverOrder = (orderId: string) => {
    if (!currentUser) return;
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const remainingRejected = (order.rejectedByDrivers || []).filter(
          (phone) => phone !== currentUser.phone
        );
        return {
          ...order,
          assignedDriverPhone: currentUser.phone,
          assignedDriverName: currentUser.name,
          driverStage: 'heading_to_restaurant',
          rejectedByDrivers:
            remainingRejected.length > 0 ? remainingRejected : undefined,
        };
      })
    );
    setFeedbackMessage(
      `تم قبول الطلب #${orderId} — توجه إلى المطعم للاستلام عبر المسار المباشر`
    );
  };

  const handleRejectDriverOrder = (orderId: string) => {
    if (!currentUser) return;
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const existingRejected = order.rejectedByDrivers || [];
        const updatedRejected = existingRejected.includes(currentUser.phone)
          ? existingRejected
          : [...existingRejected, currentUser.phone];
        const isCurrentlyAssignedToMe =
          order.assignedDriverPhone === currentUser.phone;
        return {
          ...order,
          assignedDriverPhone: isCurrentlyAssignedToMe
            ? undefined
            : order.assignedDriverPhone,
          assignedDriverName: isCurrentlyAssignedToMe
            ? undefined
            : order.assignedDriverName,
          driverStage: isCurrentlyAssignedToMe ? undefined : order.driverStage,
          rejectedByDrivers: updatedRejected,
        };
      })
    );
    setFeedbackMessage(`تم استبعاد الطلب #${orderId} من قائمة طلباتك`);
  };

  const handleRestoreRejectedOrder = (orderId: string) => {
    if (!currentUser) return;
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const remainingRejected = (order.rejectedByDrivers || []).filter(
          (phone) => phone !== currentUser.phone
        );
        return {
          ...order,
          rejectedByDrivers:
            remainingRejected.length > 0 ? remainingRejected : undefined,
        };
      })
    );
    setFeedbackMessage(`تمت إعادة الطلب #${orderId} إلى الطلبات المتاحة`);
  };

  const handleDriverStageChange = (
    orderId: string,
    nextStage: DriverDeliveryStage,
    completion?: {
      rating: number;
      tipAmount: number;
      deliveryNote?: string;
    }
  ) => {
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        let nextStatus: OrderStatus = order.status;
        if (nextStage === 'picked_up' || nextStage === 'heading_to_customer') {
          nextStatus = 'on_the_way';
        } else if (nextStage === 'delivered') {
          nextStatus = 'delivered';
        }
        return {
          ...order,
          driverStage: nextStage,
          status: nextStatus,
          ...(nextStage === 'delivered'
            ? {
                deliveredAtIso: new Date().toISOString(),
                deliveryRating: completion?.rating ?? order.deliveryRating,
                tipAmount: completion?.tipAmount ?? order.tipAmount ?? 0,
                deliveryNote: completion?.deliveryNote || order.deliveryNote,
              }
            : {}),
        };
      })
    );

    if (nextStage === 'heading_to_customer' || nextStage === 'picked_up') {
      setFeedbackMessage(
        `تم تأكيد استلام الطلب #${orderId} — تم تحديث مسار الخريطة نحو العميل`
      );
    } else if (nextStage === 'delivered') {
      const tipText =
        completion && completion.tipAmount > 0
          ? ` (تيبس ${completion.tipAmount} ج.م)`
          : '';
      setFeedbackMessage(
        `تم تأكيد تسليم الطلب #${orderId} وحفظ التقييم بنجاح${tipText}`
      );
    }
  };

  const handleUpdateUserProfile = (updates: {
    name?: string;
    zoneId?: string;
    vehicleType?: string;
  }) => {
    if (!currentUser) return;
    const updatedUser: UserAccount = {
      ...currentUser,
      ...updates,
    };
    setCurrentUser(updatedUser);
    if (updates.zoneId) {
      setSelectedZoneId(updates.zoneId);
    }
    setUsers((prev) =>
      prev.map((u) =>
        u.phone === currentUser.phone && u.role === currentUser.role
          ? updatedUser
          : u
      )
    );
    setFeedbackMessage('تم حفظ إعدادات الحساب بنجاح');
  };

  const handleCreateDemoDriverOrder = () => {
    const alHaram = RESTAURANTS[0];
    const zone = DELIVERY_ZONES[0];
    const sampleDish = alHaram.menu[0];
    const now = new Date();
    const formattedTime = now.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const subtotal = sampleDish.variants?.[0]?.price ?? sampleDish.price;
    const demoOrder: Order = {
      id: `${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: `اليوم، ${formattedTime}`,
      restaurantId: alHaram.id,
      restaurantName: alHaram.name,
      zoneName: zone.name,
      customerName: 'عميل تجريبي - العامرية',
      customerPhone: '01099887766',
      address: 'شارع مسجد الفتح، بجوار مجمع مدارس العامرية',
      locationMode: 'manual',
      paymentMethod: 'cash',
      items: [
        {
          cartKey: `${alHaram.id}::${sampleDish.id}::demo`,
          restaurantId: alHaram.id,
          restaurantName: alHaram.name,
          itemId: sampleDish.id,
          name: sampleDish.name,
          variantLabel: sampleDish.variants?.[0]?.label,
          unitPrice: subtotal,
          quantity: 1,
        },
      ],
      subtotal,
      deliveryFee: zone.deliveryFee,
      total: subtotal + zone.deliveryFee,
      status: 'preparing',
    };
    setOrders((prev) => [demoOrder, ...prev]);
    setFeedbackMessage(`تم إنشاء طلب تجريبي متاح #${demoOrder.id} لاختبار التوصيل`);
  };

  const handleConfirmDriverSettlement = (
    orderIds: string[],
    receipt: CashSettlementRecord
  ) => {
    const idSet = new Set(orderIds);
    setOrders((prev) =>
      prev.map((order) =>
        idSet.has(order.id)
          ? {
              ...order,
              cashSettledAtIso: receipt.settledAtIso,
              cashSettlementId: receipt.id,
            }
          : order
      )
    );
    setSettlements((prev) => [receipt, ...prev]);
    setFeedbackMessage(
      `تم تسجيل استلام ${receipt.cashCollectedSettled} ج.م وتصفية رصيد ${receipt.driverName}`
    );
  };

  const handleCreateSampleCashDelivery = (
    driverPhone: string,
    driverName: string
  ) => {
    const alHaram = RESTAURANTS[0];
    const zone = DELIVERY_ZONES[0];
    const sampleDish = alHaram.menu[0];
    const now = new Date();
    const formattedTime = now.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const subtotal = sampleDish.variants?.[0]?.price ?? sampleDish.price;
    const sampleOrder: Order = {
      id: `${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: `اليوم، ${formattedTime}`,
      restaurantId: alHaram.id,
      restaurantName: alHaram.name,
      zoneName: zone.name,
      customerName: 'عميل كاش تجريبي - العامرية',
      customerPhone: '01022334455',
      address: 'شارع الجمهورية، بجوار موقف العامرية',
      locationMode: 'manual',
      paymentMethod: 'cash',
      items: [
        {
          cartKey: `${alHaram.id}::${sampleDish.id}::cash-demo`,
          restaurantId: alHaram.id,
          restaurantName: alHaram.name,
          itemId: sampleDish.id,
          name: sampleDish.name,
          variantLabel: sampleDish.variants?.[0]?.label,
          unitPrice: subtotal,
          quantity: 1,
        },
      ],
      subtotal,
      deliveryFee: zone.deliveryFee,
      total: subtotal + zone.deliveryFee,
      status: 'delivered',
      assignedDriverPhone: driverPhone,
      assignedDriverName: driverName,
      driverStage: 'delivered',
      tipAmount: 15,
      deliveryRating: 5,
      deliveredAtIso: now.toISOString(),
    };
    setOrders((prev) => [sampleOrder, ...prev]);
    setFeedbackMessage(
      `تم تسجيل طلب كاش مُسلّم #${sampleOrder.id} للمندوب ${driverName}`
    );
  };

  const handleLoginSuccess = (user: UserAccount) => {
    setCurrentUser(user);
    setSelectedZoneId(user.zoneId);
    setShowAuth(false);
    setFeedbackMessage(`مرحباً بعودتك يا ${user.name}`);
  };

  const handleRegisterSuccess = (newUser: UserAccount) => {
    setUsers((prev) => [...prev, newUser]);
    setCurrentUser(newUser);
    setSelectedZoneId(newUser.zoneId);
    setShowAuth(false);
    setFeedbackMessage(`تم تفعيل حسابك بنجاح، أهلاً بك يا ${newUser.name}`);
  };

  const handleResetPassword = (
    phone: string,
    role: UserRole,
    newPassword: string
  ) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.phone === phone && (u.role || 'customer') === role
          ? { ...u, password: newPassword, verified: true }
          : u
      )
    );
  };

  const handleAuthAction = () => {
    if (currentUser) {
      if (currentUser.role === 'driver') {
        fetch('/api/drivers/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: currentUser.phone,
            name: currentUser.name,
            isOnline: false,
          }),
        }).catch(() => {});
      }
      setCurrentUser(null);
      setSelectedRole(null);
      setShowAuth(true);
      setFeedbackMessage('تم تسجيل الخروج بنجاح');
    } else {
      setSelectedRole(null);
      setShowAuth(true);
    }
  };

  const hasMapsKey = Boolean(GOOGLE_MAPS_API_KEY);

  const quotaBanner = quotaExceeded ? (
    <div
      dir="ltr"
      className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
    >
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800 dark:hover:text-white"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  let content: ReactNode;

  if (isSupervisorRoute) {
    content = (
      <SupervisorDashboardView
        currentUser={currentUser}
        users={users}
        orders={orders}
        settlements={settlements}
        hasMapsKey={hasMapsKey}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        onConfirmSettlement={handleConfirmDriverSettlement}
        onCreateSampleCashDelivery={handleCreateSampleCashDelivery}
        onExitPortal={() => {
          setIsSupervisorRoute(false);
          if (typeof window !== 'undefined') {
            window.history.replaceState(
              null,
              '',
              import.meta.env.BASE_URL || '/'
            );
          }
        }}
      />
    );
  } else if (showAuth) {
    if (!selectedRole) {
      content = (
        <WelcomeRoleScreen
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          onSelectRole={(role) => setSelectedRole(role)}
          onSelectSupervisor={() => {
            setIsSupervisorRoute(true);
            if (typeof window !== 'undefined') {
              const baseUrl = import.meta.env.BASE_URL || '/';
              window.history.replaceState(null, '', `${baseUrl}#supervisor`);
            }
          }}
          onContinueAsGuest={() => {
            setSelectedRole('customer');
            setShowAuth(false);
          }}
        />
      );
    } else {
      content = (
        <AuthScreen
          role={selectedRole}
          zones={DELIVERY_ZONES}
          restaurants={RESTAURANTS}
          initialZoneId={selectedZoneId}
          users={users}
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          onBackToRoles={() => setSelectedRole(null)}
          onLoginSuccess={handleLoginSuccess}
          onRegisterSuccess={handleRegisterSuccess}
          onResetPassword={handleResetPassword}
          onContinueAsGuest={() => setShowAuth(false)}
        />
      );
    }
  } else if (
    currentUser &&
    (currentUser.role === 'restaurant' || currentUser.role === 'driver')
  ) {
    content = (
      <RolePortalView
        user={currentUser}
        orders={orders}
        restaurants={RESTAURANTS}
        zones={DELIVERY_ZONES}
        settlements={settlements}
        hasMapsKey={hasMapsKey}
        isDark={isDark}
        initialDriverCoords={userGpsCoords}
        liveGeo={liveGeo}
        onToggleTheme={handleToggleTheme}
        onUpdateOrderStatus={handleSetOrderStatus}
        onAcceptOrder={handleAcceptDriverOrder}
        onRejectOrder={handleRejectDriverOrder}
        onRestoreRejectedOrder={handleRestoreRejectedOrder}
        onDriverStageChange={handleDriverStageChange}
        onCreateDemoOrder={handleCreateDemoDriverOrder}
        onUpdateUserProfile={handleUpdateUserProfile}
        onDriverLivePosition={(coords, meta) => {
          publishDriverLiveLocation(coords, meta, true);
        }}
        onLogout={handleAuthAction}
      />
    );
  } else {
    content = (
      <div
        id="top"
        className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100 transition-colors"
      >
        <TopBar
          cartCount={totalCartCount}
          isAuthenticated={Boolean(currentUser)}
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          onOpenCart={() => setIsCartOpen(true)}
          onAuthAction={handleAuthAction}
        />

      <main className="flex-1">
        {/* Section 1: Storefront Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-12 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-3">
                <p className="text-sm font-medium text-[#C84300] dark:text-[#FF7A33]">
                  العامرية، الإسكندرية · توصيل طازج وسريع
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold leading-[1.2] text-[#18181B] dark:text-zinc-100 text-balance">
                  أشهر مطاعم العامرية تصلك ساخنة حتى باب منزلك
                </h1>
                <p className="text-base text-stone-600 dark:text-zinc-300 leading-relaxed max-w-xl">
                  من مشويات مطعم الهرم على الفحم إلى الكشري المصري، الشاورما
                  السوري، والمأكولات البحرية. اختر منطقتك واطلب في ثوانٍ مع الدفع
                  عند الاستلام.
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5 relative">
                    <label
                      htmlFor="hero-zone-select"
                      className="sr-only"
                    >
                      اختر منطقتك في العامرية
                    </label>
                    <MapPin className="w-4 h-4 text-[#C84300] dark:text-[#FF7A33] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="hero-zone-select"
                      value={selectedZoneId}
                      onChange={(e) => setSelectedZoneId(e.target.value)}
                      className="w-full h-11 pr-9 pl-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 text-sm font-medium text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                    >
                      {DELIVERY_ZONES.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-7 relative">
                    <label htmlFor="hero-search" className="sr-only">
                      ابحث عن مطعم أو أكلة
                    </label>
                    <Search className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="hero-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ابحث عن مطعم الهرم، كفتة، شاورما..."
                      className="w-full h-11 pr-9 pl-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400 pt-1 tabular-nums">
                  <span>
                    منطقة التوصيل: {selectedZone.name} · الرسوم{' '}
                    {selectedZone.deliveryFee} ج.م · المدة{' '}
                    {selectedZone.etaMinutes}
                  </span>
                  <span>توصيل مجاني فوق {FREE_DELIVERY_THRESHOLD} ج.م</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <a
                  href="#restaurants"
                  className="inline-flex items-center justify-center px-6 py-3 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  استكشف المطاعم المتاحة
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const alHaram = RESTAURANTS.find(
                      (r) => r.id === 'al-haram'
                    );
                    if (alHaram) setSelectedRestaurant(alHaram);
                  }}
                  className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 text-[#18181B] dark:text-zinc-100 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  اطلب من مطعم الهرم
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-72 sm:h-96 lg:h-full rounded-xl overflow-hidden border border-stone-200 dark:border-zinc-800 bg-stone-100 dark:bg-zinc-900">
                <ResilientImage
                  src={HERO_FEAST_IMAGE}
                  alt="سفرة مشويات مصرية طازجة في العامرية"
                  fallbackTitle="تطبيق هاتلي - العامرية"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Available Restaurants */}
        <section
          id="restaurants"
          className="max-w-6xl mx-auto px-4 sm:px-6 py-12 border-t border-stone-200 dark:border-zinc-800"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
            <div>
              <p className="text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1.5">
                شركاؤنا في العامرية · {RESTAURANTS.length} مطاعم متاحة الآن
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
                المطاعم المتاحة
              </h2>
            </div>

            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-1"
              role="tablist"
              aria-label="تصنيف المطاعم"
            >
              {CATEGORY_TABS.map((tab) => {
                const isActive = activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveCategory(tab.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#18181B] dark:bg-zinc-100 text-white dark:text-zinc-950'
                        : 'bg-white dark:bg-zinc-900 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-800 hover:bg-stone-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {searchQuery.trim() !== '' && (
            <div className="mb-6 flex items-center justify-between gap-4 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-lg px-4 py-3 text-sm">
              <span className="text-stone-700 dark:text-zinc-300">
                نتائج البحث عن:{' '}
                <span className="font-semibold text-[#18181B] dark:text-zinc-100">
                  {searchQuery}
                </span>{' '}
                ({filteredRestaurants.length} مطاعم)
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-semibold text-[#C84300] dark:text-[#FF7A33] hover:underline cursor-pointer whitespace-nowrap"
              >
                مسح البحث
              </button>
            </div>
          )}

          {/* Flagship Spotlight: مطعم الهرم */}
          {flagshipAlHaram && (
            <article className="mb-8 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div className="lg:col-span-5 h-64 lg:h-auto bg-stone-100 dark:bg-zinc-800">
                <ResilientImage
                  src={flagshipAlHaram.image}
                  alt={flagshipAlHaram.name}
                  fallbackTitle={flagshipAlHaram.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                    <span className="font-semibold text-[#C84300] dark:text-[#FF7A33]">
                      المطعم المميز في العامرية
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{flagshipAlHaram.cuisineText}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      تقييم {flagshipAlHaram.rating} (
                      {flagshipAlHaram.reviewCount})
                    </span>
                  </div>

                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
                    {flagshipAlHaram.name}
                  </h3>

                  <p className="text-sm sm:text-base text-stone-600 dark:text-zinc-300 leading-relaxed">
                    {flagshipAlHaram.description}
                  </p>

                  <div className="pt-2 border-t border-stone-100 dark:border-zinc-800">
                    <p className="text-xs font-medium text-stone-500 dark:text-zinc-400 mb-2.5">
                      أشهر الأصناف للطلب السريع:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {flagshipAlHaram.menu
                        .filter((m) => m.popular)
                        .slice(0, 3)
                        .map((dish) => (
                          <button
                            key={dish.id}
                            type="button"
                            onClick={() =>
                              handleAddItem(
                                flagshipAlHaram,
                                dish,
                                dish.variants?.[0]?.label,
                                dish.variants?.[0]?.price ?? dish.price,
                                cart.length > 0 &&
                                  cart[0].restaurantId !== flagshipAlHaram.id
                              )
                            }
                            className="text-right p-3 rounded-lg bg-stone-50 dark:bg-zinc-800/70 hover:bg-stone-100 dark:hover:bg-zinc-800 border border-stone-200 dark:border-zinc-700 transition-colors cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-[#18181B] dark:text-zinc-100 truncate">
                              {dish.name}
                            </p>
                            <p className="text-xs text-[#C84300] dark:text-[#FF7A33] font-bold mt-1 tabular-nums">
                              {dish.variants?.[0]?.price ?? dish.price} ج.م ·
                              أضف +
                            </p>
                          </button>
                        ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-stone-100 dark:border-zinc-800">
                  <div className="text-xs sm:text-sm text-stone-600 dark:text-zinc-300 tabular-nums">
                    <span>التوصيل خلال {flagshipAlHaram.deliveryTime}</span>
                    <span className="mx-2" aria-hidden="true">
                      ·
                    </span>
                    <span>الحد الأدنى {flagshipAlHaram.minOrder} ج.م</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedRestaurant(flagshipAlHaram)}
                    className="px-6 py-2.5 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    اطلب الآن
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* Uniform Restaurant Grid */}
          {gridRestaurants.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
              {gridRestaurants.map((rest) => (
                <article
                  key={rest.id}
                  className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="aspect-[4/3] bg-stone-100 dark:bg-zinc-800 overflow-hidden">
                    <ResilientImage
                      src={rest.image}
                      alt={rest.name}
                      fallbackTitle={rest.name}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-2">
                      <p className="text-xs text-stone-500 dark:text-zinc-400">
                        {rest.cuisineText}
                      </p>
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100">
                          {rest.name}
                        </h3>
                        <span className="text-xs font-semibold text-stone-700 dark:text-zinc-300 tabular-nums shrink-0">
                          تقييم {rest.rating} ({rest.reviewCount})
                        </span>
                      </div>
                      <p className="text-sm text-stone-600 dark:text-zinc-300 leading-relaxed">
                        {rest.description}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 flex items-center justify-between gap-4">
                      <div className="text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                        <span>{rest.deliveryTime}</span>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span>أقل طلب {rest.minOrder} ج.م</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedRestaurant(rest)}
                        className="px-5 py-2.5 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        اطلب الآن
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            !flagshipAlHaram && (
              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-10 text-center">
                <p className="font-display text-lg font-semibold text-[#18181B] dark:text-zinc-100 mb-2">
                  لا توجد مطاعم مطابقة لبحثك
                </p>
                <p className="text-sm text-stone-600 dark:text-zinc-400 mb-5">
                  جرّب البحث باسم طبق مختلف أو عرض جميع المطاعم المتاحة في
                  العامرية.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setSearchQuery('');
                  }}
                  className="px-5 py-2.5 rounded-lg bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-950 text-sm font-semibold cursor-pointer"
                >
                  عرض جميع المطاعم
                </button>
              </div>
            )
          )}
        </section>

        {/* Section 3: Order Tracking & History */}
        <OrderTrackingSection
          orders={orders}
          onAdvanceStatus={handleAdvanceStatus}
          onReorder={handleReorder}
        />

        {/* Section 4: About & Coverage */}
        <section
          id="about"
          className="max-w-6xl mx-auto px-4 sm:px-6 py-14 border-t border-stone-200 dark:border-zinc-800"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                تغطية محلية دقيقة
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
                مصمم لخدمة أهالي العامرية
              </h2>
              <p className="text-sm sm:text-base text-stone-600 dark:text-zinc-300 leading-relaxed">
                يربط تطبيق هاتلي أشهر مطاعم العامرية بالعملاء مباشرة دون تعقيد،
                مع وضوح تام في الأسعار، رسوم التوصيل حسب الحي، وخيارات الدفع
                النقدي أو عبر المحافظ الإلكترونية عند الاستلام.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1.5">
                <span className="text-xs font-bold text-[#C84300] dark:text-[#FF7A33] tabular-nums">
                  01
                </span>
                <h3 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                  نطاق العامرية بالكامل
                </h3>
                <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                  العامرية البلد، عبد القادر، النهضة، مرغم، وحتى برج العرب
                  الجديدة.
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1.5">
                <span className="text-xs font-bold text-[#C84300] dark:text-[#FF7A33] tabular-nums">
                  02
                </span>
                <h3 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                  أسعار المطعم الفعلية
                </h3>
                <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                  نفس قائمة وأسعار المطعم بدون رسوم خفية، وتوصيل مجاني فوق{' '}
                  {FREE_DELIVERY_THRESHOLD} ج.م.
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1.5">
                <span className="text-xs font-bold text-[#C84300] dark:text-[#FF7A33] tabular-nums">
                  03
                </span>
                <h3 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                  دفع مرن عند الاستلام
                </h3>
                <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                  ادفع كاش أو عبر فودافون كاش وإنستا باي عند استلام طلبك ساخناً.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500 dark:text-zinc-400">
          <p className="font-medium text-stone-700 dark:text-zinc-300">
            تطبيق هاتلي - العامرية · الإسكندرية
          </p>
          <div className="flex items-center gap-6">
            <a
              href="#restaurants"
              className="hover:text-[#18181B] dark:hover:text-zinc-100"
            >
              المطاعم
            </a>
            <a
              href="#orders"
              className="hover:text-[#18181B] dark:hover:text-zinc-100"
            >
              طلباتي
            </a>
            <a
              href="#about"
              className="hover:text-[#18181B] dark:hover:text-zinc-100"
            >
              مناطق التوصيل
            </a>
            <button
              type="button"
              onClick={handleAuthAction}
              className="hover:text-[#18181B] dark:hover:text-zinc-100 cursor-pointer"
            >
              {currentUser ? 'تسجيل الخروج' : 'تسجيل الدخول'}
            </button>
          </div>
        </div>
      </footer>

      <RestaurantMenuModal
        restaurant={selectedRestaurant}
        cart={cart}
        cartRestaurantName={cart[0]?.restaurantName || null}
        onClose={() => setSelectedRestaurant(null)}
        onAddItem={handleAddItem}
        onUpdateQuantity={handleUpdateQuantity}
        onOpenCart={() => setIsCartOpen(true)}
      />

      <CartDrawer
        isOpen={isCartOpen}
        isDark={isDark}
        cart={cart}
        selectedZone={selectedZone}
        zones={DELIVERY_ZONES}
        hasMapsKey={hasMapsKey}
        initialCoordinates={userGpsCoords}
        defaultName={currentUser?.name || ''}
        defaultPhone={currentUser?.phone || ''}
        onChangeZone={setSelectedZoneId}
        onClose={() => setIsCartOpen(false)}
        onUpdateQuantity={handleUpdateQuantity}
        onClearCart={() => setCart([])}
        onPlaceOrder={handlePlaceOrder}
      />
    </div>
    );
  }

  return (
    <MapsProviderWrapper apiKey={GOOGLE_MAPS_API_KEY}>
      {quotaBanner}
      {feedbackMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-5 z-50 max-w-sm bg-[#18181B] dark:bg-zinc-900 text-white px-4 py-3 rounded-lg shadow-lg border border-stone-700 dark:border-zinc-700 flex items-center justify-between gap-3 text-sm"
        >
          <span>{feedbackMessage}</span>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="إغلاق الإشعار"
            className="text-stone-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {content}
      <LocationEnforcementGate geo={liveGeo} />
    </MapsProviderWrapper>
  );
}
