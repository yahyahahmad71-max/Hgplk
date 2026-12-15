import { AlertCircle, LocateFixed, RefreshCw, ShieldAlert } from 'lucide-react';
import { ContinuousGeoState } from '../hooks/useContinuousGeolocation';
import { MAX_GEO_AUTO_RETRIES } from '../utils/geolocation';

interface LocationEnforcementGateProps {
  geo: ContinuousGeoState;
}

export function LocationEnforcementGate({ geo }: LocationEnforcementGateProps) {
  const isBlocked =
    geo.status === 'denied' ||
    geo.permissionState === 'denied' ||
    (!geo.coords && (geo.error !== null || geo.promptTimedOut));

  if (!isBlocked) return null;

  const isDenied =
    geo.status === 'denied' ||
    geo.permissionState === 'denied' ||
    geo.error?.code === 'permission_denied';

  const isUnsupported =
    geo.status === 'unsupported' ||
    geo.error?.code === 'unsupported' ||
    geo.error?.code === 'insecure_context';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-gate-title"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex flex-col items-center text-center space-y-3">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
              isDenied || isUnsupported
                ? 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-400'
                : 'bg-[#C84300]/10 dark:bg-[#FF7A33]/15 text-[#C84300] dark:text-[#FF7A33]'
            }`}
          >
            {isDenied || isUnsupported ? (
              <ShieldAlert className="w-7 h-7" />
            ) : (
              <LocateFixed className="w-7 h-7" />
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#C84300] dark:text-[#FF7A33]">
              شرط إلزامي لتشغيل التطبيق
            </p>
            <h2
              id="location-gate-title"
              className="font-display text-xl font-bold text-[#18181B] dark:text-zinc-100"
            >
              تفعيل ومشاركة الموقع الجغرافي
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-zinc-300 leading-relaxed">
              يفرض تطبيق هاتلي تفعيل الموقع الجغرافي ومشاركته باستمرار بمجرد
              فتح التطبيق لتحديد نطاق التوصيل وتتبع الطلبات وتوجيه المناديب
              في الوقت الفعلي.
            </p>
          </div>
        </div>

        {geo.error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3.5 text-xs text-red-900 dark:text-red-200 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400" />
              <span>{geo.error.title}</span>
            </div>
            <p className="leading-relaxed">{geo.error.message}</p>
            {geo.autoRetrySecondsLeft !== null && (
              <p className="text-[11px] font-semibold text-red-800 dark:text-red-300 tabular-nums flex items-center gap-1.5 pt-0.5">
                <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                <span>
                  إعادة محاولة تلقائية ({geo.retryCount}/{MAX_GEO_AUTO_RETRIES})
                  خلال {geo.autoRetrySecondsLeft} ث...
                </span>
              </p>
            )}
          </div>
        )}

        {isDenied && (
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950 p-3.5 text-xs text-stone-700 dark:text-zinc-300 space-y-1.5 leading-relaxed">
            <p className="font-bold text-[#18181B] dark:text-zinc-100">
              خطوات التفعيل السريع:
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                اضغط على أيقونة القفل أو الإعدادات بجانب شريط عنوان المتصفح.
              </li>
              <li>
                اختر <strong>السماح (Allow)</strong> لصلاحية{' '}
                <strong>الموقع (Location)</strong>.
              </li>
              <li>
                سيُفتح التطبيق تلقائياً بمجرد التفعيل أو اضغط زر التفعيل أدناه.
              </li>
            </ol>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={geo.requestNow}
            className="w-full h-11 rounded-xl bg-[#C84300] hover:bg-[#B03A00] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LocateFixed className="w-4 h-4 shrink-0" />
            <span>
              {geo.status === 'locating' && !geo.error
                ? 'تفعيل ومشاركة الموقع الآن'
                : 'إعادة المحاولة وتفعيل الموقع'}
            </span>
          </button>

          {geo.autoRetrySecondsLeft !== null && (
            <button
              type="button"
              onClick={geo.stopAutoRetry}
              className="w-full h-10 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-xs font-semibold text-stone-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
              إيقاف العد التنازلي التلقائي
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
