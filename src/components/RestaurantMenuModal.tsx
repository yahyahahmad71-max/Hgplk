import { useEffect, useState } from 'react';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { CartItem, MenuItem, Restaurant } from '../types';
import { ResilientImage } from './ResilientImage';

interface RestaurantMenuModalProps {
  restaurant: Restaurant | null;
  cart: CartItem[];
  cartRestaurantName: string | null;
  onClose: () => void;
  onAddItem: (
    restaurant: Restaurant,
    item: MenuItem,
    variantLabel: string | undefined,
    unitPrice: number,
    replaceCart?: boolean
  ) => void;
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  onOpenCart: () => void;
}

export function RestaurantMenuModal({
  restaurant,
  cart,
  cartRestaurantName,
  onClose,
  onAddItem,
  onUpdateQuantity,
  onOpenCart,
}: RestaurantMenuModalProps) {
  const [activeCategory, setActiveCategory] = useState<string>('الكل');
  const [selectedVariants, setSelectedVariants] = useState<
    Record<string, string>
  >({});
  const [pendingConflict, setPendingConflict] = useState<{
    item: MenuItem;
    variantLabel?: string;
    unitPrice: number;
  } | null>(null);

  useEffect(() => {
    if (restaurant) {
      setActiveCategory('الكل');
      setPendingConflict(null);
      const defaults: Record<string, string> = {};
      restaurant.menu.forEach((m) => {
        if (m.variants && m.variants.length > 0) {
          defaults[m.id] = m.variants[0].id;
        }
      });
      setSelectedVariants(defaults);
    }
  }, [restaurant]);

  useEffect(() => {
    if (!restaurant) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [restaurant, onClose]);

  if (!restaurant) return null;

  const filteredMenu =
    activeCategory === 'الكل'
      ? restaurant.menu
      : restaurant.menu.filter((item) => item.category === activeCategory);

  const hasConflict =
    cart.length > 0 && cart[0].restaurantId !== restaurant.id;

  const currentRestaurantCartTotal = cart
    .filter((c) => c.restaurantId === restaurant.id)
    .reduce((sum, c) => sum + c.unitPrice * c.quantity, 0);

  const currentRestaurantCartCount = cart
    .filter((c) => c.restaurantId === restaurant.id)
    .reduce((sum, c) => sum + c.quantity, 0);

  const handleAddClick = (item: MenuItem) => {
    const activeVariantId = selectedVariants[item.id];
    const variant = item.variants?.find((v) => v.id === activeVariantId);
    const unitPrice = variant ? variant.price : item.price;
    const variantLabel = variant ? variant.label : undefined;

    if (hasConflict) {
      setPendingConflict({ item, variantLabel, unitPrice });
      return;
    }

    onAddItem(restaurant, item, variantLabel, unitPrice, false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restaurant-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[92vh] bg-white dark:bg-zinc-900 sm:rounded-xl border border-stone-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-52 sm:h-60 shrink-0 bg-stone-100 dark:bg-zinc-800">
          <ResilientImage
            src={restaurant.image}
            alt={restaurant.name}
            fallbackTitle={restaurant.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق القائمة"
            className="absolute top-4 left-4 w-10 h-10 rounded-lg bg-white/95 dark:bg-zinc-900/95 hover:bg-white dark:hover:bg-zinc-900 text-[#18181B] dark:text-zinc-100 flex items-center justify-center shadow-sm transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-5 right-5 left-5 text-white">
            <p className="text-xs sm:text-sm text-stone-200 mb-1">
              {restaurant.cuisineText}
            </p>
            <h2
              id="restaurant-modal-title"
              className="font-display text-2xl sm:text-3xl font-bold text-white"
            >
              {restaurant.name}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-stone-200 tabular-nums">
              <span>تقييم {restaurant.rating} ({restaurant.reviewCount})</span>
              <span aria-hidden="true">·</span>
              <span>التوصيل خلال {restaurant.deliveryTime}</span>
              <span aria-hidden="true">·</span>
              <span>الحد الأدنى {restaurant.minOrder} ج.م</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-800/70 flex flex-col gap-3">
          <p className="text-xs text-stone-600 dark:text-zinc-300">
            {restaurant.address}
          </p>

          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
            role="tablist"
            aria-label="أقسام المنيو"
          >
            {['الكل', ...restaurant.menuCategories].map((cat) => {
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#18181B] dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'bg-white dark:bg-zinc-900 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {pendingConflict && (
          <div className="px-5 py-3.5 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-amber-950 dark:text-amber-200">
              سلتك تحتوي حالياً على طلبات من{' '}
              <span className="font-semibold">{cartRestaurantName}</span>. هل تريد
              إفراغ السلة والبدء من {restaurant.name}؟
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onAddItem(
                    restaurant,
                    pendingConflict.item,
                    pendingConflict.variantLabel,
                    pendingConflict.unitPrice,
                    true
                  );
                  setPendingConflict(null);
                }}
                className="px-3.5 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                نعم، ابدأ سلة جديدة
              </button>
              <button
                type="button"
                onClick={() => setPendingConflict(null)}
                className="px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-stone-300 dark:border-zinc-700 text-stone-700 dark:text-zinc-200 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-5 divide-y divide-stone-200 dark:divide-zinc-800">
          {filteredMenu.map((item) => {
            const activeVariantId = selectedVariants[item.id];
            const activeVariant = item.variants?.find(
              (v) => v.id === activeVariantId
            );
            const displayPrice = activeVariant ? activeVariant.price : item.price;
            const cartKey = `${restaurant.id}::${item.id}::${
              activeVariant ? activeVariant.label : 'default'
            }`;
            const existingCartItem = cart.find((c) => c.cartKey === cartKey);

            return (
              <div
                key={item.id}
                className="py-5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="font-display text-base font-semibold text-[#18181B] dark:text-zinc-100">
                      {item.name}
                    </h3>
                    {item.popular && (
                      <span className="text-xs font-medium text-[#C84300] dark:text-[#FF7A33]">
                        · الأكثر طلباً
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                    {item.description}
                  </p>

                  {item.variants && item.variants.length > 0 && (
                    <div className="pt-2 flex flex-wrap items-center gap-1.5">
                      {item.variants.map((v) => {
                        const selected = v.id === activeVariantId;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() =>
                              setSelectedVariants((prev) => ({
                                ...prev,
                                [item.id]: v.id,
                              }))
                            }
                            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                              selected
                                ? 'bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                                : 'bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 hover:bg-stone-200 dark:hover:bg-zinc-700'
                            }`}
                          >
                            {v.label} — {v.price} ج.م
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                  <span className="text-base font-bold text-[#18181B] dark:text-zinc-100 tabular-nums">
                    {displayPrice} ج.م
                  </span>

                  {existingCartItem ? (
                    <div className="inline-flex items-center gap-2 bg-stone-100 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(cartKey, 1)}
                        aria-label="زيادة الكمية"
                        className="w-8 h-8 rounded-md bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100 flex items-center justify-center border border-stone-200 dark:border-zinc-700 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <span className="w-7 text-center text-sm font-bold text-[#18181B] dark:text-zinc-100 tabular-nums">
                        {existingCartItem.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(cartKey, -1)}
                        aria-label="إنقاص الكمية"
                        className="w-8 h-8 rounded-md bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100 flex items-center justify-center border border-stone-200 dark:border-zinc-700 cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAddClick(item)}
                      className="px-4 py-2 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      أضف للسلة
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {currentRestaurantCartCount > 0 && (
          <div className="px-5 py-4 bg-stone-900 dark:bg-zinc-950 dark:border-t dark:border-zinc-800 text-white flex items-center justify-between gap-4 shrink-0">
            <div className="text-sm tabular-nums">
              <span className="text-stone-300 dark:text-zinc-400">
                إجمالي الأصناف المختارة:{' '}
              </span>
              <span className="font-bold text-white">
                {currentRestaurantCartTotal} ج.م
              </span>
              <span className="text-stone-400 dark:text-zinc-400 mr-2">
                ({currentRestaurantCartCount} صنف)
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCart();
              }}
              className="inline-flex items-center gap-2 bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>مراجعة السلة وإتمام الطلب</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
