import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Eye, EyeOff, Loader2, ShieldCheck, ArrowLeft, Lock, User, Mail } from "lucide-react";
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

const resetRequestSchema = z.object({
  email: z.string().email("Email noto'g'ri formatda"),
});

const resetConfirmSchema = z
  .object({
    code: z.string().min(6, "Kod kamida 6 ta belgidan iborat"),
    password: z.string().min(6, "Kamida 6 ta belgi"),
    confirm_password: z.string(),
  })
  .refine((d) => d.password === d.confirm_password, {
    message: "Parollar mos kelmadi",
    path: ["confirm_password"],
  });

type SignInForm = z.infer<typeof signInSchema>;
type ResetRequestForm = z.infer<typeof resetRequestSchema>;
type ResetConfirmForm = z.infer<typeof resetConfirmSchema>;
type AuthMode = "signin" | "reset";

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
  const [mode, setMode] = useState<AuthMode>("signin");
  const [resetEmail, setResetEmail] = useState("");
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const { signIn, sendPasswordResetCode, resetPasswordWithCode } = useAuth();
  const { company } = useCompany();
  const { t } = useI18n();

  const signInForm = useForm<SignInForm>({ resolver: zodResolver(signInSchema) });
  const resetRequestForm = useForm<ResetRequestForm>({
    resolver: zodResolver(resetRequestSchema),
  });
  const resetConfirmForm = useForm<ResetConfirmForm>({
    resolver: zodResolver(resetConfirmSchema),
  });

  const onSignIn = async (data: SignInForm) => {
    const { error } = await signIn(data.email.trim().toLowerCase(), data.password);
    if (error) {
      toast.error(getAuthErrorMessage(error.message));
    }
  };

  const onSendResetCode = async (data: ResetRequestForm) => {
    const email = data.email.trim().toLowerCase();
    const { error } = await sendPasswordResetCode(email);

    if (error) {
      toast.error(error.message, { duration: 5000 });
      return;
    }

    setResetEmail(email);
    setResetCodeSent(true);
    toast.success("Tasdiqlash xabari va tiklash kodi emailingizga yuborildi");
  };

  const onConfirmReset = async (data: ResetConfirmForm) => {
    const { error } = await resetPasswordWithCode(
      resetEmail,
      data.code.trim(),
      data.password,
    );

    if (error) {
      toast.error(getAuthErrorMessage(error.message));
      return;
    }

    toast.success("Parol muvaffaqiyatli yangilandi. Yangi parol bilan kiring.");
    backToSignIn();
  };

  const backToSignIn = () => {
    setMode("signin");
    setResetEmail("");
    setResetCodeSent(false);
    resetRequestForm.reset();
    resetConfirmForm.reset();
  };

  const openResetMode = () => {
    setMode("reset");
    setResetCodeSent(false);
    resetRequestForm.setValue("email", signInForm.getValues("email") || "");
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
          {mode === "signin" ? (
            <div>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">Tizimga kirish</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Administrator tomonidan berilgan login va parolingizni kiriting
                </p>
              </div>

              <form onSubmit={signInForm.handleSubmit(onSignIn)} className="space-y-4">
                <div>
                  <label className="label font-bold text-slate-700">Login yoki Email</label>
                  <div className="relative">
                    <input
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      className="input pl-10"
                      placeholder="Login yoki email (masalan: xodim@crm.uz)"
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="label font-bold text-slate-700 mb-0">{t("password")}</label>
                    <button
                      type="button"
                      onClick={openResetMode}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
                    >
                      Parolni unutdingizmi?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPass ? "text" : "password"}
                      className="input pl-10 pr-10"
                      placeholder="••••••••"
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
          ) : (
            <div className="space-y-5">
              <div>
                <button
                  type="button"
                  onClick={backToSignIn}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 mb-3 transition-colors"
                >
                  <ArrowLeft size={14} />
                  <span>Kirish sahifasiga qaytish</span>
                </button>
                <h2 className="text-xl font-bold text-slate-900">Parolni qayta tiklash</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Tizimda mavjud bo'lgan rasmiy email manzilingizni kiriting
                </p>
              </div>

              {!resetCodeSent ? (
                <form
                  onSubmit={resetRequestForm.handleSubmit(onSendResetCode)}
                  className="space-y-4"
                >
                  <div>
                    <label className="label font-bold text-slate-700">{t("email")}</label>
                    <div className="relative">
                      <input
                        type="email"
                        className="input pl-10"
                        placeholder="email@example.com"
                        {...resetRequestForm.register("email")}
                      />
                      <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    </div>
                    {resetRequestForm.formState.errors.email && (
                      <p className="text-xs text-rose-500 font-medium mt-1">
                        {resetRequestForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="btn-primary w-full btn-lg mt-2 flex items-center justify-center gap-2"
                    disabled={resetRequestForm.formState.isSubmitting}
                  >
                    {resetRequestForm.formState.isSubmitting ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : null}
                    <span>Emailni tekshirish va Kod yuborish</span>
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={resetConfirmForm.handleSubmit(onConfirmReset)}
                  className="space-y-4"
                >
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-800">
                    <strong>{resetEmail}</strong> email manziliga tasdiqlash ma'lumoti yuborildi.
                  </div>

                  <div>
                    <label className="label font-bold text-slate-700">Tasdiqlash kodi</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      className="input font-mono"
                      placeholder="123456"
                      {...resetConfirmForm.register("code")}
                    />
                    {resetConfirmForm.formState.errors.code && (
                      <p className="text-xs text-rose-500 font-medium mt-1">
                        {resetConfirmForm.formState.errors.code.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="label font-bold text-slate-700">
                      {t("new_password")}
                    </label>
                    <input
                      type="password"
                      className="input"
                      placeholder="••••••••"
                      {...resetConfirmForm.register("password")}
                    />
                    {resetConfirmForm.formState.errors.password && (
                      <p className="text-xs text-rose-500 font-medium mt-1">
                        {resetConfirmForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="label font-bold text-slate-700">
                      {t("confirm_password")}
                    </label>
                    <input
                      type="password"
                      className="input"
                      placeholder="••••••••"
                      {...resetConfirmForm.register("confirm_password")}
                    />
                    {resetConfirmForm.formState.errors.confirm_password && (
                      <p className="text-xs text-rose-500 font-medium mt-1">
                        {resetConfirmForm.formState.errors.confirm_password.message}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="btn-primary w-full btn-lg mt-2 flex items-center justify-center gap-2"
                    disabled={resetConfirmForm.formState.isSubmitting}
                  >
                    {resetConfirmForm.formState.isSubmitting ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : null}
                    <span>Parolni yangilash</span>
                  </button>

                  <button
                    type="button"
                    className="btn-secondary w-full text-xs"
                    onClick={() => setResetCodeSent(false)}
                  >
                    Kodni qayta yuborish
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
