import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Eye, EyeOff, Loader2, ShieldCheck, Lock, User, KeyRound, ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { z } from "zod";
import { useAuth } from "../contexts/AuthContext";
import { useCompany } from "../contexts/CompanyContext";
import { useI18n } from "../i18n";

const signInSchema = z.object({
  email: z.string().min(1, "Login yoki emailni kiriting"),
  password: z.string().min(1, "Parolni kiriting"),
});

type SignInForm = z.infer<typeof signInSchema>;

const claimSchema = z
  .object({
    email: z.string().min(1, "Super Admin emailini kiriting"),
    password: z.string().min(8, "Parol kamida 8 ta belgidan iborat bo'lishi kerak"),
    confirmPassword: z.string().min(8, "Parolni tasdiqlang"),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Parollar bir-biriga mos kelmadi",
    path: ["confirmPassword"],
  });

type ClaimForm = z.infer<typeof claimSchema>;

function getAuthErrorMessage(message: string) {
  if (message === "Invalid login credentials" || message.includes("auth/invalid-credential")) {
    return "Login yoki parol noto'g'ri";
  }
  if (message === "Email not confirmed") {
    return "Email tasdiqlanmagan. Iltimos, emailingizdagi tasdiqlash xatini tekshiring.";
  }
  if (message.toLowerCase().includes("rate limit") || message.toLowerCase().includes("too-many-requests")) {
    return "Juda ko'p urinish bo'ldi. Biroz kutib qayta urinib ko'ring.";
  }
  return message;
}

