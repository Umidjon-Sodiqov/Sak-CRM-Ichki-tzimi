import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Eye, EyeOff, Loader2, ShieldCheck, Lock, User } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { z } from "zod";
import clsx from "clsx";
import { useAuth } from "../contexts/AuthContext";
import { useCompany } from "../contexts/CompanyContext";
import { useI18n } from "../i18n";
import { useWinterSeason } from "../components/winter/WinterSeasonController";
import { isLoginWinterSeasonActive } from "../lib/winterSeason";
import SnowfallEffect from "../components/winter/SnowfallEffect";
import NewYearCountdown from "../components/winter/NewYearCountdown";

const signInSchema = z.object({
  email: z.string().min(1, "Login yoki emailni kiriting"),
  password: z.string().min(1, "Parolni kiriting"),
});

type SignInForm = z.infer<typeof signInSchema>;

export function getAuthErrorMessage(message: string) {
  const lower = (message || "").toLowerCase();
  if (
    message === "Invalid login credentials" ||
    lower.includes("auth/invalid-credential") ||
    lower.includes("auth/wrong-password") ||
    lower.includes("auth/user-not-found") ||
    lower.includes("auth/invalid-email") ||
    lower.includes("firebase")
  ) {
    return "Login yoki parol noto'g'ri";
  }
  if (message === "Email not confirmed") {
    return "Email tasdiqlanmagan. Iltimos, emailingizdagi tasdiqlash xatini tekshiring.";
  }
  if (lower.includes("rate limit") || lower.includes("too-many-requests")) {
    return "Juda ko'p urinish bo'ldi. Biroz kutib qayta urinib ko'ring.";
  }
  return message;
}

