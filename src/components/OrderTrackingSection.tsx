import { Check, Clock, RotateCcw, Truck } from 'lucide-react';
import { Order, OrderStatus } from '../types';

interface OrderTrackingSectionProps {
  orders: Order[];
  onAdvanceStatus: (orderId: string) => void;
  onReorder: (order: Order) => void;
}

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'confirmed', label: 'تم تأكيد الطلب' },
  { status: 'preparing', label: 'جاري التحضير بالمطعم' },
  { status: 'on_the_way', label: 'المندوب في الطريق' },
  { status: 'delivered', label: 'تم التوصيل' },
];

export function OrderTrackingSection({
  orders,
  onAdvanceStatus,
  onReorder,
}: OrderTrackingSectionProps) {
  if (orders.length === 0) {
    return (
      <section
        id="orders"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-14 border-t border-stone-200 dark:border-zinc-800"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1.5">
              تتبع فوري وسجل الطلبات
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
              طلباتي في العامرية
            </h2>
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-8 text-center">
          <Clock
            className="w-8 h-8 text-stone-400 dark:text-zinc-500 mx-auto mb-3"
            strokeWidth={1.5}
          />
          <p className="font-display text-base font-semibold text-[#18181B] dark:text-zinc-100 mb-1">
            لم تقم بأي طلبات بعد
          </p>
          <p className="text-sm text-stone-600 dark:text-zinc-400">
            عند تأكيد طلبك الأول من أي مطعم، سيظهر هنا مسار التوصيل لحظة بلحظة
            وسجل طلباتك السابقة.
          </p>
        </div>
      </section>
    );
  }

  const [latestOrder, ...pastOrders] = orders;
  const activeStepIndex = STEPS.findIndex(
    (s) => s.status === latestOrder.status
  );

  return (
    <section
      id="orders"
      className="max-w-6xl mx-auto px-4 sm:px-6 py-14 border-t border-stone-200 dark:border-zinc-800"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1.5">
            متابعة حية وسجل الطلبات
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100">
            طلباتي في العامرية
          </h2>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-zinc-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
              <span className="font-semibold text-[#C84300] dark:text-[#FF7A33]">
                طلب رقم #{latestOrder.id}
              </span>
              <span aria-hidden="true">·</span>
              <span>{latestOrder.createdAt}</span>
              <span aria-hidden="true">·</span>
              <span>{latestOrder.zoneName}</span>
            </div>
            <h3 className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100">
              {latestOrder.restaurantName}
            </h3>
            <p className="text-sm text-stone-600 dark:text-zinc-300">
              التوصيل إلى: {latestOrder.customerName} — {latestOrder.address}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {latestOrder.status !== 'delivered' ? (
              <button
                type="button"
                onClick={() => onAdvanceStatus(latestOrder.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#18181B] dark:bg-zinc-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Truck className="w-4 h-4" />
                <span>تحديث حالة التوصيل</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onReorder(latestOrder)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>إعادة الطلب</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {STEPS.map((step, index) => {
            const isCompleted = index <= activeStepIndex;
            const isCurrent = index === activeStepIndex;
            return (
              <div
                key={step.status}
                className={`p-4 rounded-lg border transition-colors ${
                  isCurrent
                    ? 'border-[#C84300] dark:border-[#FF7A33] bg-[#C84300]/5 dark:bg-[#C84300]/15'
                    : isCompleted
                      ? 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800/70'
                      : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold tabular-nums text-stone-500 dark:text-zinc-400">
                    0{index + 1}
                  </span>
                  {isCompleted && (
                    <Check
                      className="w-4 h-4 text-[#C84300] dark:text-[#FF7A33]"
                      strokeWidth={2.5}
                    />
                  )}
                </div>
                <p className="text-sm font-semibold text-[#18181B] dark:text-zinc-100">
                  {step.label}
                </p>
              </div>
            );
          })}
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-stone-600 dark:text-zinc-300 tabular-nums">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-[#18181B] dark:text-zinc-100">
              الأصناف:
            </span>
            <span>
              {latestOrder.items
                .map(
                  (i) =>
                    `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} × ${i.quantity}`
                )
                .join('، ')}
            </span>
          </div>
          <div className="font-bold text-[#18181B] dark:text-zinc-100 shrink-0">
            الإجمالي: {latestOrder.total} ج.م (
            {latestOrder.paymentMethod === 'cash'
              ? 'الدفع عند الاستلام'
              : 'فودافون كاش / انستا باي'}
            )
          </div>
        </div>
      </div>

      {pastOrders.length > 0 && (
        <div className="mt-6 space-y-3">
          <h3 className="font-display text-base font-semibold text-stone-700 dark:text-zinc-300">
            طلبات سابقة
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pastOrders.map((order) => (
              <div
                key={order.id}
                className="bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-5 flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                    #{order.id} · {order.createdAt}
                  </div>
                  <p className="font-display text-base font-bold text-[#18181B] dark:text-zinc-100">
                    {order.restaurantName}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-zinc-400 tabular-nums">
                    {order.items.length} أصناف · الإجمالي {order.total} ج.م
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReorder(order)}
                  className="px-3.5 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 text-xs font-semibold text-[#18181B] dark:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  إعادة الطلب
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
