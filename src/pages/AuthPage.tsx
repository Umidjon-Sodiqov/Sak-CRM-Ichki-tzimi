import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Eye, EyeOff, Loader2, ShieldCheck, Lock, User } from "lucide-react";
import { useState } from "react";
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

function getAuthErrorMessage(message: string) {
  if (message === "Invalid login credentials" || message.includes("auth/invalid-credential")) {
    return "Email yoki parol noto'g'ri";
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
  const { signIn } = useAuth();
  const { company } = useCompany();
  const { t } = useI18n();

  const signInForm = useForm<SignInForm>({ resolver: zodResolver(signInSchema) });

  const onSignIn = async (data: SignInForm) => {
    const { error } = await signIn(data.email.trim().toLowerCase(), data.password);
    if (error) {
      toast.error(getAuthErrorMessage(error.message));
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex items-center justify-center p-4 selection:bg-indigo-500 selection:text-white">
      <div className="w-full max-w-md">
        {/* Header Branding */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-white rounded-2xl mb-4 shadow-xl shadow-indigo-950/50">
            <Building2 size={28} className="text-indigo-600" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="text-2xl font-black text-white tracking-tight">
              {company.company_name || 'SAK PRIME TRAVEL'}
            </h1>
            <span className="px-2.5 py-0.5 text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full flex items-center gap-1">
              <ShieldCheck size={12} className="text-emerald-400" />
              Yopiq Tizim
            </span>
          </div>
          <p className="text-slate-400 text-xs mt-1.5 font-medium">
            {company.company_slogan || 'Turizm & Sayohat xizmatlari boshqaruv tizimi'}
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-3xl shadow-2xl p-7 sm:p-8 border border-slate-100">
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{t("sign_in")}</h2>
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
                    placeholder="Login, email yoki telefon"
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
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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
                className="btn-primary w-full btn-lg mt-2 flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
                disabled={signInForm.formState.isSubmitting}
              >
                {signInForm.formState.isSubmitting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : null}
                <span>{t("sign_in")}</span>
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 text-center">
              <p className="text-xs text-slate-400">
                Hisobingiz yo'qmi yoki kira olmayapsizmi? <br />
                <span className="font-semibold text-slate-600">Super Admin</span> yoki korxona ma'muriga murojaat qiling.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
