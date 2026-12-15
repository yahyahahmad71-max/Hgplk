import { Moon, Sun } from 'lucide-react';

interface ThemeToggleButtonProps {
  isDark: boolean;
  onToggle: () => void;
  variant?: 'default' | 'overlay';
}

export function ThemeToggleButton({
  isDark,
  onToggle,
  variant = 'default',
}: ThemeToggleButtonProps) {
  const label = isDark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن';

  const baseClasses =
    variant === 'overlay'
      ? 'bg-zinc-900/75 hover:bg-zinc-900/90 text-white border-white/25 backdrop-blur-sm'
      : 'bg-white dark:bg-zinc-900 hover:bg-stone-100 dark:hover:bg-zinc-800 text-[#18181B] dark:text-zinc-100 border-stone-200 dark:border-zinc-700';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      title={label}
      className={`w-10 h-10 rounded-lg border inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C84300] ${baseClasses}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400" strokeWidth={2} />
      ) : (
        <Moon className="w-4 h-4" strokeWidth={2} />
      )}
    </button>
  );
}
