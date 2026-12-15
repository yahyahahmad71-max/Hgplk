export type GeoErrorCode =
  | 'unsupported'
  | 'insecure_context'
  | 'permission_denied'
  | 'position_unavailable'
  | 'timeout'
  | 'unknown';

export type GeoPermissionState = 'granted' | 'prompt' | 'denied' | 'unknown';

export interface GeoErrorDetails {
  code: GeoErrorCode;
  title: string;
  message: string;
  canAutoRetry: boolean;
}

export const MAX_GEO_AUTO_RETRIES = 3;

export function checkGeolocationSupport(): GeoErrorDetails | null {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      code: 'insecure_context',
      title: 'الاتصال غير آمن لخدمة GPS',
      message:
        'يتطلب المتصفح اتصالاً آمناً (HTTPS) لتحديد الموقع تلقائياً. يمكنك تحديد الموقع يدوياً أو استخدام البديل المتاح.',
      canAutoRetry: false,
    };
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return {
      code: 'unsupported',
      title: 'تحديد الموقع غير مدعوم',
      message:
        'متصفحك الحالي لا يدعم خدمة تحديد الموقع الجغرافي (Geolocation).',
      canAutoRetry: false,
    };
  }

  return null;
}

export function mapGeolocationPositionError(
  error: GeolocationPositionError
): GeoErrorDetails {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return {
        code: 'permission_denied',
        title: 'تم رفض صلاحية الوصول للموقع',
        message:
          'تم حظر إذن الموقع. فعّل صلاحية الموقع (Location) من إعدادات المتصفح بجانب شريط العنوان — وسيتم إعادة المحاولة تلقائياً بمجرد التفعيل.',
        canAutoRetry: true,
      };
    case error.POSITION_UNAVAILABLE:
      return {
        code: 'position_unavailable',
        title: 'تعذر التقاط إشارة GPS',
        message:
          'إشارة تحديد الموقع غير متوفرة حالياً. تأكد من تشغيل خدمة الموقع على جهازك، وجارٍ محاولة الالتقاط بدقة متوازنة.',
        canAutoRetry: true,
      };
    case error.TIMEOUT:
      return {
        code: 'timeout',
        title: 'تأخر استجابة الـ GPS',
        message:
          'استغرق البحث عن إشارة GPS وقتاً أطول من المعتاد. يتم الآن التبديل التلقائي لوضع الاستجابة السريعة وإعادة المحاولة.',
        canAutoRetry: true,
      };
    default:
      return {
        code: 'unknown',
        title: 'تعذر تحديد الموقع تلقائياً',
        message:
          'حدث خطأ غير متوقع أثناء قراءة الإحداثيات. جارٍ إعادة المحاولة.',
        canAutoRetry: true,
      };
  }
}

export function getAutoRetryDelayMs(
  code: GeoErrorCode,
  nextAttemptIndex: number
): number {
  if (code === 'permission_denied') {
    return 4000;
  }
  return Math.min(2000 * nextAttemptIndex, 6000);
}

export function getPositionOptionsForAttempt(attemptIndex: number): PositionOptions {
  const highAccuracy = attemptIndex === 0;
  return {
    enableHighAccuracy: highAccuracy,
    timeout: highAccuracy ? 8000 : 12000,
    maximumAge: highAccuracy ? 10000 : 30000,
  };
}

export async function queryGeolocationPermission(): Promise<GeoPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'geolocation' as PermissionName,
    });
    if (
      status.state === 'granted' ||
      status.state === 'prompt' ||
      status.state === 'denied'
    ) {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function observeGeolocationPermission(
  onChange: (state: GeoPermissionState) => void
): () => void {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return () => {};
  }

  let active = true;
  let permStatus: PermissionStatus | null = null;

  const handleChange = () => {
    if (!active || !permStatus) return;
    if (
      permStatus.state === 'granted' ||
      permStatus.state === 'prompt' ||
      permStatus.state === 'denied'
    ) {
      onChange(permStatus.state);
    }
  };

  navigator.permissions
    .query({ name: 'geolocation' as PermissionName })
    .then((status) => {
      if (!active) return;
      permStatus = status;
      handleChange();
      status.addEventListener?.('change', handleChange);
    })
    .catch(() => {
      // Ignore Permissions API rejections in restricted contexts
    });

  return () => {
    active = false;
    permStatus?.removeEventListener?.('change', handleChange);
  };
}