export default function AuthPage() {
  const [showPass, setShowPass] = useState(false);
  const [bootstrapNeeded, setBootstrapNeeded] = useState(false);
  const [claimMode, setClaimMode] = useState(false);
  const { signIn, claimFirstSuperAdmin, checkSuperAdminBootstrapNeeded } = useAuth();
  const { company } = useCompany();
  const { t } = useI18n();

  const signInForm = useForm<SignInForm>({ resolver: zodResolver(signInSchema) });
  const claimForm = useForm<ClaimForm>({
    resolver: zodResolver(claimSchema),
    defaultValues: { email: "superadmin@crm.local", password: "", confirmPassword: "" },
  });

  useEffect(() => {
    let active = true;
    checkSuperAdminBootstrapNeeded().then((needed) => {
      if (active) setBootstrapNeeded(needed);
    });
    return () => {
      active = false;
    };
  }, [checkSuperAdminBootstrapNeeded]);

  const onSignIn = async (data: SignInForm) => {
    const { error } = await signIn(data.email.trim().toLowerCase(), data.password);
    if (error) {
      toast.error(getAuthErrorMessage(error.message));
    }
  };

  const onClaimSuperAdmin = async (data: ClaimForm) => {
    const { error } = await claimFirstSuperAdmin(data.email.trim().toLowerCase(), data.password);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Super Admin hisobi Firebase Authentication'da faollashtirildi!");
      setClaimMode(false);
      setBootstrapNeeded(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#070B14] flex flex-col items-center justify-center p-4 sm:p-6 selection:bg-indigo-500 selection:text-white overflow-hidden">
      {/* Subtle architectural ambient glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 75% 50% at 50% 0%, rgba(99, 102, 241, 0.14), transparent 70%), radial-gradient(ellipse 55% 40% at 50% 100%, rgba(16, 185, 129, 0.06), transparent 70%)",
        }}
      />

      <div className="relative z-10 w-full max-w-md flex flex-col">
        {/* Header Branding */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-white rounded-2xl mb-4 shadow-xl shadow-black/40">
            <Building2 size={26} className="text-indigo-600" />
          </div>

          <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
            {company.company_name || "SAK PRIME TRAVEL"}
          </h1>

          <div className="mt-1.5 flex items-center justify-center gap-2 text-xs text-slate-400 font-medium">
            <span>{company.company_slogan || "Turizm & Sayohat xizmatlari boshqaruv tizimi"}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
              <ShieldCheck size={13} />
              Yopiq Tizim
            </span>
          </div>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-2xl shadow-2xl shadow-black/50 p-7 sm:p-8 border border-slate-200/80">
          {!claimMode ? (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">{t("sign_in")}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Tizimga kirish uchun login/email va parolingizni kiriting
                </p>
              </div>

              <form onSubmit={signInForm.handleSubmit(onSignIn)} className="space-y-4">
                <div>
                  <label className="label font-bold text-slate-700">Login yoki Email</label>
                  <div className="relative">
                    <input
                      type="text"
                      className="input pl-10"
                      placeholder="Login yoki email"
                      autoComplete="username"
                      {...signInForm.register("email")}
                    />
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  </div>
                  {signInForm.formState.errors.email && (
                    <p className="text-xs text-rose-500 font-medium mt-1">
                      {signInForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <div>
                  <label className="label font-bold text-slate-700 mb-1">{t("password")}</label>
                  <div className="relative">
                    <input
                      type={showPass ? "text" : "password"}
                      className="input pl-10 pr-10"
                      placeholder="••••••••"
                      autoComplete="current-password"
                      {...signInForm.register("password")}
                    />
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <button
                      type="button"
                      onClick={() => setShowPass((s) => !s)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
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
                  className="btn-primary w-full btn-lg mt-2 flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 whitespace-nowrap"
                  disabled={signInForm.formState.isSubmitting}
                >
                  {signInForm.formState.isSubmitting ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : null}
                  <span>{t("sign_in")}</span>
                </button>
              </form>

              {bootstrapNeeded && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-xs font-bold text-amber-900">
                    Birinchi marta sozlash: Super Admin hisobini faollashtirish
                  </p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Firebase Authentication foydalanuvchilari hali yaratilmagan. Mavjud Super Admin
                    profilingiz uchun yangi parol belgilab tizimni ishga tushiring.
                  </p>
                  <button
                    type="button"
                    onClick={() => setClaimMode(true)}
                    className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <KeyRound size={14} />
                    <span>Super Admin hisobini faollashtirish</span>
                  </button>
                </div>
              )}

              <div className="pt-5 border-t border-slate-100 text-center">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Hisobingiz yo'qmi yoki kira olmayapsizmi?{" "}
                  <span className="font-semibold text-slate-700">Super Admin</span> yoki korxona ma'muriga murojaat qiling.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Super Admin faollashtirish
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Mavjud Super Admin profilingizga yangi parol o'rnating
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClaimMode(false)}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Orqaga"
                >
                  <ArrowLeft size={16} />
                </button>
              </div>

              <form onSubmit={claimForm.handleSubmit(onClaimSuperAdmin)} className="space-y-4">
                <div>
                  <label className="label font-bold text-slate-700">Super Admin Email</label>
                  <select className="input font-medium" {...claimForm.register("email")}>
                    <option value="superadmin@crm.local">superadmin@crm.local (Super Admin)</option>
                    <option value="umidjonsodiqov550@gmail.com">umidjonsodiqov550@gmail.com (Super Admin)</option>
                  </select>
                </div>

                <div>
                  <label className="label font-bold text-slate-700">Yangi kuchli parol (min 8 belgi)</label>
                  <input
                    type="password"
                    className="input"
                    placeholder="Kamida 8 ta belgi kiriting"
                    autoComplete="new-password"
                    {...claimForm.register("password")}
                  />
                  {claimForm.formState.errors.password && (
                    <p className="text-xs text-rose-500 font-medium mt-1">
                      {claimForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <div>
                  <label className="label font-bold text-slate-700">Parolni tasdiqlang</label>
                  <input
                    type="password"
                    className="input"
                    placeholder="Parolni qayta kiriting"
                    autoComplete="new-password"
                    {...claimForm.register("confirmPassword")}
                  />
                  {claimForm.formState.errors.confirmPassword && (
                    <p className="text-xs text-rose-500 font-medium mt-1">
                      {claimForm.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="btn-primary w-full btn-lg flex items-center justify-center gap-2"
                  disabled={claimForm.formState.isSubmitting}
                >
                  {claimForm.formState.isSubmitting && <Loader2 size={18} className="animate-spin" />}
                  <span>Faollashtirish va Tizimga kirish</span>
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Soft Matrix Technologies Footer Signature */}
        <footer className="mt-7 pt-5 border-t border-slate-800/80 flex flex-col items-center gap-1.5 text-center">
          <div className="flex items-center justify-center gap-2.5">
            <span
              className="w-6 h-6 rounded-lg bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="3" width="8" height="8" rx="1.5" fill="#818CF8" />
                <rect x="13" y="3" width="8" height="8" rx="1.5" fill="#34D399" fillOpacity="0.9" />
                <rect x="3" y="13" width="8" height="8" rx="1.5" fill="#34D399" fillOpacity="0.6" />
                <rect x="13" y="13" width="8" height="8" rx="1.5" fill="#818CF8" fillOpacity="0.85" />
              </svg>
            </span>
            <p className="font-display text-xs sm:text-[13px] tracking-wide text-slate-400">
              Made by{" "}
              <span className="font-bold text-slate-100 tracking-normal">
                Soft Matrix Technologies
              </span>
            </p>
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums">
            © {new Date().getFullYear()} Soft Matrix Technologies · Barcha huquqlar himoyalangan
          </p>
        </footer>
      </div>
    </div>
  );
}
