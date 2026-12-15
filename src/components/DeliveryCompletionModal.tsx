import { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Star, X } from 'lucide-react';
import { Order } from '../types';

interface DeliveryCompletionModalProps {
  order: Order | null;
  onCancel: () => void;
  onConfirm: (payload: {
    rating: number;
    tipAmount: number;
    deliveryNote?: string;
  }) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'سيئة جداً',
  2: 'دون المستوى',
  3: 'مقبولة',
  4: 'جيدة',
  5: 'ممتازة',
};

const QUICK_TIP_AMOUNTS = [0, 10, 20, 50];

export function DeliveryCompletionModal({
  order,
  onCancel,
  onConfirm,
}: DeliveryCompletionModalProps) {
  const [rating, setRating] = useState<number>(0);
  const [hoveredRating, setHoveredRating] = useState<number>(0);
  const [tipInput, setTipInput] = useState<string>('0');
  const [deliveryNote, setDeliveryNote] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setRating(0);
    setHoveredRating(0);
    setTipInput('0');
    setDeliveryNote('');
    setValidationError(null);
  }, [order?.id]);

  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, onCancel]);

  if (!order) return null;

  const parsedTip =
    tipInput.trim() === '' || Number.isNaN(Number(tipInput))
      ? 0
      : Math.max(0, Number(tipInput));
  const activeStars = hoveredRating || rating;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1 || rating > 5) {
      setValidationError(
        'يرجى اختيار تقييم من 1 إلى 5 نجوم لتأكيد إنهاء الطلب.'
      );
      return;
    }
    if (tipInput.trim() === '' || Number.isNaN(Number(tipInput)) || Number(tipInput) < 0) {
      setValidationError(
        'يرجى إدخال قيمة التيبس الفعلي المستلم (0 إذا لم يوجد تيبس).'
      );
      return;
    }

    setValidationError(null);
    onConfirm({
      rating,
      tipAmount: Number(Number(tipInput).toFixed(2)),
      deliveryNote: deliveryNote.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-rating-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#C84300] dark:text-[#FF7A33] tabular-nums">
              إنهاء توصيل طلب #{order.id}
            </p>
            <h2
              id="delivery-rating-modal-title"
              className="font-display text-lg font-bold text-[#18181B] dark:text-zinc-100"
            >
              تقييم التوصيل وتسجيل التيبس
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="إغلاق نافذة التقييم"
            className="w-9 h-9 rounded-lg border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center text-stone-600 dark:text-zinc-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Order summary bar */}
          <div className="rounded-lg bg-stone-50 dark:bg-zinc-800/70 border border-stone-200 dark:border-zinc-700 px-4 py-3 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#18181B] dark:text-zinc-100">
                {order.customerName}
              </span>
              <span className="text-stone-500 dark:text-zinc-400">
                {order.restaurantName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-stone-600 dark:text-zinc-300 tabular-nums">
              <span>إجمالي الفاتورة: {order.total} ج.م</span>
              <span className="font-semibold text-[#C84300] dark:text-[#FF7A33]">
                رسوم التوصيل: {order.deliveryFee} ج.م
              </span>
            </div>
          </div>

          {/* Mandatory Star Rating */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#18181B] dark:text-zinc-100">
                تقييم تجربة التسليم والعميل{' '}
                <span className="text-[#C84300] dark:text-[#FF7A33]">*</span>
              </label>
              <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                {activeStars > 0 ? RATING_LABELS[activeStars] : 'إلزامي'}
              </span>
            </div>

            <div
              className="flex items-center justify-between gap-2 p-3 rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-950"
              role="radiogroup"
              aria-label="تقييم التوصيل من 1 إلى 5 نجوم"
            >
              {[1, 2, 3, 4, 5].map((starValue) => {
                const isFilled = starValue <= activeStars;
                return (
                  <button
                    key={starValue}
                    type="button"
                    role="radio"
                    aria-checked={rating === starValue}
                    aria-label={`تقييم ${starValue} من 5 نجوم`}
                    onMouseEnter={() => setHoveredRating(starValue)}
                    onMouseLeave={() => setHoveredRating(0)}
                    onClick={() => {
                      setRating(starValue);
                      setValidationError(null);
                    }}
                    className={`flex-1 h-11 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      isFilled
                        ? 'text-amber-500 bg-amber-500/10 dark:bg-amber-500/15'
                        : 'text-stone-300 dark:text-zinc-600 hover:text-amber-400'
                    }`}
                  >
                    <Star
                      className="w-6 h-6"
                      fill={isFilled ? 'currentColor' : 'none'}
                      strokeWidth={1.75}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actual Tip Recording */}
          <div className="space-y-2">
            <label
              htmlFor="driver-actual-tip"
              className="block text-xs font-bold text-[#18181B] dark:text-zinc-100"
            >
              التيبس الفعلي المستلم لهذا الطلب (ج.م)
            </label>

            <div className="relative">
              <Banknote className="w-4 h-4 text-emerald-700 dark:text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="driver-actual-tip"
                type="number"
                min={0}
                step={1}
                inputMode="decimal"
                value={tipInput}
                onChange={(e) => {
                  setTipInput(e.target.value);
                  setValidationError(null);
                }}
                placeholder="0"
                className="w-full h-11 pr-9 pl-12 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-bold text-[#18181B] dark:text-zinc-100 tabular-nums focus:outline-none focus:border-[#C84300]"
              />
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-stone-500 dark:text-zinc-400 pointer-events-none">
                ج.م
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1">
              {QUICK_TIP_AMOUNTS.map((amount) => {
                const isSelected = tipInput === String(amount);
                return (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => {
                      setTipInput(String(amount));
                      setValidationError(null);
                    }}
                    className={`h-9 rounded-lg text-xs font-semibold border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                      isSelected
                        ? 'border-[#C84300] bg-[#C84300]/10 dark:bg-[#FF7A33]/15 text-[#C84300] dark:text-[#FF7A33]'
                        : 'border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {amount === 0 ? 'بدون (0)' : `${amount} ج.م`}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-stone-600 dark:text-zinc-400 tabular-nums pt-0.5">
              عائدك من هذا الطلب: {order.deliveryFee} ج.م توصيل + {parsedTip}{' '}
              ج.م تيبس ={' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {order.deliveryFee + parsedTip} ج.م
              </strong>
            </p>
          </div>

          {/* Optional Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="driver-delivery-note"
              className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
            >
              ملاحظة التسليم (اختياري)
            </label>
            <input
              id="driver-delivery-note"
              type="text"
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
              placeholder="مثال: تم التسليم للعميل عند المدخل..."
              className="w-full h-10 px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#C84300]"
            />
          </div>

          {validationError && (
            <p
              role="alert"
              className="text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2.5"
            >
              {validationError}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-2 border-t border-stone-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 h-11 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-stone-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="flex-1 h-11 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تأكيد التسليم وحفظ التقييم</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
