import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Navigation,
  PlusCircle,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  CashSettlementRecord,
  DriverLiveLocation,
  Order,
  UserAccount,
} from '../types';
import {
  FleetStreamStatus,
  SupervisorLiveDriversMap,
} from './SupervisorLiveDriversMap';
import { ThemeToggleButton } from './ThemeToggleButton';

interface DriverLedgerRow {
  phone: string;
  name: string;
  vehicleType: string;
  unsettledOrderIds: string[];
  unsettledCashOrdersCount: number;
  pendingCashTotal: number;
  pendingDriverBalance: number;
  lifetimeDeliveredCount: number;
  lifetimeCashTotal: number;
  lastSettledIso?: string;
}

interface SupervisorDashboardViewProps {
  currentUser: UserAccount | null;
  users: UserAccount[];
  orders: Order[];
  settlements: CashSettlementRecord[];
  hasMapsKey: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onConfirmSettlement: (
    orderIds: string[],
    receipt: CashSettlementRecord
  ) => void;
  onCreateSampleCashDelivery?: (driverPhone: string, driverName: string) => void;
  onExitPortal: () => void;
}

const DEMO_DRIVER_FALLBACK = {
  phone: '01055443322',
  name: 'أحمد السريع',
  vehicleType: 'دراجة نارية',
};

const API_BASE = '/api/supervisor';