function DelicateSnowflakeAccent({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={clsx("pointer-events-none select-none", className)}
    >
      <path
        d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07M12 5l-1.8 1.8M12 5l1.8 1.8M12 19l-1.8-1.8M12 19l1.8-1.8M5 12l1.8-1.8M5 12l1.8 1.8M19 12l-1.8-1.8M19 12l-1.8 1.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function AuthPage() {
  const [showPass, setShowPass] = useState(false);
  const { signIn } = useAuth();
  const { company } = useCompany();
  const { t } = useI18n();
  const { isWinterActive: isCrmWinterActive, nowMs } = useWinterSeason();
  const isWinterActive = isCrmWinterActive || isLoginWinterSeasonActive(new Date(nowMs));

  const signInForm = useForm<SignInForm>({ resolver: zodResolver(signInSchema) });

  const onSignIn = async (data: SignInForm) => {
    const { error } = await signIn(data.email.trim().toLowerCase(), data.password);
    if (error) {
      toast.error(getAuthErrorMessage(error.message));
    }
  };

  return (
    <div
      data-winter-active={isWinterActive ? "true" : "false"}
      className={clsx(
        "relative min-h-screen flex flex-col items-center justify-center px-4 py-6 sm:p-6 selection:bg-indigo-500 selection:text-white overflow-x-hidden overflow-y-auto",
        isWinterActive ? "bg-[#060E26]" : "bg-[#070B14]"
      )}
    >
      {isWinterActive ? (
        <>
          {/* Winter Night Background Scene (Midnight sky + snow mountains + warm tree glow) */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden bg-gradient-to-b from-[#040A1E] via-[#0A183D] to-[#112554]"
          >
            <img
              src="/assets/winter/hero/winter-landscape.webp"
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-55 scale-[1.02]"
            />
            {/* Deep midnight-blue atmospheric vignette & soft blue ambient lighting */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse 68% 58% at 50% 42%, rgba(9, 20, 52, 0.45) 0%, rgba(5, 11, 30, 0.78) 72%, rgba(4, 9, 24, 0.9) 100%), radial-gradient(ellipse 55% 40% at 50% 0%, rgba(96, 165, 250, 0.18), transparent 68%)",
              }}
            />
            {/* Bottom center dark midnight scrim for high-contrast footer legibility */}
            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#050C22]/90 via-[#071230]/55 to-transparent" />
          </div>

          {/* Corner Winter Atmosphere Raster Assets (non-interactive, desktop/tablet framed) */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 z-[5] overflow-hidden"
          >
            {/* Top-left snowy pine branches with warm fairy lights */}
            <img
              src="/assets/winter/trees/snowy-branches.png"
              alt=""
              referrerPolicy="no-referrer"
              className="hidden sm:block absolute -top-8 -left-10 w-[230px] md:w-[300px] lg:w-[340px] h-auto object-contain opacity-90 -rotate-12 drop-shadow-[0_12px_24px_rgba(3,8,24,0.65)]"
            />
            {/* Top-right snowy pine branches (mirrored) */}
            <img
              src="/assets/winter/trees/snowy-branches.png"
              alt=""
              referrerPolicy="no-referrer"
              className="hidden sm:block absolute -top-8 -right-10 w-[230px] md:w-[300px] lg:w-[340px] h-auto object-contain opacity-90 rotate-12 -scale-x-100 drop-shadow-[0_12px_24px_rgba(3,8,24,0.65)]"
            />

            {/* Soft snowbank contour along bottom edge */}
            <img
              src="/assets/winter/decorations/snow-bottom.png"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-x-0 bottom-0 w-full h-[54px] sm:h-[78px] lg:h-[96px] object-cover object-top opacity-30 mix-blend-screen"
            />

            {/* Bottom-left smiling winter snowman with gifts */}
            <img
              src="/assets/winter/characters/snowman.png"
              alt=""
              referrerPolicy="no-referrer"
              className="hidden md:block absolute left-3 lg:left-6 xl:left-10 bottom-2 w-[180px] lg:w-[245px] xl:w-[280px] h-auto object-contain drop-shadow-[0_18px_32px_rgba(3,8,26,0.72)]"
            />

            {/* Bottom-right festive wrapped gifts */}
            <img
              src="/assets/winter/decorations/christmas-gifts.png"
              alt=""
              referrerPolicy="no-referrer"
              className="hidden md:block absolute right-4 lg:right-8 xl:right-12 bottom-3 w-[145px] lg:w-[195px] xl:w-[220px] h-auto object-contain drop-shadow-[0_16px_28px_rgba(3,8,26,0.72)]"
            />
          </div>

          {/* Continuous 3-layer full-viewport Canvas snowfall (.snowfall-overlay, z-index: 100, pointer-events: none) */}
          <SnowfallEffect enabled={true} isDark={true} />
        </>
      ) : (
        /* Normal Non-Seasonal Background (Restored automatically after January 10) */
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 75% 50% at 50% 0%, rgba(99, 102, 241, 0.14), transparent 70%), radial-gradient(ellipse 55% 40% at 50% 100%, rgba(16, 185, 129, 0.06), transparent 70%)",
          }}
        />
      )}

      {/* Central Login Composition (always interactive, crisp & above snowfall canvas) */}
      <div className="relative z-20 w-full max-w-[430px] flex flex-col">
        {/* Header Branding */}
        <div className="relative text-center mb-6 sm:mb-7">
          {isWinterActive && (
            <>
              <DelicateSnowflakeAccent className="hidden sm:block absolute left-6 top-3 w-4 h-4 text-blue-200/45" />
              <DelicateSnowflakeAccent className="hidden sm:block absolute right-7 top-1 w-5 h-5 text-blue-100/35" />
            </>
          )}

          <div
            className={clsx(
              "inline-flex items-center justify-center w-14 h-14 bg-white rounded-2xl mb-4 transition-shadow duration-200",
              isWinterActive
                ? "shadow-[0_0_32px_rgba(147,197,253,0.42),0_14px_30px_-8px_rgba(4,10,30,0.7)] ring-1 ring-blue-100/60"
                : "shadow-xl shadow-black/40"
            )}
          >
            <Building2 size={26} className="text-indigo-600" />
          </div>

          <h1 className="font-display text-2xl font-extrabold text-white tracking-tight drop-shadow-[0_2px_12px_rgba(4,10,30,0.65)]">
            {company.company_name || "SAK PRIME TRAVEL"}
          </h1>

          <div
            className={clsx(
              "mt-1.5 flex items-center justify-center flex-wrap gap-2 text-xs font-medium",
              isWinterActive ? "text-blue-100/80" : "text-slate-400"
            )}
          >
            <span>{company.company_slogan || "Turizm & Sayohat xizmatlari boshqaruv tizimi"}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
              <ShieldCheck size={13} />
              Yopiq Tizim
            </span>
          </div>
        </div>

        {/* Main Login Card */}
        <div
          className={clsx(
            "relative rounded-2xl p-6 sm:p-8 transition-all duration-200",
            isWinterActive
              ? "bg-white/[0.97] backdrop-blur-md border border-blue-100/70 shadow-[0_26px_65px_-16px_rgba(3,9,30,0.82),0_0_0_1px_rgba(191,219,254,0.22)]"
              : "bg-white shadow-2xl shadow-black/50 border border-slate-200/80"
          )}
        >
          {/* Subtle winter snow ridge accent resting gently on the top-left edge of the card */}
          {isWinterActive && (
            <svg
              aria-hidden="true"
              viewBox="0 0 180 28"
              fill="none"
              className="pointer-events-none select-none absolute -top-[10px] left-2 w-[132px] h-auto drop-shadow-[0_3px_5px_rgba(148,163,184,0.35)]"
            >
              <path
                d="M4 18C6 7 22 2 44 4C62 5.5 76 1 102 4C126 6.8 148 11 168 15C174 16.2 175 21 167 22C146 24.5 118 20 92 22.5C64 25 36 22 14 23.5C6 24 2.5 23 4 18Z"
                fill="url(#cardSnowGrad)"
              />
              <defs>
                <linearGradient id="cardSnowGrad" x1="0" y1="0" x2="0" y2="26" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFFFFF" />
                  <stop offset="1" stopColor="#DCEBFF" />
                </linearGradient>
              </defs>
            </svg>
          )}

          <div className="space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">{t("sign_in")}</h2>
              <p className="text-xs text-slate-500 mt-1">
                Tizimga kirish uchun login/email va parolingizni kiriting
              </p>
            </div>

            <form onSubmit={signInForm.handleSubmit(onSignIn)} className="space-y-4">
              <div>
                <label htmlFor="auth-email-input" className="label font-bold text-slate-700">
                  Login yoki Email
                </label>
                <div className="relative">
                  <input
                    id="auth-email-input"
                    type="text"
                    className={clsx(
                      "input pl-10 transition-all duration-150",
                      isWinterActive &&
                        "border-slate-200/90 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15"
                    )}
                    placeholder="Login yoki email"
                    autoComplete="username"
                    {...signInForm.register("email")}
                  />
                  <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
                {signInForm.formState.errors.email && (
                  <p className="text-xs text-rose-500 font-medium mt-1">
                    {signInForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="auth-password-input" className="label font-bold text-slate-700 mb-1">
                  {t("password")}
                </label>
                <div className="relative">
                  <input
                    id="auth-password-input"
                    type={showPass ? "text" : "password"}
                    className={clsx(
                      "input pl-10 pr-11 transition-all duration-150",
                      isWinterActive &&
                        "border-slate-200/90 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15"
                    )}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    {...signInForm.register("password")}
                  />
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors"
                    aria-label={showPass ? "Parolni yashirish" : "Parolni ko'rsatish"}
                  >
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {signInForm.formState.errors.password && (
                  <p className="text-xs text-rose-500 font-medium mt-1">
                    {signInForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className={clsx(
                  "w-full btn-lg mt-2 flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold text-white transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed",
                  isWinterActive
                    ? "bg-gradient-to-r from-[#4338CA] via-[#4F46E5] to-[#3B5BDB] hover:from-[#3730A3] hover:via-[#4338CA] hover:to-[#3451C6] shadow-[0_12px_24px_-8px_rgba(67,56,202,0.55)] active:scale-[0.99]"
                    : "btn-primary shadow-lg shadow-indigo-600/20"
                )}
                disabled={signInForm.formState.isSubmitting}
              >
                {signInForm.formState.isSubmitting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : null}
                <span>{t("sign_in")}</span>
              </button>
            </form>

            <div className="pt-5 border-t border-slate-100 text-center">
              <p className="text-xs text-slate-500 leading-relaxed">
                Hisobingiz yo'qmi yoki kira olmayapsizmi?{" "}
                <span className="font-semibold text-indigo-700">Super Admin</span> yoki korxona ma'muriga murojaat qiling.
              </p>
            </div>
          </div>
        </div>

        {/* Live New Year Countdown Panel below the login card during active winter season */}
        {isWinterActive && (
          <div className="mt-4 flex justify-center">
            <div className="w-full">
              <NewYearCountdown />
            </div>
          </div>
        )}

        {/* Soft Matrix Technologies Footer Signature */}
        <footer
          className={clsx(
            "mt-6 pt-4 border-t flex flex-col items-center gap-1.5 text-center",
            isWinterActive ? "border-blue-200/20" : "border-slate-800/80"
          )}
        >
          <div className="flex items-center justify-center gap-2.5">
            <span
              className={clsx(
                "w-6 h-6 rounded-lg flex items-center justify-center shrink-0",
                isWinterActive
                  ? "bg-[#111F46]/90 border border-blue-300/30"
                  : "bg-slate-900 border border-slate-700/80"
              )}
              aria-hidden="true"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="3" width="8" height="8" rx="1.5" fill="#818CF8" />
                <rect x="13" y="3" width="8" height="8" rx="1.5" fill="#34D399" fillOpacity="0.9" />
                <rect x="3" y="13" width="8" height="8" rx="1.5" fill="#34D399" fillOpacity="0.6" />
                <rect x="13" y="13" width="8" height="8" rx="1.5" fill="#818CF8" fillOpacity="0.85" />
              </svg>
            </span>
            <p
              className={clsx(
                "font-display text-xs sm:text-[13px] tracking-wide",
                isWinterActive ? "text-blue-100/85" : "text-slate-400"
              )}
            >
              Made by{" "}
              <span className="font-bold text-white tracking-normal">
                Soft Matrix Technologies
              </span>
            </p>
          </div>
          <p
            className={clsx(
              "text-[11px] tabular-nums",
              isWinterActive ? "text-blue-200/75" : "text-slate-500"
            )}
          >
            © {new Date().getFullYear()} Soft Matrix Technologies · Barcha huquqlar himoyalangan
          </p>
        </footer>
      </div>
    </div>
  );
}
