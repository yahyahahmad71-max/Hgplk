import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bike,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Store,
  User,
} from 'lucide-react';
import {
  DeliveryZone,
  Restaurant,
  UserAccount,
  UserRole,
} from '../types';
import { ThemeToggleButton } from './ThemeToggleButton';

interface AuthScreenProps {
  role: UserRole;
  zones: DeliveryZone[];
  restaurants: Restaurant[];
  initialZoneId: string;
  users: UserAccount[];
  isDark: boolean;
  onToggleTheme: () => void;
  onBackToRoles: () => void;
  onLoginSuccess: (user: UserAccount) => void;
  onRegisterSuccess: (newUser: UserAccount) => void;
  onResetPassword: (phone: string, role: UserRole, newPassword: string) => void;
  onContinueAsGuest: () => void;
}

type AuthMode =
  | 'login'
  | 'register'
  | 'verify_account'
  | 'forgot_phone'
  | 'forgot_reset';

const EGYPT_PHONE_REGEX = /^01[0125][0-9]{8}$/;

const ROLE_META: Record<
  UserRole,
  {
    label: string;
    portalTitle: string;
    loginSubtitle: string;
    registerSubtitle: string;
    nameLabel: string;
    namePlaceholder: string;
  }
> = {
  customer: {
    label: 'عميل',
    portalTitle: 'بوابة العميل',
    loginSubtitle: 'أدخل رقم الهاتف وكلمة المرور للوصول إلى حسابك والطلب السريع',
    registerSubtitle: 'سجّل برقم هاتفك وسنرسل لك كود تحقق عبر SMS لتفعيل حساب العميل',
    nameLabel: 'الاسم بالكامل',
    namePlaceholder: 'مثال: أحمد محمود',
  },
  restaurant: {
    label: 'مطعم',
    portalTitle: 'بوابة شريك المطعم',
    loginSubtitle: 'سجّل الدخول لإدارة الطلبات الواردة وقائمة مطعمك في العامرية',
    registerSubtitle: 'أنشئ حساب إدارة المطعم وأكّد رقم الهاتف عبر رسالة SMS',
    nameLabel: 'اسم المسؤول أو المطبخ',
    namePlaceholder: 'مثال: إدارة مطعم الهرم',
  },
  driver: {
    label: 'مندوب',
    portalTitle: 'بوابة مندوب التوصيل',
    loginSubtitle: 'سجّل الدخول لاستلام طلبات التوصيل المتاحة في أحياء العامرية',
    registerSubtitle: 'سجّل بياناتك كمندوب توصيل وأكّد رقم هاتفك عبر SMS',
    nameLabel: 'الاسم بالكامل للمندوب',
    namePlaceholder: 'مثال: كريم السيد',
  },
};

const VEHICLE_OPTIONS = ['دراجة نارية (موتوسيكل)', 'سيارة ملاكي', 'دراجة هوائية'];

function generateNumericOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function AuthScreen({
  role,
  zones,
  restaurants,
  initialZoneId,
  users,
  isDark,
  onToggleTheme,
  onBackToRoles,
  onLoginSuccess,
  onRegisterSuccess,
  onResetPassword,
  onContinueAsGuest,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');

  // Login fields
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regZoneId, setRegZoneId] = useState(initialZoneId);
  const [regRestaurantId, setRegRestaurantId] = useState(
    restaurants[0]?.id || ''
  );
  const [regVehicleType, setRegVehicleType] = useState(VEHICLE_OPTIONS[0]);
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // SMS OTP verification & recovery fields
  const [pendingUser, setPendingUser] = useState<UserAccount | null>(null);
  const [smsTargetPhone, setSmsTargetPhone] = useState('');
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [resendTimer, setResendTimer] = useState(0);

  // Forgot password fields
  const [forgotPhone, setForgotPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Validation & feedback state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const meta = ROLE_META[role];

  useEffect(() => {
    setMode('login');
    setFieldErrors({});
    setAuthError(null);
    setSuccessNotice(null);
  }, [role]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const timer = window.setTimeout(() => {
      setResendTimer((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendTimer]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setAuthError(null);
    if (nextMode !== 'login') {
      setSuccessNotice(null);
    }
  };

  const dispatchSmsCode = (phone: string) => {
    const code = generateNumericOtp();
    setSmsTargetPhone(phone);
    setGeneratedOtp(code);
    setOtpInput('');
    setResendTimer(60);
    return code;
  };

  const handleResendOtp = () => {
    if (resendTimer > 0 || !smsTargetPhone) return;
    dispatchSmsCode(smsTargetPhone);
    setAuthError(null);
    setFieldErrors({});
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    const cleanPhone = loginPhone.trim();

    if (!cleanPhone) {
      errors.loginPhone = 'يرجى إدخال رقم الهاتف.';
    } else if (!EGYPT_PHONE_REGEX.test(cleanPhone)) {
      errors.loginPhone =
        'رقم الهاتف غير صحيح. يجب أن يتكون من 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.';
    }

    if (!loginPassword) {
      errors.loginPassword = 'يرجى إدخال كلمة المرور.';
    } else if (loginPassword.length < 6) {
      errors.loginPassword = 'كلمة المرور يجب أن لا تقل عن 6 أحرف.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setAuthError(null);
      return;
    }

    setFieldErrors({});

    const matchedUser = users.find(
      (u) => u.phone === cleanPhone && (u.role || 'customer') === role
    );

    if (!matchedUser) {
      const otherRoleUser = users.find((u) => u.phone === cleanPhone);
      if (otherRoleUser) {
        const otherLabel = ROLE_META[otherRoleUser.role || 'customer'].label;
        setAuthError(
          `هذا الرقم مسجل بحساب (${otherLabel}) وليس (${meta.label}). يمكنك تغيير الدور أو إنشاء حساب ${meta.label} جديد.`
        );
        return;
      }

      setAuthError(
        `رقم الهاتف غير مسجل في بوابة ${meta.label}. يمكنك إنشاء حساب جديد للمتابعة.`
      );
      return;
    }

    if (matchedUser.password !== loginPassword) {
      setAuthError('كلمة المرور غير صحيحة، يرجى التحقق والمحاولة مرة أخرى.');
      return;
    }

    if (matchedUser.verified === false) {
      setPendingUser(matchedUser);
      dispatchSmsCode(matchedUser.phone);
      switchMode('verify_account');
      return;
    }

    setAuthError(null);
    onLoginSuccess(matchedUser);
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    const cleanName = regName.trim();
    const cleanPhone = regPhone.trim();

    if (cleanName.length < 2) {
      errors.regName = 'يرجى إدخال الاسم المطلوب.';
    }

    if (!cleanPhone) {
      errors.regPhone = 'يرجى إدخال رقم الهاتف.';
    } else if (!EGYPT_PHONE_REGEX.test(cleanPhone)) {
      errors.regPhone =
        'رقم الهاتف غير صحيح. يجب أن يتكون من 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.';
    }

    if (regPassword.length < 6) {
      errors.regPassword = 'كلمة المرور يجب أن لا تقل عن 6 أحرف.';
    }

    if (regConfirmPassword !== regPassword) {
      errors.regConfirmPassword = 'كلمتا المرور غير متطابقتين.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setAuthError(null);
      return;
    }

    if (
      users.some(
        (u) => u.phone === cleanPhone && (u.role || 'customer') === role
      )
    ) {
      setFieldErrors({});
      setAuthError(
        `رقم الهاتف مسجل بالفعل في بوابة ${meta.label}. يمكنك تسجيل الدخول مباشرة.`
      );
      return;
    }

    const candidateUser: UserAccount = {
      name: cleanName,
      phone: cleanPhone,
      zoneId: regZoneId,
      password: regPassword,
      role,
      verified: false,
      ...(role === 'restaurant' ? { restaurantId: regRestaurantId } : {}),
      ...(role === 'driver' ? { vehicleType: regVehicleType } : {}),
    };

    setPendingUser(candidateUser);
    dispatchSmsCode(cleanPhone);
    switchMode('verify_account');
  };

  const handleVerifyAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otpInput.trim();

    if (!/^[0-9]{6}$/.test(cleanOtp)) {
      setFieldErrors({ otpInput: 'يرجى إدخال كود التحقق المكون من 6 أرقام.' });
      setAuthError(null);
      return;
    }

    if (cleanOtp !== generatedOtp) {
      setFieldErrors({});
      setAuthError('كود التحقق غير صحيح. يرجى مراجعة الرسالة والمحاولة مرة أخرى.');
      return;
    }

    if (!pendingUser) return;

    const verifiedUser: UserAccount = { ...pendingUser, verified: true };
    const alreadyExists = users.some(
      (u) =>
        u.phone === verifiedUser.phone &&
        (u.role || 'customer') === verifiedUser.role
    );

    setFieldErrors({});
    setAuthError(null);
    if (alreadyExists) {
      onLoginSuccess(verifiedUser);
    } else {
      onRegisterSuccess(verifiedUser);
    }
  };

  const handleForgotPhoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = forgotPhone.trim();

    if (!cleanPhone) {
      setFieldErrors({ forgotPhone: 'يرجى إدخال رقم الهاتف المسجل.' });
      setAuthError(null);
      return;
    }

    if (!EGYPT_PHONE_REGEX.test(cleanPhone)) {
      setFieldErrors({
        forgotPhone:
          'رقم الهاتف غير صحيح. يجب أن يتكون من 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.',
      });
      setAuthError(null);
      return;
    }

    const exists = users.some(
      (u) => u.phone === cleanPhone && (u.role || 'customer') === role
    );
    if (!exists) {
      setFieldErrors({});
      setAuthError(
        `رقم الهاتف غير مسجل في بوابة ${meta.label}. يرجى التأكد أو إنشاء حساب جديد.`
      );
      return;
    }

    setFieldErrors({});
    setAuthError(null);
    dispatchSmsCode(cleanPhone);
    setNewPassword('');
    setConfirmNewPassword('');
    switchMode('forgot_reset');
  };

  const handleForgotResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    const cleanOtp = otpInput.trim();

    if (!/^[0-9]{6}$/.test(cleanOtp)) {
      errors.otpInput = 'يرجى إدخال كود التحقق المكون من 6 أرقام.';
    }

    if (newPassword.length < 6) {
      errors.newPassword = 'كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف.';
    }

    if (confirmNewPassword !== newPassword) {
      errors.confirmNewPassword = 'كلمتا المرور غير متطابقتين.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setAuthError(null);
      return;
    }

    if (cleanOtp !== generatedOtp) {
      setFieldErrors({});
      setAuthError('كود التحقق المرسل غير صحيح، يرجى التأكد وإعادة المحاولة.');
      return;
    }

    setFieldErrors({});
    setAuthError(null);
    onResetPassword(smsTargetPhone, role, newPassword);
    setLoginPhone(smsTargetPhone);
    setLoginPassword('');
    setSuccessNotice(
      'تم تحديث كلمة المرور بنجاح عبر كود SMS. يمكنك تسجيل الدخول الآن.'
    );
    setMode('login');
  };

  const isRestaurantRole = role === 'restaurant';
  const alHaramImage =
    restaurants.find((r) => r.id === 'al-haram')?.image ||
    '/assets/aistudio/FB_IMG_1797099520050_e6cbe5c4.jpg';

  return (
    <div
      className={`relative min-h-screen flex flex-col justify-center items-center px-4 py-10 sm:py-14 ${
        isRestaurantRole
          ? 'bg-stone-950 text-[#18181B] dark:text-zinc-100'
          : 'bg-[#FAFAFA] dark:bg-zinc-950 text-[#18181B] dark:text-zinc-100'
      }`}
    >
      <div className="fixed top-4 left-4 sm:top-6 sm:left-6 z-20">
        <ThemeToggleButton
          isDark={isDark}
          onToggle={onToggleTheme}
          variant={isRestaurantRole ? 'overlay' : 'default'}
        />
      </div>

      {isRestaurantRole && (
        <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
          <img
            src={alHaramImage}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/65 dark:bg-black/75 backdrop-blur-[2px]" />
        </div>
      )}

      {/* 1. Centered App Logo at Top */}
      <div className="relative z-10 flex flex-col items-center text-center mb-7">
        <div
          className="w-16 h-16 rounded-2xl bg-[#C84300] text-white flex items-center justify-center shadow-sm mb-3.5"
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

        <span
          className={`font-display text-3xl font-bold tracking-tight ${
            isRestaurantRole ? 'text-white' : 'text-[#18181B] dark:text-zinc-100'
          }`}
        >
          هاتلي
        </span>
        <p
          className={`text-xs mt-1 ${
            isRestaurantRole ? 'text-stone-200' : 'text-stone-500 dark:text-zinc-400'
          }`}
        >
          العامرية، الإسكندرية · {meta.portalTitle}
        </p>
      </div>

      {/* Auth Card */}
      <div
        className={`relative z-10 w-full max-w-md rounded-xl p-6 sm:p-8 ${
          isRestaurantRole
            ? 'bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border border-white/20 dark:border-zinc-700/80 shadow-2xl'
            : 'bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 shadow-sm'
        }`}
      >
        <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-stone-100 dark:border-zinc-800 text-xs">
          <span className="font-semibold text-[#C84300] dark:text-[#FF7A33]">
            صلاحية الحساب · {meta.label}
          </span>
          <button
            type="button"
            onClick={onBackToRoles}
            className="inline-flex items-center gap-1 text-stone-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white font-medium cursor-pointer whitespace-nowrap"
          >
            <span>تغيير الدور</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {mode === 'login' && (
          <>
            <div className="space-y-1.5 mb-6 text-center">
              <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                تسجيل الدخول
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-300">
                {meta.loginSubtitle}
              </p>
            </div>

            {successNotice && (
              <div
                role="status"
                className="mb-4 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3.5 py-2.5 leading-relaxed"
              >
                {successNotice}
              </div>
            )}

            <form
              onSubmit={handleLoginSubmit}
              noValidate
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="login-phone"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  رقم الهاتف
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-phone"
                    type="tel"
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="tel"
                    value={loginPhone}
                    onChange={(e) => {
                      setLoginPhone(e.target.value);
                      if (fieldErrors.loginPhone) {
                        setFieldErrors((prev) => ({ ...prev, loginPhone: '' }));
                      }
                    }}
                    placeholder="01012345678"
                    aria-invalid={Boolean(fieldErrors.loginPhone)}
                    className={`w-full h-11 pr-10 pl-3.5 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-right tabular-nums text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.loginPhone
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                </div>
                {fieldErrors.loginPhone && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.loginPhone}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300"
                  >
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotPhone(loginPhone);
                      switchMode('forgot_phone');
                    }}
                    className="text-xs font-medium text-[#C84300] dark:text-[#FF7A33] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (fieldErrors.loginPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          loginPassword: '',
                        }));
                      }
                    }}
                    placeholder="••••••••"
                    aria-invalid={Boolean(fieldErrors.loginPassword)}
                    className={`w-full h-11 pr-10 pl-10 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.loginPassword
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={
                      showLoginPassword
                        ? 'إخفاء كلمة المرور'
                        : 'إظهار كلمة المرور'
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-500 hover:text-stone-700 dark:hover:text-zinc-200 p-1 cursor-pointer"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.loginPassword && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.loginPassword}
                  </p>
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3.5 py-2.5 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-12 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                تسجيل الدخول ({meta.label})
              </button>

              {role === 'restaurant' && (
                <button
                  type="button"
                  onClick={() => {
                    const alHaram =
                      restaurants.find((r) => r.id === 'al-haram') ||
                      restaurants[0];
                    onLoginSuccess({
                      name: alHaram
                        ? `إدارة ${alHaram.name}`
                        : 'إدارة مطعم الهرم',
                      phone: '01000000000',
                      zoneId: zones[0]?.id || 'amreya-center',
                      password: '',
                      role: 'restaurant',
                      verified: true,
                      restaurantId: alHaram?.id || 'al-haram',
                    });
                  }}
                  className="w-full h-11 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 hover:bg-stone-100 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  دخول سريع تجريبي
                </button>
              )}
              {role === 'driver' && (
                <button
                  type="button"
                  onClick={() => {
                    onLoginSuccess({
                      name: 'كريم السيد (مندوب تجريبي)',
                      phone: '01011111111',
                      zoneId: zones[0]?.id || 'amreya-center',
                      password: '',
                      role: 'driver',
                      verified: true,
                      vehicleType: VEHICLE_OPTIONS[0],
                    });
                  }}
                  className="w-full h-11 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 hover:bg-stone-100 dark:hover:bg-zinc-700 text-[#18181B] dark:text-zinc-100 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  دخول سريع تجريبي
                </button>
              )}
            </form>

            <div className="mt-6 pt-5 border-t border-stone-200 dark:border-zinc-800 text-center space-y-3">
              <p className="text-sm text-stone-600 dark:text-zinc-300">
                ليس لديك حساب {meta.label}؟{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-[#C84300] dark:text-[#FF7A33] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  إنشاء حساب جديد
                </button>
              </p>
            </div>
          </>
        )}

        {mode === 'register' && (
          <>
            <div className="space-y-1.5 mb-6 text-center">
              <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                إنشاء حساب جديد ({meta.label})
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-300">{meta.registerSubtitle}</p>
            </div>

            <form
              onSubmit={handleRegisterSubmit}
              noValidate
              className="space-y-4"
            >
              {role === 'restaurant' && (
                <div>
                  <label
                    htmlFor="reg-restaurant"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                  >
                    المطعم التابع له الحساب
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="reg-restaurant"
                      value={regRestaurantId}
                      onChange={(e) => setRegRestaurantId(e.target.value)}
                      className="w-full h-11 pr-10 pl-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                    >
                      {restaurants.map((rest) => (
                        <option key={rest.id} value={rest.id}>
                          {rest.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  {meta.nameLabel}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    value={regName}
                    onChange={(e) => {
                      setRegName(e.target.value);
                      if (fieldErrors.regName) {
                        setFieldErrors((prev) => ({ ...prev, regName: '' }));
                      }
                    }}
                    placeholder={meta.namePlaceholder}
                    className={`w-full h-11 pr-10 pl-3.5 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.regName
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                </div>
                {fieldErrors.regName && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.regName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="reg-phone"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  رقم الهاتف
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-phone"
                    type="tel"
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="tel"
                    value={regPhone}
                    onChange={(e) => {
                      setRegPhone(e.target.value);
                      if (fieldErrors.regPhone) {
                        setFieldErrors((prev) => ({ ...prev, regPhone: '' }));
                      }
                    }}
                    placeholder="01012345678"
                    className={`w-full h-11 pr-10 pl-3.5 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-right tabular-nums text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.regPhone
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                </div>
                {fieldErrors.regPhone && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.regPhone}
                  </p>
                )}
              </div>

              {role === 'driver' && (
                <div>
                  <label
                    htmlFor="reg-vehicle"
                    className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                  >
                    وسيلة التوصيل
                  </label>
                  <div className="relative">
                    <Bike className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="reg-vehicle"
                      value={regVehicleType}
                      onChange={(e) => setRegVehicleType(e.target.value)}
                      className="w-full h-11 pr-10 pl-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                    >
                      {VEHICLE_OPTIONS.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="reg-zone"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  المنطقة في العامرية
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="reg-zone"
                    value={regZoneId}
                    onChange={(e) => setRegZoneId(e.target.value)}
                    className="w-full h-11 pr-10 pl-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 focus:outline-none focus:border-[#C84300]"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => {
                      setRegPassword(e.target.value);
                      if (fieldErrors.regPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          regPassword: '',
                        }));
                      }
                    }}
                    placeholder="6 أحرف على الأقل"
                    className={`w-full h-11 pr-10 pl-10 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.regPassword
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    aria-label={
                      showRegPassword
                        ? 'إخفاء كلمة المرور'
                        : 'إظهار كلمة المرور'
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-500 hover:text-stone-700 dark:hover:text-zinc-200 p-1 cursor-pointer"
                  >
                    {showRegPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.regPassword && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.regPassword}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="reg-confirm-password"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  تأكيد كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-confirm-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={regConfirmPassword}
                    onChange={(e) => {
                      setRegConfirmPassword(e.target.value);
                      if (fieldErrors.regConfirmPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          regConfirmPassword: '',
                        }));
                      }
                    }}
                    placeholder="أعد كتابة كلمة المرور"
                    className={`w-full h-11 pr-10 pl-3.5 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.regConfirmPassword
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                </div>
                {fieldErrors.regConfirmPassword && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.regConfirmPassword}
                  </p>
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3.5 py-2.5 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-12 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                إرسال كود التحقق SMS
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-stone-200 dark:border-zinc-800 text-center">
              <p className="text-sm text-stone-600 dark:text-zinc-300">
                لديك حساب بالفعل؟{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#C84300] dark:text-[#FF7A33] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  تسجيل الدخول
                </button>
              </p>
            </div>
          </>
        )}

        {mode === 'verify_account' && (
          <>
            <div className="space-y-1.5 mb-5 text-center">
              <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                تأكيد رقم الهاتف
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-300">
                أدخل رمز التحقق الرقمي المرسل في رسالة نصية SMS إلى{' '}
                <span
                  dir="ltr"
                  className="font-semibold text-[#18181B] dark:text-zinc-100 tabular-nums"
                >
                  {smsTargetPhone}
                </span>
              </p>
            </div>

            <div
              role="status"
              className="mb-5 p-3.5 rounded-lg bg-stone-50 dark:bg-zinc-800/80 border border-stone-200 dark:border-zinc-700 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed flex items-center gap-2.5"
            >
              <MessageSquare className="w-4 h-4 text-[#C84300] shrink-0" />
              <p className="font-medium text-[#18181B] dark:text-zinc-100">
                تم إرسال الكود إلى هاتفك
              </p>
            </div>

            <form
              onSubmit={handleVerifyAccountSubmit}
              noValidate
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="verify-otp"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  كود التحقق (6 أرقام)
                </label>
                <input
                  id="verify-otp"
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={otpInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
                    setOtpInput(digitsOnly);
                    if (fieldErrors.otpInput) {
                      setFieldErrors((prev) => ({ ...prev, otpInput: '' }));
                    }
                  }}
                  placeholder="000000"
                  className={`w-full h-12 px-4 rounded-lg border bg-white dark:bg-zinc-950 text-center text-lg font-bold tracking-[0.35em] tabular-nums text-[#18181B] dark:text-zinc-100 placeholder:text-stone-300 dark:placeholder:text-zinc-600 focus:outline-none transition-colors ${
                    fieldErrors.otpInput
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                  }`}
                />
                {fieldErrors.otpInput && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.otpInput}
                  </p>
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3.5 py-2.5 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-12 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                تأكيد الكود وتفعيل الحساب
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs">
              <button
                type="button"
                disabled={resendTimer > 0}
                onClick={handleResendOtp}
                className={`font-semibold whitespace-nowrap tabular-nums ${
                  resendTimer > 0
                    ? 'text-stone-400 dark:text-zinc-500 cursor-not-allowed'
                    : 'text-[#C84300] dark:text-[#FF7A33] hover:underline cursor-pointer'
                }`}
              >
                {resendTimer > 0
                  ? `إعادة إرسال الكود (${resendTimer} ث)`
                  : 'إعادة إرسال الكود'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('register')}
                className="inline-flex items-center gap-1 text-stone-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white font-medium cursor-pointer whitespace-nowrap"
              >
                <span>تعديل رقم الهاتف</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        {mode === 'forgot_phone' && (
          <>
            <div className="space-y-1.5 mb-6 text-center">
              <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                استرجاع كلمة المرور
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-300">
                أدخل رقم هاتفك المسجل لإرسال كود التحقق عبر رسالة نصية SMS
              </p>
            </div>

            <form
              onSubmit={handleForgotPhoneSubmit}
              noValidate
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="forgot-phone"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  رقم الهاتف المسجل
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="forgot-phone"
                    type="tel"
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="tel"
                    value={forgotPhone}
                    onChange={(e) => {
                      setForgotPhone(e.target.value);
                      if (fieldErrors.forgotPhone) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          forgotPhone: '',
                        }));
                      }
                    }}
                    placeholder="01012345678"
                    className={`w-full h-11 pr-10 pl-3.5 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-right tabular-nums text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.forgotPhone
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                </div>
                {fieldErrors.forgotPhone && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.forgotPhone}
                  </p>
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3.5 py-2.5 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-12 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                إرسال كود التحقق عبر SMS
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-stone-200 dark:border-zinc-800 text-center">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white cursor-pointer whitespace-nowrap"
              >
                <span>العودة لتسجيل الدخول</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}

        {mode === 'forgot_reset' && (
          <>
            <div className="space-y-1.5 mb-5 text-center">
              <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-zinc-100">
                تعيين كلمة مرور جديدة
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-300">
                أدخل كود SMS المرسل إلى{' '}
                <span
                  dir="ltr"
                  className="font-semibold text-[#18181B] dark:text-zinc-100 tabular-nums"
                >
                  {smsTargetPhone}
                </span>{' '}
                وكلمة المرور الجديدة
              </p>
            </div>

            <div
              role="status"
              className="mb-5 p-3.5 rounded-lg bg-stone-50 dark:bg-zinc-800/80 border border-stone-200 dark:border-zinc-700 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed flex items-center gap-2.5"
            >
              <MessageSquare className="w-4 h-4 text-[#C84300] shrink-0" />
              <p className="font-medium text-[#18181B] dark:text-zinc-100">
                تم إرسال الكود إلى هاتفك
              </p>
            </div>

            <form
              onSubmit={handleForgotResetSubmit}
              noValidate
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="reset-otp"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  كود التحقق SMS (6 أرقام)
                </label>
                <input
                  id="reset-otp"
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={otpInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
                    setOtpInput(digitsOnly);
                    if (fieldErrors.otpInput) {
                      setFieldErrors((prev) => ({ ...prev, otpInput: '' }));
                    }
                  }}
                  placeholder="000000"
                  className={`w-full h-11 px-4 rounded-lg border bg-white dark:bg-zinc-950 text-center text-base font-bold tracking-[0.35em] tabular-nums text-[#18181B] dark:text-zinc-100 placeholder:text-stone-300 dark:placeholder:text-zinc-600 focus:outline-none transition-colors ${
                    fieldErrors.otpInput
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                  }`}
                />
                {fieldErrors.otpInput && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.otpInput}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-password"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  كلمة المرور الجديدة
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (fieldErrors.newPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          newPassword: '',
                        }));
                      }
                    }}
                    placeholder="6 أحرف على الأقل"
                    className={`w-full h-11 pr-10 pl-10 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.newPassword
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={
                      showNewPassword
                        ? 'إخفاء كلمة المرور'
                        : 'إظهار كلمة المرور'
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-500 hover:text-stone-700 dark:hover:text-zinc-200 p-1 cursor-pointer"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.newPassword && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.newPassword}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="confirm-new-password"
                  className="block text-xs font-medium text-stone-700 dark:text-zinc-300 mb-1.5"
                >
                  تأكيد كلمة المرور الجديدة
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="confirm-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (fieldErrors.confirmNewPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          confirmNewPassword: '',
                        }));
                      }
                    }}
                    placeholder="أعد كتابة كلمة المرور الجديدة"
                    className={`w-full h-11 pr-10 pl-3.5 rounded-lg border bg-white dark:bg-zinc-950 text-sm text-[#18181B] dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${
                      fieldErrors.confirmNewPassword
                        ? 'border-red-500 focus:border-red-600'
                        : 'border-stone-300 dark:border-zinc-700 focus:border-[#C84300]'
                    }`}
                  />
                </div>
                {fieldErrors.confirmNewPassword && (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 font-medium">
                    {fieldErrors.confirmNewPassword}
                  </p>
                )}
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3.5 py-2.5 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full h-12 rounded-lg bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                تأكيد الكود وتحديث كلمة المرور
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs">
              <button
                type="button"
                disabled={resendTimer > 0}
                onClick={handleResendOtp}
                className={`font-semibold whitespace-nowrap tabular-nums ${
                  resendTimer > 0
                    ? 'text-stone-400 dark:text-zinc-500 cursor-not-allowed'
                    : 'text-[#C84300] dark:text-[#FF7A33] hover:underline cursor-pointer'
                }`}
              >
                {resendTimer > 0
                  ? `إعادة إرسال الكود (${resendTimer} ث)`
                  : 'إعادة إرسال الكود'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1 text-stone-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white font-medium cursor-pointer whitespace-nowrap"
              >
                <span>العودة لتسجيل الدخول</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      {role === 'customer' && (
        <button
          type="button"
          onClick={onContinueAsGuest}
          className="mt-5 text-xs font-medium text-stone-600 dark:text-zinc-300 hover:text-[#18181B] dark:hover:text-white underline underline-offset-4 cursor-pointer whitespace-nowrap"
        >
          تصفح المطاعم والمنيو بدون تسجيل
        </button>
      )}
    </div>
  );
}
