import { ShoppingBag } from 'lucide-react';
import { ThemeToggleButton } from './ThemeToggleButton';

interface TopBarProps {
  cartCount: number;
  isAuthenticated: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenCart: () => void;
  onAuthAction: () => void;
}

export function TopBar({
  cartCount,
  isAuthenticated,
  isDark,
  onToggleTheme,
  onOpenCart,
  onAuthAction,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border-b border-stone-200 dark:border-zinc-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        <a
          href="#top"
          className="font-display text-2xl font-bold tracking-tight text-[#18181B] dark:text-zinc-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C84300]"
        >
          هاتلي
        </a>

        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600 dark:text-zinc-300"
        >
          <a
            href="#top"
            className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
          >
            الرئيسية
          </a>
          <a
            href="#restaurants"
            className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
          >
            المطاعم
          </a>
          <a
            href="#orders"
            className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
          >
            طلباتي
          </a>
          <a
            href="#about"
            className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0"
          >
            عن الخدمة
          </a>
          <button
            type="button"
            onClick={onAuthAction}
            className="hover:text-[#18181B] dark:hover:text-white hover:underline underline-offset-8 decoration-[#C84300] dark:decoration-[#FF7A33] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated ? 'تسجيل الخروج' : 'تسجيل الدخول'}
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2.5 bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C84300]"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" strokeWidth={2} />
            <span>السلة</span>
            {cartCount > 0 && (
              <span className="tabular-nums bg-white/20 px-1.5 py-0.5 rounded text-xs font-bold leading-none">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
