import { useEffect, useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { FREE_DELIVERY_THRESHOLD } from '../data/amreyaData';
import {
  CartItem,
  DeliveryZone,
  LatLngCoords,
  LocationMode,
  PaymentMethod,
} from '../types';
import { CheckoutLocationPicker } from './CheckoutLocationPicker';

interface CartDrawerProps {
  isOpen: boolean;
  isDark: boolean;
  cart: CartItem[];
  selectedZone: DeliveryZone;
  zones: DeliveryZone[];
  hasMapsKey: boolean;
  initialCoordinates?: LatLngCoords | null;
  defaultName?: string;
  defaultPhone?: string;
  onChangeZone: (zoneId: string) => void;
  onClose: () => void;
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  onClearCart: () => void;
  onPlaceOrder: (payload: {
    customerName: string;
    customerPhone: string;
    address: string;
    locationMode: LocationMode;
    coordinates?: LatLngCoords;
    notes: string;
    paymentMethod: PaymentMethod;
  }) => void;
}

export function CartDrawer({
  isOpen,
  isDark,
  cart,
  selectedZone,
  zones,
  hasMapsKey,
  initialCoordinates = null,
  defaultName = '',
  defaultPhone = '',
  onChangeZone,
  onClose,
  onUpdateQuantity,
  onClearCart,
  onPlaceOrder,
}: CartDrawerProps) {
  const [customerName, setCustomerName] = useState(defaultName);
  const [customerPhone, setCustomerPhone] = useState(defaultPhone);
  const [locationMode, setLocationMode] = useState<LocationMode>('gps');
  const [coordinates, setCoordinates] = useState<LatLngCoords | null>(
    initialCoordinates
  );
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (initialCoordinates && !coordinates) {
      setCoordinates(initialCoordinates);
    }
  }, [initialCoordinates, coordinates]);

  useEffect(() => {
    if (defaultName && !customerName) setCustomerName(defaultName);
    if (defaultPhone && !customerPhone) setCustomerPhone(defaultPhone);
  }, [defaultName, defaultPhone, customerName, customerPhone]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const subtotal = cart.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const qualifiesFreeDelivery = subtotal >= FREE_DELIVERY_THRESHOLD;
  const deliveryFee =
    cart.length === 0 || qualifiesFreeDelivery ? 0 : selectedZone.deliveryFee;
  const total = subtotal + deliveryFee;
  const remainingForFree = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddress = address.trim();

    if (cleanName.length < 2) {
      setFormError('يرجى كتابة الاسم بالكامل.');
      return;
    }
    if (!/^01[0125][0-9]{8}$/.test(cleanPhone)) {
      setFormError('يرجى إدخال رقم موبايل مصري صحيح مكوّن من 11 رقم.');
      return;
    }
    if (locationMode === 'gps' && !coordinates) {
      setFormError(
        'يرجى الضغط على زر التحديد التلقائي (GPS) أو النقر على الخريطة لتثبيت موقعك، أو التحويل إلى كتابة العنوان بالتفصيل.'
      );
      return;
    }
    if (locationMode === 'manual' && cleanAddress.length < 6) {
      setFormError('يرجى كتابة العنوان بالتفصيل (الشارع، رقم العمارة، الدور).');
      return;
    }

    const resolvedAddress =
      locationMode === 'gps'
        ? cleanAddress || 'موقع محدد عبر الخريطة (GPS)'
        : cleanAddress;

    setFormError(null);
    onPlaceOrder({
      customerName: cleanName,
      customerPhone: cleanPhone,
      address: resolvedAddress,
      locationMode,
      coordinates:
        locationMode === 'gps' && coordinates ? coordinates : undefined,
      notes: notes.trim(),
      paymentMethod,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-900 h-full shadow-2xl border-r border-stone-200 dark:border-zinc-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#C84300] dark:text-[#FF7A33]" />
            <h2
              id="cart-drawer-title"
              className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100"
            >
              سلة الطلبات
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>إفراغ</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق السلة"
              className="w-9 h-9 rounded-lg border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center text-stone-700 dark:text-zinc-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {cart.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
            <div className="w-14 h-14 rounded-full bg-stone-100 dark:bg-zinc-800 flex items-center justify-center mb-4 text-stone-400 dark:text-zinc-400">
              <ShoppingBag className="w-7 h-7" strokeWidth={1.5} />
            </div>
            <h3 className="font-display text-lg font-semibold text-[#18181B] dark:text-zinc-100 mb-1">
              السلة فارغة حالياً
            </h3>
            <p className="text-sm text-stone-600 dark:text-zinc-400 max-w-xs mb-6 leading-relaxed">
              تصفح مطاعم العامرية واختر وجبتك المفضلة من مطعم الهرم أو باقي المطاعم
              لإضافتها هنا.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              استعراض المطاعم
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            <div>
              <p className="text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
                الطلب من
              </p>
              <p className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                {cart[0].restaurantName}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 text-xs text-stone-700 dark:text-zinc-300">
              {qualifiesFreeDelivery ? (
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  تهانينا: حصلت على توصيل مجاني داخل {selectedZone.name}.
                </p>
              ) : (
                <p className="tabular-nums">
                  أضف أصناف بقيمة{' '}
                  <span className="font-bold text-[#18181B] dark:text-zinc-100">
                    {remainingForFree} ج.م
                  </span>{' '}
                  للحصول على توصيل مجاني (الحد {FREE_DELIVERY_THRESHOLD} ج.م).
                </p>
              )}
            </div>

            <ul className="divide-y divide-stone-200 dark:divide-zinc-800 border-y border-stone-200 dark:border-zinc-800">
              {cart.map((item) => (
                <li
                  key={item.cartKey}
                  className="py-4 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1">
                    <p className="text-sm font-semibold text-[#18181B] dark:text-zinc-100">
                      {item.name}
                    </p>
                    {item.variantLabel && (
                      <p className="text-xs text-stone-500 dark:text-zinc-400">
                        الحجم: {item.variantLabel}
                      </p>
                    )}
                    <p className="text-xs font-semibold text-stone-700 dark:text-zinc-300 tabular-nums">
                      {item.unitPrice * item.quantity} ج.م
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1.5 bg-stone-100 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 rounded-lg p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(item.cartKey, 1)}
                      aria-label="زيادة"
                      className="w-7 h-7 rounded bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100 flex items-center justify-center border border-stone-200 dark:border-zinc-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold text-[#18181B] dark:text-zinc-100 tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(item.cartKey, -1)}
                      aria-label="إنقاص"
                      className="w-7 h-7 rounded bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100 flex items-center justify-center border border-stone-200 dark:border-zinc-700 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="space-y-2 text-sm tabular-nums">
              <div className="flex items-center justify-between text-stone-600 dark:text-zinc-300">
                <span>المجموع الفرعي</span>
                <span>{subtotal} ج.م</span>
              </div>
              <div className="flex items-center justify-between text-stone-600 dark:text-zinc-300">
                <span>رسوم التوصيل ({selectedZone.name})</span>
                <span>
                  {deliveryFee === 0 ? 'مجاني' : `${deliveryFee} ج.م`}
                </span>
              </div>
              <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between text-base font-bold text-[#18181B] dark:text-zinc-100">
                <span>الإجمالي المستحق</span>
                <span>{total} ج.م</span>
              </div>
            </div>

            <form
              id="checkout-form"
              onSubmit={handleSubmit}
              className="space-y-4 pt-2 border-t border-stone-200 dark:border-zinc-800"
            >
              <h3 className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                بيانات التوصيل والدفع
              </h3>

              <div>
                <label
                  htmlFor="checkout-zone"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  منطقة التوصيل
                </label>
                <select
                  id="checkout-zone"
                  value={selectedZone.id}
                  onChange={(e) => onChangeZone(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} — توصيل {z.deliveryFee} ج.م ({z.etaMinutes})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="checkout-name"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  الاسم بالكامل
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="مثال: أحمد محمود"
                  className="w-full h-11 px-3.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
                />
              </div>

              <div>
                <label
                  htmlFor="checkout-phone"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  رقم الموبايل
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  dir="ltr"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="01012345678"
                  className="w-full h-11 px-3.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-right tabular-nums text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
                />
              </div>

              <CheckoutLocationPicker
                zoneName={selectedZone.name}
                locationMode={locationMode}
                coordinates={coordinates}
                address={address}
                hasMapsKey={hasMapsKey}
                isDark={isDark}
                onChangeMode={(mode) => {
                  setLocationMode(mode);
                  setFormError(null);
                }}
                onChangeCoordinates={(coords) => {
                  setCoordinates(coords);
                  setFormError(null);
                }}
                onChangeAddress={(val) => {
                  setAddress(val);
                  setFormError(null);
                }}
              />

              <div>
                <span className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5">
                  طريقة الدفع
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`h-11 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      paymentMethod === 'cash'
                        ? 'border-[#C84300] bg-[#C84300]/10 dark:bg-[#C84300]/20 text-[#C84300] dark:text-[#FF7A33]'
                        : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    الدفع عند الاستلام
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('vodafone_cash')}
                    className={`h-11 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      paymentMethod === 'vodafone_cash'
                        ? 'border-[#C84300] bg-[#C84300]/10 dark:bg-[#C84300]/20 text-[#C84300] dark:text-[#FF7A33]'
                        : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-stone-700 dark:text-zinc-300 hover:bg-stone-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    فودافون كاش / انستا باي
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="checkout-notes"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  ملاحظات إضافية (اختياري)
                </label>
                <textarea
                  id="checkout-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: بدون شطة، زيادة طحينة، رن الجرس عند الوصول"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
                />
              </div>

              {formError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2.5"
                >
                  {formError}
                </p>
              )}
            </form>
          </div>
        )}

        {cart.length > 0 && (
          <div className="px-6 py-4 border-t border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <button
              type="submit"
              form="checkout-form"
              className="w-full h-12 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold transition-colors cursor-pointer tabular-nums"
            >
              تأكيد الطلب الآن ({total} ج.م)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
