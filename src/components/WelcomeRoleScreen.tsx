import { ArrowLeft, Bike, ShieldCheck, ShoppingBag, Store } from 'lucide-react';
import { UserRole } from '../types';
import { ThemeToggleButton } from './ThemeToggleButton';

interface WelcomeRoleScreenProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onSelectRole: (role: UserRole) => void;
  onSelectSupervisor: () => void;
  onContinueAsGuest: () => void;
}

const ROLES: {
  id: UserRole | 'supervisor';
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  icon: typeof ShoppingBag;
}[] = [
  {
    id: 'customer',
    title: 'عميل',
    subtitle: 'الطلب والتتبع',
    description:
      'تصفح أشهر مطاعم العامرية، خصص وجباتك، أضف للسلة وتابع وصول طلبك خطوة بخطوة.',
    ctaLabel: 'الدخول كعميل',
    icon: ShoppingBag,
  },
  {
    id: 'restaurant',
    title: 'مطعم',
    subtitle: 'إدارة المطبخ والطلبات',
    description:
      'استقبل طلبات العملاء الجديدة، حدث حالة التجهيز في المطبخ، وراجع قائمة أصنافك.',
    ctaLabel: 'الدخول كشريك مطعم',
    icon: Store,
  },
  {
    id: 'driver',
    title: 'مندوب',
    subtitle: 'التوصيل السريع',
    description:
      'استعرض طلبات التوصيل الجاهزة في أحياء العامرية، استلم الطلب، وأكّد تسليمه للعميل.',
    ctaLabel: 'الدخول كمندوب توصيل',
    icon: Bike,
  },
  {
    id: 'supervisor',
    title: 'مشرف',
    subtitle: 'الإدارة والتسويات النقدية',
    description:
      'متابعة قائمة المندوبين وأرصدتهم، وتأكيد استلام التحصيل النقدي وتصفية الرصيد.',
    ctaLabel: 'الدخول كمشرف',
    icon: ShieldCheck,
  },
];

export function WelcomeRoleScreen({
  isDark,
  onToggleTheme,
  onSelectRole,
  onSelectSupervisor,
  onContinueAsGuest,
}: WelcomeRoleScreenProps) {
  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100 flex flex-col justify-center items-center px-4 py-12 sm:py-16 relative">
      <div className="absolute top-4 left-4 sm:top-6 sm:left-6">
        <ThemeToggleButton isDark={isDark} onToggle={onToggleTheme} />
      </div>

      {/* Centered Brand Logo */}
      <div className="flex flex-col items-center text-center mb-10 max-w-xl">
        <div
          className="w-16 h-16 rounded-2xl bg-[#C84300] text-white flex items-center justify-center shadow-sm mb-4"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 36 36"
            fill="none"
            className="w-9 h-9"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M18 6C11.373 6 6 11.373 6 18H30C30 11.373 24.627 6 18 6Z"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M18 3.5V6"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M4.5 22.5H31.5"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M9 27.5H27"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <span className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#18181B] dark:text-zinc-100">
          هاتلي
        </span>
        <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400 mt-1.5">
          العامرية، الإسكندرية · منصة التوصيل المحلية
        </p>

        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-zinc-100 mt-6 text-balance">
          مرحباً بك في هاتلي، اختر دورك للمتابعة
        </h1>
        <p className="text-sm sm:text-base text-stone-600 dark:text-zinc-300 mt-2 leading-relaxed">
          سيتم توجيهك مباشرة إلى صفحة تسجيل الدخول ولوحة التحكم المخصصة
          لصلاحياتك.
        </p>
      </div>

      {/* Role Cards Grid */}
      <div className="w-full max-w-6xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {ROLES.map((role) => {
          const Icon = role.icon;
          return (
            <button
              key={role.id}
              type="button"
              onClick={() =>
                role.id === 'supervisor'
                  ? onSelectSupervisor()
                  : onSelectRole(role.id)
              }
              className="group text-right bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 hover:border-[#C84300] dark:hover:border-[#FF7A33] rounded-xl p-6 flex flex-col justify-between gap-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C84300]"
            >
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-xl bg-stone-100 dark:bg-zinc-800 group-hover:bg-[#C84300]/10 dark:group-hover:bg-[#FF7A33]/15 text-[#18181B] dark:text-zinc-100 group-hover:text-[#C84300] dark:group-hover:text-[#FF7A33] flex items-center justify-center transition-colors">
                  <Icon className="w-6 h-6" strokeWidth={1.8} />
                </div>

                <div>
                  <p className="text-xs font-medium text-stone-500 dark:text-zinc-400 mb-1">
                    {role.subtitle}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100">
                    {role.title}
                  </h2>
                </div>

                <p className="text-sm text-stone-600 dark:text-zinc-300 leading-relaxed">
                  {role.description}
                </p>
              </div>

              <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 flex items-center justify-between text-sm font-semibold text-[#C84300] dark:text-[#FF7A33]">
                <span className="whitespace-nowrap">{role.ctaLabel}</span>
                <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
              </div>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onContinueAsGuest}
        className="mt-8 text-xs sm:text-sm font-medium text-stone-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white underline underline-offset-4 cursor-pointer whitespace-nowrap"
      >
        تصفح المطاعم والمنيو كعميل بدون تسجيل
      </button>
    </div>
  );
}