export function SupervisorDashboardView({
  currentUser,
  users,
  orders,
  settlements,
  hasMapsKey,
  isDark,
  onToggleTheme,
  onConfirmSettlement,
  onCreateSampleCashDelivery,
  onExitPortal,
}: SupervisorDashboardViewProps) {
  // Token kept strictly in React memory (never persisted in localStorage/sessionStorage)
  const [supervisorToken, setSupervisorToken] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'loading' | 'env' | 'claimed' | 'unclaimed'>(
    'loading'
  );
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [settlingDriverPhone, setSettlingDriverPhone] = useState<string | null>(
    null
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [liveDrivers, setLiveDrivers] = useState<DriverLiveLocation[]>([]);
  const [streamStatus, setStreamStatus] =
    useState<FleetStreamStatus>('connecting');
  const [refreshingLocations, setRefreshingLocations] = useState(false);
  const [selectedMapDriverPhone, setSelectedMapDriverPhone] = useState<
    string | null
  >(null);
  const [mapFocusNonce, setMapFocusNonce] = useState(0);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/status`)
      .then((res) => res.json())
      .then((data: { mode?: 'env' | 'claimed' | 'unclaimed' }) => {
        if (!active) return;
        setAuthMode(data.mode || 'env');
      })
      .catch(() => {
        if (!active) return;
        setAuthMode('env');
        setAuthError('تعذر الاتصال بخادم التحقق الخاص بالمشرف.');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcodeInput.trim().length < 6) {
      setAuthError('يرجى اختيار رمز مرور لا يقل عن 6 أحرف أو أرقام.');
      return;
    }
    if (passcodeInput !== confirmPasscodeInput) {
      setAuthError('كلمتا رمز المشرف غير متطابقتين.');
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch(`${API_BASE}/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'تعذر إعداد رمز المشرف.');
        return;
      }
      setSupervisorToken(data.token);
      setAuthMode('claimed');
      setPasscodeInput('');
      setConfirmPasscodeInput('');
    } catch {
      setAuthError('تعذر الاتصال بالخادم لتأمين رمز المشرف.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) {
      setAuthError('يرجى إدخال رمز المشرف للمتابعة.');
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'غير مسموح بالدخول: رمز المشرف غير صحيح.');
        return;
      }
      setSupervisorToken(data.token);
      setPasscodeInput('');
    } catch {
      setAuthError('تعذر التحقق من رمز المشرف عبر الخادم.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const fetchLiveDriversSnapshot = useCallback(async () => {
    if (!supervisorToken) return;
    setRefreshingLocations(true);
    try {
      const res = await fetch(`${API_BASE}/drivers/locations`, {
        headers: { Authorization: `Bearer ${supervisorToken}` },
      });
      if (res.status === 401) {
        setSupervisorToken(null);
        setAuthError('انتهت صلاحية جلسة المشرف. يرجى إعادة التحقق للمتابعة.');
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { drivers?: DriverLiveLocation[] };
      if (Array.isArray(data.drivers)) {
        setLiveDrivers(data.drivers);
      }
    } catch {
      // Ignore transient network errors on manual refresh
    } finally {
      setRefreshingLocations(false);
    }
  }, [supervisorToken]);

  useEffect(() => {
    if (!supervisorToken) {
      setLiveDrivers([]);
      setStreamStatus('connecting');
      return;
    }

    let cancelled = false;
    let activeController: AbortController | null = null;

    const connectSseStream = async () => {
      if (cancelled) return;
      activeController = new AbortController();
      setStreamStatus((prev) =>
        prev === 'live' ? 'reconnecting' : 'connecting'
      );

      try {
        const res = await fetch(`${API_BASE}/drivers/stream`, {
          headers: { Authorization: `Bearer ${supervisorToken}` },
          signal: activeController.signal,
        });

        if (res.status === 401) {
          if (!cancelled) {
            setSupervisorToken(null);
            setAuthError('انتهت صلاحية جلسة المشرف. يرجى إعادة التحقق للمتابعة.');
          }
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error(`Stream status ${res.status}`);
        }

        if (!cancelled) {
          setStreamStatus('live');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let separatorIndex = buffer.indexOf('\n\n');
          while (separatorIndex !== -1) {
            const rawChunk = buffer.slice(0, separatorIndex);
            buffer = buffer.slice(separatorIndex + 2);
            separatorIndex = buffer.indexOf('\n\n');

            const trimmed = rawChunk.trim();
            if (!trimmed || trimmed.startsWith(':')) continue;

            let eventType = 'message';
            const dataLines: string[] = [];

            for (const line of trimmed.split('\n')) {
              if (line.startsWith('event:')) {
                eventType = line.slice('event:'.length).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice('data:'.length).trim());
              }
            }

            if (dataLines.length === 0) continue;
            const rawJson = dataLines.join('\n');

            try {
              if (eventType === 'snapshot') {
                const parsed = JSON.parse(rawJson) as {
                  drivers?: DriverLiveLocation[];
                };
                if (Array.isArray(parsed.drivers)) {
                  setLiveDrivers(parsed.drivers);
                }
              } else if (eventType === 'driver:location') {
                const incoming = JSON.parse(rawJson) as DriverLiveLocation;
                if (incoming && incoming.phone) {
                  setLiveDrivers((prev) => {
                    const idx = prev.findIndex(
                      (d) => d.phone === incoming.phone
                    );
                    if (idx === -1) return [incoming, ...prev];
                    const next = [...prev];
                    next[idx] = incoming;
                    return next;
                  });
                }
              }
            } catch {
              // Ignore malformed SSE payload
            }
          }
        }

        if (!cancelled) {
          setStreamStatus('reconnecting');
          reconnectTimerRef.current = window.setTimeout(connectSseStream, 3000);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setStreamStatus('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connectSseStream, 3500);
      }
    };

    connectSseStream();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      activeController?.abort();
    };
  }, [supervisorToken]);

  const handleSelectMapDriver = (phone: string | null, shouldPan = true) => {
    setSelectedMapDriverPhone(phone);
    if (phone && shouldPan) {
      setMapFocusNonce((n) => n + 1);
      const mapEl = document.getElementById('supervisor-live-map');
      if (mapEl) {
        mapEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  };

  const liveDriversByPhone = useMemo(() => {
    const map: Record<string, DriverLiveLocation> = {};
    liveDrivers.forEach((d) => {
      map[d.phone] = d;
    });
    return map;
  }, [liveDrivers]);

  const driverRows = useMemo<DriverLedgerRow[]>(() => {
    if (!supervisorToken) return [];

    const driversMap = new Map<
      string,
      { phone: string; name: string; vehicleType: string }
    >();

    // Registered driver accounts
    users
      .filter((u) => u.role === 'driver')
      .forEach((u) => {
        driversMap.set(u.phone, {
          phone: u.phone,
          name: u.name,
          vehicleType: u.vehicleType || 'دراجة نارية',
        });
      });

    // Any driver assigned on orders
    orders.forEach((o) => {
      if (o.assignedDriverPhone && !driversMap.has(o.assignedDriverPhone)) {
        driversMap.set(o.assignedDriverPhone, {
          phone: o.assignedDriverPhone,
          name: o.assignedDriverName || 'مندوب توصيل',
          vehicleType: 'دراجة نارية',
        });
      }
    });

    // Any driver broadcasting live GPS
    liveDrivers.forEach((d) => {
      if (!driversMap.has(d.phone)) {
        driversMap.set(d.phone, {
          phone: d.phone,
          name: d.name,
          vehicleType: d.vehicleType || 'دراجة نارية',
        });
      }
    });

    // Ensure primary demo driver is always listed for operational tracking
    if (!driversMap.has(DEMO_DRIVER_FALLBACK.phone)) {
      driversMap.set(DEMO_DRIVER_FALLBACK.phone, DEMO_DRIVER_FALLBACK);
    }

    return Array.from(driversMap.values()).map((driver) => {
      const driverDeliveredOrders = orders.filter(
        (o) =>
          o.status === 'delivered' &&
          (o.assignedDriverPhone === driver.phone ||
            (!o.assignedDriverPhone &&
              driver.phone === DEMO_DRIVER_FALLBACK.phone))
      );

      const unsettledDelivered = driverDeliveredOrders.filter(
        (o) => !o.cashSettledAtIso
      );

      const pendingCashTotal = unsettledDelivered
        .filter((o) => o.paymentMethod === 'cash')
        .reduce((sum, o) => sum + o.total, 0);

      const pendingDriverBalance = unsettledDelivered.reduce(
        (sum, o) => sum + o.deliveryFee + (o.tipAmount ?? 0),
        0
      );

      const lifetimeCashTotal = driverDeliveredOrders
        .filter((o) => o.paymentMethod === 'cash')
        .reduce((sum, o) => sum + o.total, 0);

      const lastDriverSettlement = settlements.find(
        (s) => s.driverPhone === driver.phone
      );

      return {
        phone: driver.phone,
        name: driver.name,
        vehicleType: driver.vehicleType,
        unsettledOrderIds: unsettledDelivered.map((o) => o.id),
        unsettledCashOrdersCount: unsettledDelivered.filter(
          (o) => o.paymentMethod === 'cash'
        ).length,
        pendingCashTotal,
        pendingDriverBalance,
        lifetimeDeliveredCount: driverDeliveredOrders.length,
        lifetimeCashTotal,
        lastSettledIso: lastDriverSettlement?.settledAtIso,
      };
    });
  }, [supervisorToken, users, orders, settlements, liveDrivers]);

  const filteredDriverRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return driverRows;
    return driverRows.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.phone.toLowerCase().includes(q) ||
        d.vehicleType.toLowerCase().includes(q)
    );
  }, [driverRows, searchTerm]);

  const fleetTotals = useMemo(() => {
    return driverRows.reduce(
      (acc, row) => ({
        driversCount: acc.driversCount + 1,
        pendingCashSum: acc.pendingCashSum + row.pendingCashTotal,
        pendingBalanceSum: acc.pendingBalanceSum + row.pendingDriverBalance,
        settledCount:
          acc.settledCount +
          (row.pendingCashTotal === 0 && row.pendingDriverBalance === 0
            ? 1
            : 0),
      }),
      {
        driversCount: 0,
        pendingCashSum: 0,
        pendingBalanceSum: 0,
        settledCount: 0,
      }
    );
  }, [driverRows]);

  const handleSettleDriverCash = async (row: DriverLedgerRow) => {
    if (!supervisorToken) return;
    if (row.pendingCashTotal === 0 && row.pendingDriverBalance === 0) return;

    setSettlingDriverPhone(row.phone);
    setActionError(null);
    setActionSuccess(null);

    try {
      const res = await fetch(`${API_BASE}/settlements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${supervisorToken}`,
        },
        body: JSON.stringify({
          driverPhone: row.phone,
          driverName: row.name,
          cashCollectedSettled: row.pendingCashTotal,
          driverBalanceSettled: row.pendingDriverBalance,
          orderIds: row.unsettledOrderIds,
        }),
      });

      const data = (await res.json()) as {
        receipt?: CashSettlementRecord;
        error?: string;
      };

      if (res.status === 401) {
        setSupervisorToken(null);
        setAuthError('انتهت صلاحية جلسة المشرف. يرجى إعادة التحقق للمتابعة.');
        return;
      }

      if (!res.ok || !data.receipt) {
        setActionError(data.error || 'تعذر تسجيل استلام الكاش وتصفية الرصيد.');
        return;
      }

      onConfirmSettlement(row.unsettledOrderIds, data.receipt);
      setActionSuccess(
        `تم تأكيد استلام ${data.receipt.cashCollectedSettled} ج.م وتصفية رصيد المندوب ${row.name} (إيصال #${data.receipt.id})`
      );
    } catch {
      setActionError('حدث خطأ في الاتصال أثناء تسجيل استلام الكاش.');
    } finally {
      setSettlingDriverPhone(null);
    }
  };

  // Strict Protection Gate: No driver/financial data renders until verified by server
  if (!supervisorToken) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100">
        <header className="border-b border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <span className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100">
              هاتلي · بوابة المشرف المحمية
            </span>
            <div className="flex items-center gap-2.5">
              <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
              <button
                type="button"
                onClick={onExitPortal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-[#18181B] dark:text-zinc-100 cursor-pointer whitespace-nowrap"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>العودة للتطبيق</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#18181B] dark:bg-zinc-800 text-white flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100">
                {authMode === 'unclaimed'
                  ? 'إعداد رمز المشرف لأول مرة'
                  : 'منطقة مقيدة — دخول المشرف فقط'}
              </h1>
              <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                {authMode === 'unclaimed'
                  ? 'لم يتم تعيين رمز المشرف في إعدادات البيئة بعد. قم بتعيين رمز سري لحماية صفحة التحصيل النقدي وتصفية أرصدة المندوبين.'
                  : 'هذه الصفحة مخفية ومحمية؛ يُمنع دخول العملاء أو المطاعم أو المندوبين بدون رمز التحقق المعتمد للمشرف.'}
              </p>
            </div>

            {currentUser && (
              <div
                role="status"
                className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  الحساب المفتوح حالياً ({currentUser.name}) لا يملك صلاحية
                  المشرف التلقائية. يلزم إدخال رمز المشرف للوصول.
                </span>
              </div>
            )}

            {authMode === 'loading' ? (
              <p className="text-center text-xs text-stone-500 dark:text-zinc-400 py-4">
                جاري التحقق من حالة الحماية...
              </p>
            ) : authMode === 'unclaimed' ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="supervisor-setup-passcode"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    اختر رمز المشرف السري (6 أحرف على الأقل)
                  </label>
                  <div className="relative">
                    <input
                      id="supervisor-setup-passcode"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={passcodeInput}
                      onChange={(e) => {
                        setPasscodeInput(e.target.value);
                        setAuthError(null);
                      }}
                      placeholder="••••••••"
                      className="w-full h-11 px-3.5 pl-10 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((p) => !p)}
                      aria-label={showPasscode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPasscode ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="supervisor-setup-confirm"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    تأكيد رمز المشرف
                  </label>
                  <input
                    id="supervisor-setup-confirm"
                    type={showPasscode ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPasscodeInput}
                    onChange={(e) => {
                      setConfirmPasscodeInput(e.target.value);
                      setAuthError(null);
                    }}
                    placeholder="••••••••"
                    className="w-full h-11 px-3.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                  />
                </div>

                {authError && (
                  <p
                    role="alert"
                    className="text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2.5"
                  >
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full h-11 rounded-lg bg-[#C84300] hover:bg-[#B03A00] disabled:bg-stone-400 text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  {authSubmitting
                    ? 'جاري التأمين والدخول...'
                    : 'حفظ الرمز وفتح لوحة المشرف'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="supervisor-login-passcode"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    رمز دخول المشرف
                  </label>
                  <div className="relative">
                    <input
                      id="supervisor-login-passcode"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      value={passcodeInput}
                      onChange={(e) => {
                        setPasscodeInput(e.target.value);
                        setAuthError(null);
                      }}
                      placeholder="أدخل رمز المشرف المعتمد"
                      className="w-full h-11 px-3.5 pl-10 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((p) => !p)}
                      aria-label={showPasscode ? 'إخفاء الرمز' : 'إظهار الرمز'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showPasscode ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {authError && (
                  <p
                    role="alert"
                    className="text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2.5"
                  >
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full h-11 rounded-lg bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white disabled:bg-stone-400 text-white dark:text-zinc-950 text-sm font-bold transition-colors cursor-pointer"
                >
                  {authSubmitting ? 'جاري التحقق...' : 'تحقق ودخول لوحة المشرف'}
                </button>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  // Verified Supervisor Workspace
  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100">
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border-b border-stone-200 dark:border-zinc-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#C84300] dark:text-[#FF7A33] shrink-0" />
            <span className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100 whitespace-nowrap">
              لوحة تحكم المشرف · هاتلي
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={() => setSupervisorToken(null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-[#18181B] dark:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>قفل اللوحة</span>
            </button>
            <button
              type="button"
              onClick={onExitPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة للتطبيق</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-stone-200 dark:border-zinc-800">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#C84300] dark:text-[#FF7A33]">
              إدارة المندوبين والتحصيل النقدي
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
              متابعة الأرصدة واستلام الكاش
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-zinc-400">
              اضغط على (تسجيل الاستلام) أمام أي مندوب لتأكيد استلام التحصيل
              النقدي وتصفية رصيده فوراً.
            </p>
          </div>

          {onCreateSampleCashDelivery && (
            <button
              type="button"
              onClick={() => {
                const target = driverRows[0] || DEMO_DRIVER_FALLBACK;
                onCreateSampleCashDelivery(target.phone, target.name);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-[#18181B] dark:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33]" />
              <span>إضافة تحصيل كاش تجريبي</span>
            </button>
          )}
        </section>

        {/* Fleet Totals Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
          <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
            <p className="text-xs text-stone-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-stone-400" />
              <span>عدد المندوبين</span>
            </p>
            <p className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
              {fleetTotals.driversCount} مندوبين
            </p>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400">
              مصفّى الرصيد: {fleetTotals.settledCount} من {fleetTotals.driversCount}
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
            <p className="text-xs text-stone-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5 text-[#C84300] dark:text-[#FF7A33]" />
              <span>إجمالي التحصيل النقدي المعلق</span>
            </p>
            <p className="font-display text-2xl font-bold text-[#C84300] dark:text-[#FF7A33]">
              {fleetTotals.pendingCashSum} ج.م
            </p>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400">
              إجمالي الكاش المطلوب استلامه من المندوبين
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 space-y-1">
            <p className="text-xs text-stone-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>إجمالي أرصدة المندوبين الحالية</span>
            </p>
            <p className="font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {fleetTotals.pendingBalanceSum} ج.م
            </p>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400">
              رسوم توصيل + تيبس قبل التصفية
            </p>
          </div>
        </section>

        {/* Interactive Real-Time Drivers Map */}
        <SupervisorLiveDriversMap
          drivers={liveDrivers}
          orders={orders}
          hasMapsKey={hasMapsKey}
          isDark={isDark}
          streamStatus={streamStatus}
          selectedDriverPhone={selectedMapDriverPhone}
          focusNonce={mapFocusNonce}
          onSelectDriver={handleSelectMapDriver}
          onManualRefresh={fetchLiveDriversSnapshot}
          refreshing={refreshingLocations}
        />

        {actionSuccess && (
          <div
            role="status"
            className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs font-semibold text-red-900 dark:text-red-200"
          >
            {actionError}
          </div>
        )}

        {/* Drivers List with Balances, Cash Collections & Settle Action */}
        <section className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100">
              قائمة المندوبين ({filteredDriverRows.length})
            </h2>

            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث باسم المندوب أو رقم الموبايل..."
              className="h-9 w-full sm:w-64 px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950 text-xs text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 focus:outline-none focus:border-[#C84300]"
            />
          </div>

          {filteredDriverRows.length === 0 ? (
            <p className="p-8 text-center text-xs text-stone-500 dark:text-zinc-400">
              لا يوجد مندوبون مطابقون للبحث.
            </p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-zinc-800">
              {filteredDriverRows.map((row) => {
                const isSettled =
                  row.pendingCashTotal === 0 && row.pendingDriverBalance === 0;
                const isSubmitting = settlingDriverPhone === row.phone;
                const liveDriver = liveDriversByPhone[row.phone];

                return (
                  <div
                    key={row.phone}
                    className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-stone-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <h3 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                          {row.name}
                        </h3>
                        {liveDriver?.isOnline && (
                          <button
                            type="button"
                            onClick={() => handleSelectMapDriver(row.phone, true)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>متصل · تتبع على الخريطة</span>
                          </button>
                        )}
                        <span
                          className="text-stone-300 dark:text-zinc-700"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                        <span
                          dir="ltr"
                          className="text-stone-600 dark:text-zinc-300 tabular-nums font-medium"
                        >
                          {row.phone}
                        </span>
                        <span
                          className="text-stone-300 dark:text-zinc-700"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                        <span className="text-stone-500 dark:text-zinc-400">
                          {row.vehicleType}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                        <span>
                          الطلبات المسلمة: {row.lifetimeDeliveredCount}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          إجمالي التحصيل التاريخي: {row.lifetimeCashTotal} ج.م
                        </span>
                        {row.lastSettledIso && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              آخر استلام:{' '}
                              {new Date(row.lastSettledIso).toLocaleTimeString(
                                'ar-EG',
                                { hour: '2-digit', minute: '2-digit' }
                              )}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-5 pt-2 lg:pt-0 border-t lg:border-t-0 border-stone-100 dark:border-zinc-800 tabular-nums shrink-0">
                      <div>
                        <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                          الرصيد الحالي
                        </p>
                        <p
                          className={`text-sm font-bold ${
                            row.pendingDriverBalance > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-stone-500 dark:text-zinc-400'
                          }`}
                        >
                          {row.pendingDriverBalance} ج.م
                        </p>
                      </div>

                      <div>
                        <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                          التحصيل النقدي (كاش)
                        </p>
                        <p
                          className={`text-sm font-bold ${
                            row.pendingCashTotal > 0
                              ? 'text-[#C84300] dark:text-[#FF7A33]'
                              : 'text-stone-500 dark:text-zinc-400'
                          }`}
                        >
                          {row.pendingCashTotal} ج.م
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isSettled || isSubmitting}
                        onClick={() => handleSettleDriverCash(row)}
                        className={`h-10 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          isSettled
                            ? 'bg-stone-100 dark:bg-zinc-800 text-stone-500 dark:text-zinc-400 border border-stone-200 dark:border-zinc-700 cursor-not-allowed'
                            : 'bg-[#C84300] hover:bg-[#B03A00] disabled:bg-stone-400 text-white cursor-pointer'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isSubmitting
                            ? 'جاري التصفية...'
                            : isSettled
                              ? 'الرصيد مصفّى (0 ج.م)'
                              : 'تسجيل الاستلام'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Cash Settlement Receipts Log */}
        <section className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#C84300] dark:text-[#FF7A33]" />
            <h2 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
              سجل إيصالات استلام الكاش وتصفية الأرصدة ({settlements.length})
            </h2>
          </div>

          {settlements.length === 0 ? (
            <p className="p-8 text-center text-xs text-stone-500 dark:text-zinc-400">
              لم يتم تسجيل أي عملية استلام كاش بعد.
            </p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-zinc-800">
              {settlements.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#18181B] dark:text-zinc-100">
                      إيصال #{item.id} · {item.driverName} (
                      <span dir="ltr">{item.driverPhone}</span>)
                    </p>
                    <p className="text-stone-500 dark:text-zinc-400">
                      {new Date(item.settledAtIso).toLocaleString('ar-EG')} ·{' '}
                      {item.ordersCount} طلبات تمت تصفيتها
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-[#C84300] dark:text-[#FF7A33]">
                      كاش مستلم: {item.cashCollectedSettled} ج.م
                    </span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      رصيد مصفّى: {item.driverBalanceSettled} ج.م
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
