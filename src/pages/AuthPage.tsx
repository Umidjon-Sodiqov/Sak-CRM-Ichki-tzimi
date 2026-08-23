import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Eye, EyeOff, Loader2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { z } from "zod";
import { useAuth } from "../contexts/AuthContext";
import { useI18n } from "../i18n";

const signInSchema = z.object({
    email: z.string().email("Email noto'g'ri formatda"),
    password: z.string().min(6, "Kamida 6 ta belgi"),
});

const signUpSchema = z
    .object({
        full_name: z.string().min(2, "Kamida 2 ta belgi"),
        email: z.string().email("Email noto'g'ri formatda"),
        password: z.string().min(6, "Kamida 6 ta belgi"),
        confirm_password: z.string(),
    })
    .refine((d) => d.password === d.confirm_password, {
        message: "Parollar mos kelmadi",
        path: ["confirm_password"],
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
type SignUpForm = z.infer<typeof signUpSchema>;
type ResetRequestForm = z.infer<typeof resetRequestSchema>;
type ResetConfirmForm = z.infer<typeof resetConfirmSchema>;
type AuthMode = "signin" | "signup" | "reset";

function getAuthErrorMessage(message: string) {
    if (message === "Invalid login credentials") return "Email yoki parol noto'g'ri";
    if (message === "Email not confirmed")
        return "Email tasdiqlanmagan. Iltimos, emailingizdagi tasdiqlash xatini tekshiring.";
    if (message === "Token has expired or is invalid")
        return "Kod noto'g'ri yoki muddati tugagan";
    if (message.toLowerCase().includes("rate limit"))
        return "Juda ko'p urinish bo'ldi. Biroz kutib qayta urinib ko'ring.";
    return message;
}

export default function AuthPage() {
    const [mode, setMode] = useState<AuthMode>("signin");
    const [resetEmail, setResetEmail] = useState("");
    const [resetCodeSent, setResetCodeSent] = useState(false);
    const [showPass, setShowPass] = useState(false);
    const { signIn, signUp, sendPasswordResetCode, resetPasswordWithCode } = useAuth();
    const { t } = useI18n();

    const signInForm = useForm<SignInForm>({ resolver: zodResolver(signInSchema) });
    const signUpForm = useForm<SignUpForm>({ resolver: zodResolver(signUpSchema) });
    const resetRequestForm = useForm<ResetRequestForm>({
        resolver: zodResolver(resetRequestSchema),
    });
    const resetConfirmForm = useForm<ResetConfirmForm>({
        resolver: zodResolver(resetConfirmSchema),
    });

    const onSignIn = async (data: SignInForm) => {
        const { error } = await signIn(data.email.trim().toLowerCase(), data.password);
        if (error) {
            console.error("Signin error:", error);
            if (error.message === "Email not confirmed") {
                toast.error(
                    "Email tasdiqlanmagan. Iltimos, emailingizdagi tasdiqlash linkini bosing va keyin qayta urinib ko'ring.",
                );
            } else if (error.message === "Invalid login credentials") {
                toast.error(
                    "Email yoki parol noto'g'ri. Agar hisobingizni yaratgan bo'lsangiz, email tasdiqlaganingizga ishonch hosil qiling.",
                );
            } else {
                toast.error(getAuthErrorMessage(error.message));
            }
        }
    };

    const onSignUp = async (data: SignUpForm) => {
        const { error } = await signUp(
            data.email.trim().toLowerCase(),
            data.password,
            data.full_name.trim(),
        );
        if (error) {
            console.error("Signup error:", error);
            if (
                error.message.includes("already registered") ||
                error.message.includes("already exists")
            ) {
                toast.error(
                    "Bu email allaqachon ro'yxatdan o'tgan. Kirish sahifasiga o'ting.",
                );
            } else {
                toast.error(getAuthErrorMessage(error.message));
            }
        } else {
            toast.success(
                "Hisob yaratildi! Email manzilingizni tekshiring va tasdiqlash linkini bosing.",
                { duration: 6000 },
            );
            setMode("signin");
        }
    };

    const onSendResetCode = async (data: ResetRequestForm) => {
        const email = data.email.trim().toLowerCase();
        const { error } = await sendPasswordResetCode(email);

        if (error) {
            toast.error(error.message);
            return;
        }

        setResetEmail(email);
        setResetCodeSent(true);
        toast.success("Tasdiqlash kodi emailingizga yuborildi");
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

        toast.success("Parol yangilandi. Yangi parol bilan kiring.");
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
        <div className="min-h-screen bg-gradient-to-br from-primary-950 via-primary-900 to-primary-800 flex items-center justify-center p-4">
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <div className="inline-flex items-center justify-center w-14 h-14 bg-white rounded-2xl mb-4 shadow-lg">
                        <Building2 size={28} className="text-primary-600" />
                    </div>
                    <div className="flex items-center justify-center gap-2">
                        <h1 className="text-2xl font-bold text-white">CRM Tizim</h1>
                        <span className="px-2 py-0.5 text-xs font-semibold bg-emerald-500 text-white rounded-full flex items-center gap-1">
                          Yopiq Tizim
                        </span>
                    </div>
                    <p className="text-primary-300 text-sm mt-1">
                        Faqat korxona xodimlari va ruxsat berilgan shaxslar uchun
                    </p>
                </div>

                <div className="bg-white rounded-2xl shadow-modal p-8">
                    <div className="flex bg-neutral-100 rounded-xl p-1 mb-6">
                        <button
                            type="button"
                            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-all ${mode === "signin" ? "bg-white shadow-sm text-neutral-900" : "text-neutral-500"}`}
                            onClick={backToSignIn}>
                            {t("sign_in")}
                        </button>
                        <button
                            type="button"
                            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-all ${mode === "signup" ? "bg-white shadow-sm text-neutral-900" : "text-neutral-500"}`}
                            onClick={() => {
                                setMode("signup");
                                setResetCodeSent(false);
                            }}>
                            {t("sign_up")}
                        </button>
                    </div>

                    {mode === "signin" ? (
                        <form
                            onSubmit={signInForm.handleSubmit(onSignIn)}
                            className="space-y-4">
                            <div>
                                <label className="label">{t("email")}</label>
                                <input
                                    type="email"
                                    className="input"
                                    placeholder="email@example.com"
                                    {...signInForm.register("email")}
                                />
                                {signInForm.formState.errors.email && (
                                    <p className="text-xs text-danger-500 mt-1">
                                        {signInForm.formState.errors.email.message}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label className="label">{t("password")}</label>
                                <div className="relative">
                                    <input
                                        type={showPass ? "text" : "password"}
                                        className="input pr-10"
                                        placeholder="••••••••"
                                        {...signInForm.register("password")}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPass((s) => !s)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600">
                                        {showPass ? (
                                            <EyeOff size={16} />
                                        ) : (
                                            <Eye size={16} />
                                        )}
                                    </button>
                                </div>
                                {signInForm.formState.errors.password && (
                                    <p className="text-xs text-danger-500 mt-1">
                                        {signInForm.formState.errors.password.message}
                                    </p>
                                )}
                            </div>

                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={openResetMode}
                                    className="text-xs text-primary-600 hover:text-primary-700 underline">
                                    Parolni unutdingizmi?
                                </button>
                            </div>

                            <button
                                type="submit"
                                className="btn-primary w-full btn-lg mt-2"
                                disabled={signInForm.formState.isSubmitting}>
                                {signInForm.formState.isSubmitting ? (
                                    <Loader2 size={18} className="animate-spin" />
                                ) : null}
                                {t("sign_in")}
                            </button>
                        </form>
                    ) : mode === "reset" ? (
                        <div className="space-y-5">
                            {!resetCodeSent ? (
                                <form
                                    onSubmit={resetRequestForm.handleSubmit(
                                        onSendResetCode,
                                    )}
                                    className="space-y-4">
                                    <div>
                                        <label className="label">{t("email")}</label>
                                        <input
                                            type="email"
                                            className="input"
                                            placeholder="email@example.com"
                                            {...resetRequestForm.register("email")}
                                        />
                                        {resetRequestForm.formState.errors.email && (
                                            <p className="text-xs text-danger-500 mt-1">
                                                {
                                                    resetRequestForm.formState.errors
                                                        .email.message
                                                }
                                            </p>
                                        )}
                                    </div>

                                    <button
                                        type="submit"
                                        className="btn-primary w-full btn-lg mt-2"
                                        disabled={
                                            resetRequestForm.formState.isSubmitting
                                        }>
                                        {resetRequestForm.formState.isSubmitting ? (
                                            <Loader2 size={18} className="animate-spin" />
                                        ) : null}
                                        Kod yuborish
                                    </button>
                                </form>
                            ) : (
                                <form
                                    onSubmit={resetConfirmForm.handleSubmit(
                                        onConfirmReset,
                                    )}
                                    className="space-y-4">
                                    <div>
                                        <label className="label">Tasdiqlash kodi</label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="one-time-code"
                                            className="input"
                                            placeholder="123456"
                                            {...resetConfirmForm.register("code")}
                                        />
                                        {resetConfirmForm.formState.errors.code && (
                                            <p className="text-xs text-danger-500 mt-1">
                                                {
                                                    resetConfirmForm.formState.errors.code
                                                        .message
                                                }
                                            </p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="label">
                                            {t("new_password")}
                                        </label>
                                        <input
                                            type="password"
                                            className="input"
                                            placeholder="••••••••"
                                            {...resetConfirmForm.register("password")}
                                        />
                                        {resetConfirmForm.formState.errors.password && (
                                            <p className="text-xs text-danger-500 mt-1">
                                                {
                                                    resetConfirmForm.formState.errors
                                                        .password.message
                                                }
                                            </p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="label">
                                            {t("confirm_password")}
                                        </label>
                                        <input
                                            type="password"
                                            className="input"
                                            placeholder="••••••••"
                                            {...resetConfirmForm.register(
                                                "confirm_password",
                                            )}
                                        />
                                        {resetConfirmForm.formState.errors
                                            .confirm_password && (
                                            <p className="text-xs text-danger-500 mt-1">
                                                {
                                                    resetConfirmForm.formState.errors
                                                        .confirm_password.message
                                                }
                                            </p>
                                        )}
                                    </div>

                                    <button
                                        type="submit"
                                        className="btn-primary w-full btn-lg mt-2"
                                        disabled={
                                            resetConfirmForm.formState.isSubmitting
                                        }>
                                        {resetConfirmForm.formState.isSubmitting ? (
                                            <Loader2 size={18} className="animate-spin" />
                                        ) : null}
                                        Parolni yangilash
                                    </button>

                                    <button
                                        type="button"
                                        className="btn-secondary w-full"
                                        onClick={() => setResetCodeSent(false)}>
                                        Kodni qayta yuborish
                                    </button>
                                </form>
                            )}

                            <button
                                type="button"
                                onClick={backToSignIn}
                                className="w-full text-sm text-neutral-500 hover:text-neutral-700">
                                Kirish sahifasiga qaytish
                            </button>
                        </div>
                    ) : (
                        <form
                            onSubmit={signUpForm.handleSubmit(onSignUp)}
                            className="space-y-4">
                            <div>
                                <label className="label">{t("full_name")}</label>
                                <input
                                    type="text"
                                    className="input"
                                    placeholder="Ism Familiya"
                                    {...signUpForm.register("full_name")}
                                />
                                {signUpForm.formState.errors.full_name && (
                                    <p className="text-xs text-danger-500 mt-1">
                                        {signUpForm.formState.errors.full_name.message}
                                    </p>
                                )}
                            </div>
                            <div>
                                <label className="label">{t("email")}</label>
                                <input
                                    type="email"
                                    className="input"
                                    placeholder="email@example.com"
                                    {...signUpForm.register("email")}
                                />
                                {signUpForm.formState.errors.email && (
                                    <p className="text-xs text-danger-500 mt-1">
                                        {signUpForm.formState.errors.email.message}
                                    </p>
                                )}
                            </div>
                            <div>
                                <label className="label">{t("password")}</label>
                                <input
                                    type="password"
                                    className="input"
                                    placeholder="••••••••"
                                    {...signUpForm.register("password")}
                                />
                                {signUpForm.formState.errors.password && (
                                    <p className="text-xs text-danger-500 mt-1">
                                        {signUpForm.formState.errors.password.message}
                                    </p>
                                )}
                            </div>
                            <div>
                                <label className="label">{t("confirm_password")}</label>
                                <input
                                    type="password"
                                    className="input"
                                    placeholder="••••••••"
                                    {...signUpForm.register("confirm_password")}
                                />
                                {signUpForm.formState.errors.confirm_password && (
                                    <p className="text-xs text-danger-500 mt-1">
                                        {
                                            signUpForm.formState.errors.confirm_password
                                                .message
                                        }
                                    </p>
                                )}
                            </div>

                            <button
                                type="submit"
                                className="btn-primary w-full btn-lg mt-2"
                                disabled={signUpForm.formState.isSubmitting}>
                                {signUpForm.formState.isSubmitting ? (
                                    <Loader2 size={18} className="animate-spin" />
                                ) : null}
                                {t("create_account")}
                            </button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
