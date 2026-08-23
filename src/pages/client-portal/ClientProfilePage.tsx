import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Building2, CreditCard, Loader2, Phone, Save, User } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { useClientAuth } from "../../contexts/ClientAuthContext";
import { collection, doc, getDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";

const statusColors: Record<string, string> = {
    active: "bg-success-100 text-success-700",
    inactive: "bg-neutral-100 text-neutral-700",
    pending: "bg-warning-50 text-warning-700",
    expired: "bg-danger-100 text-danger-700",
    blocked: "bg-danger-100 text-danger-700",
};

const statusLabels: Record<string, string> = {
    active: "Faol",
    inactive: "Nofaol",
    pending: "Kutilmoqda",
    expired: "Muddati o'tgan",
    blocked: "Bloklangan",
};

export default function ClientProfilePage() {
    const { clientUser, changePassword } = useClientAuth();
    const [changingPassword, setChangingPassword] = useState(false);
    const [pwdForm, setPwdForm] = useState({ old: "", new: "", confirm: "" });
    const [pwdLoading, setPwdLoading] = useState(false);

    const { data: client } = useQuery({
        queryKey: ["client-portal-profile", clientUser?.client_id],
        queryFn: async () => {
            if (!clientUser?.client_id) return null;
            try {
                const snap = await getDoc(doc(db, "clients", clientUser.client_id));
                if (snap.exists()) {
                    return { id: snap.id, ...snap.data() } as any;
                }
            } catch (e) {}
            const local = JSON.parse(localStorage.getItem("crm_local_clients") || "[]");
            return local.find((c: any) => c.id === clientUser.client_id) || null;
        },
        enabled: !!clientUser?.client_id,
    });

    const handleChangePassword = async () => {
        if (!pwdForm.new || pwdForm.new.length < 6) {
            toast.error("Yangi parol kamida 6 ta belgidan iborat bo'lishi kerak");
            return;
        }
        if (pwdForm.new !== pwdForm.confirm) {
            toast.error("Parollar mos kelmadi");
            return;
        }

        setPwdLoading(true);

        try {
            const res = await changePassword(pwdForm.new);
            if (res.error) throw new Error(res.error);

            toast.success("Parol muvaffaqiyatli o'zgartirildi");
            setChangingPassword(false);
            setPwdForm({ old: "", new: "", confirm: "" });
        } catch (err: any) {
            toast.error(err.message || "Xatolik yuz berdi");
        } finally {
            setPwdLoading(false);
        }
    };

    return (
        <div className="space-y-6">
            <h1 className="text-xl font-bold text-neutral-900">Profil</h1>

            {/* Personal info */}
            <div className="card p-6">
                <h2 className="text-sm font-semibold text-neutral-700 mb-4">
                    Shaxsiy ma'lumotlar
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                        {
                            icon: User,
                            label: "Ism",
                            value: client
                                ? `${client.first_name} ${client.last_name || ""}`
                                : "-",
                        },
                        { icon: Phone, label: "Telefon", value: client?.phone || "-" },
                        {
                            icon: Building2,
                            label: "Kompaniya",
                            value: client?.company || "-",
                        },
                        {
                            icon: CreditCard,
                            label: "Pasport",
                            value: client?.passport_number || "-",
                            mono: true,
                        },
                        {
                            icon: CreditCard,
                            label: "JSHR",
                            value: client?.pinfl || "-",
                            mono: true,
                        },
                        {
                            label: "Status",
                            value: client?.status ? statusLabels[client.status] : "-",
                            badge: true,
                            status: client?.status,
                        },
                    ].map(({ icon: Icon, label, value, mono, badge, status }) => (
                        <div key={label} className="flex items-center gap-3">
                            {Icon && (
                                <div className="w-9 h-9 rounded-lg bg-neutral-100 flex items-center justify-center flex-shrink-0">
                                    <Icon size={15} className="text-neutral-500" />
                                </div>
                            )}
                            <div className="flex-1">
                                <p className="text-xs text-neutral-400">{label}</p>
                                {badge ? (
                                    <span
                                        className={clsx(
                                            "badge text-sm",
                                            status && statusColors[status],
                                        )}>
                                        {value}
                                    </span>
                                ) : (
                                    <p
                                        className={clsx(
                                            "text-sm font-medium text-neutral-800",
                                            mono && "font-mono",
                                        )}>
                                        {value}
                                    </p>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Change password */}
            <div className="card p-6">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-neutral-700">
                        Parolni o'zgartirish
                    </h2>
                    {!changingPassword && (
                        <button
                            onClick={() => setChangingPassword(true)}
                            className="btn-secondary btn-sm">
                            O'zgartirish
                        </button>
                    )}
                </div>

                {changingPassword ? (
                    <div className="space-y-4">
                        <div>
                            <label className="label">Yangi parol</label>
                            <input
                                type="password"
                                className="input"
                                value={pwdForm.new}
                                onChange={(e) =>
                                    setPwdForm((f) => ({ ...f, new: e.target.value }))
                                }
                                placeholder="Kamida 6 ta belgi"
                            />
                        </div>
                        <div>
                            <label className="label">Parolni tasdiqlash</label>
                            <input
                                type="password"
                                className="input"
                                value={pwdForm.confirm}
                                onChange={(e) =>
                                    setPwdForm((f) => ({ ...f, confirm: e.target.value }))
                                }
                                placeholder="Parolni qayta kiriting"
                            />
                        </div>
                        <div className="flex gap-3">
                            <button
                                className="btn-secondary"
                                onClick={() => {
                                    setChangingPassword(false);
                                    setPwdForm({ old: "", new: "", confirm: "" });
                                }}>
                                Bekor qilish
                            </button>
                            <button
                                className="btn-primary"
                                onClick={handleChangePassword}
                                disabled={pwdLoading}>
                                {pwdLoading ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    <Save size={14} />
                                )}
                                Saqlash
                            </button>
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-neutral-500">
                        Parolingizni xavfsiz o'zgartirish uchun "O'zgartirish" tugmasini
                        bosing.
                    </p>
                )}
            </div>

            {/* Contact info */}
            <div className="card p-6">
                <h2 className="text-sm font-semibold text-neutral-700 mb-4">Yordam</h2>
                <p className="text-sm text-neutral-600">
                    Ma'lumotlaringizni o'zgartirish yoki boshqa savollar bo'yicha
                    administratorga murojaat qiling:
                </p>
                <div className="mt-3 p-3 bg-primary-50 rounded-lg">
                    <p className="text-sm font-medium text-primary-700">
                        Tel: +998 50-771-57-58
                    </p>
                </div>
            </div>
        </div>
    );
}
