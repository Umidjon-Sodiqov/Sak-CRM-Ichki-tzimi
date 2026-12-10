import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
    Download,
    ExternalLink,
    FileImage,
    FileText,
    Loader2,
    Plus,
    Search,
    Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import toast from "react-hot-toast";
import {
    collection,
    doc,
    getDocs,
    addDoc,
    updateDoc,
    query,
    orderBy,
    where,
} from "firebase/firestore";
import { db } from "../../lib/firebase";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import Modal from "../../components/ui/Modal";
import { TableSkeleton } from "../../components/ui/Skeleton";
import { EmptyState } from "../../components/ui/States";
import { useAuth } from "../../contexts/AuthContext";
import { useI18n } from "../../i18n";
import { isSuperAdminOrAdmin } from "../../lib/authAccessControl";
import { toSafeTimeMs } from "../../lib/dateUtils";
import { buildStoragePath, downloadStoredFile, openStoredFile } from "../../lib/storage";
import type { Document } from "../../types";

function getFileTypeIcon(fileType: string | null) {
    if (!fileType) return <FileText size={18} className="text-neutral-400" />;
    if (fileType.startsWith("image/"))
        return <FileImage size={18} className="text-primary-500" />;
    if (fileType === "application/pdf")
        return <span className="text-sm font-bold text-danger-500">PDF</span>;
    if (fileType.includes("word"))
        return <span className="text-sm font-bold text-primary-600">DOC</span>;
    if (fileType.includes("excel") || fileType.includes("spreadsheet"))
        return <span className="text-sm font-bold text-secondary-600">XLS</span>;
    return <FileText size={18} className="text-neutral-400" />;
}

function formatSize(bytes: number | null): string {
    if (!bytes) return "-";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const RECOMMENDATIONS = [
    {
        title: "Fayl xavfsizligi",
        body: "Muhim hujjatlar uchun parol himoyasini yoqing va kirish huquqlarini belgilang.",
    },
    {
        title: "Versiyalarni saqlash",
        body: "Hujjatlar tarixini saqlash uchun versiyalash tizimidan foydalaning.",
    },
    {
        title: "Muntazam arxivlash",
        body: "Eski hujjatlarni arxivga o'tkazing va ishchi katalogni tartibda saqlang.",
    },
    {
        title: "Fayl nomlash qoidalari",
        body: "Fayllarni sana_nom_versiya formatida nomlang (masalan: 2024_01_shartnoma_v1.pdf).",
    },
];

export default function DocumentsPage() {
    const { t } = useI18n();
    const { user, profile } = useAuth();
    const qc = useQueryClient();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const staffId = profile?.id || (user as any)?.uid || "";
    const authUid = (user as any)?.uid || "";
    const isAdmin = isSuperAdminOrAdmin(profile, user?.email);

    const [search, setSearch] = useState("");
    const [addOpen, setAddOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<Document | null>(null);
    const [uploading, setUploading] = useState(false);
    const [formData, setFormData] = useState({
        title: "",
        description: "",
        is_public: false,
    });

    const {
        data: documents,
        isLoading,
        error,
    } = useQuery({
        queryKey: ["documents", search, staffId, isAdmin],
        enabled: Boolean(user && profile),
        queryFn: async () => {
            try {
                let data: Document[] = [];
                const docsRef = collection(db, "documents");
                if (isAdmin) {
                    const snap = await getDocs(query(docsRef, orderBy("created_at", "desc")));
                    data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Document));
                } else {
                    const queries = [
                        getDocs(query(docsRef, where("owner_id", "==", staffId))),
                        getDocs(query(docsRef, where("is_public", "==", true))),
                    ];
                    if (authUid && authUid !== staffId) {
                        queries.push(getDocs(query(docsRef, where("owner_id", "==", authUid))));
                    }
                    const snaps = await Promise.all(queries);
                    const seen = new Set<string>();
                    snaps.forEach((s) => {
                        s.docs.forEach((d) => {
                            if (!seen.has(d.id)) {
                                seen.add(d.id);
                                data.push({ id: d.id, ...d.data() } as Document);
                            }
                        });
                    });
                    data.sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at));
                }
                data = data.filter((d) => !(d as any).deleted_at);
                if (search) {
                    data = data.filter((d) => d.title.toLowerCase().includes(search.toLowerCase()));
                }
                return data;
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_docs") || "[]");
                return local as Document[];
            }
        },
    });

    const documentsTableMissing = false;

    const deleteDoc = useMutation({
        mutationFn: async (id: string) => {
            try {
                await updateDoc(doc(db, "documents", id), {
                    deleted_at: new Date().toISOString(),
                });
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_docs") || "[]");
                const filtered = local.filter((d: any) => d.id !== id);
                localStorage.setItem("crm_local_docs", JSON.stringify(filtered));
            }
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["documents"] });
            qc.invalidateQueries({ queryKey: ["storage-usage"] });
            setDeleteTarget(null);
        },
    });

    const handleUploadAndCreate = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !user) return;
        if (!formData.title.trim()) {
            toast.error("Sarlavha kiritilishi shart");
            return;
        }

        setUploading(true);
        try {
            const ownerId = profile?.id || (user as any)?.uid || (user as any)?.id || "user_anon";
            const path = buildStoragePath(ownerId, file);
            const newDoc = {
                title: formData.title,
                description: formData.description || null,
                file_url: path,
                storage_path: path,
                file_type: file.type,
                file_size: file.size,
                is_public: formData.is_public,
                owner_id: ownerId,
                created_at: new Date().toISOString(),
            };

            try {
                await addDoc(collection(db, "documents"), newDoc);
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_docs") || "[]");
                local.unshift({ id: crypto.randomUUID(), ...newDoc });
                localStorage.setItem("crm_local_docs", JSON.stringify(local));
            }

            toast.success("Hujjat qo'shildi");
            qc.invalidateQueries({ queryKey: ["documents"] });
            qc.invalidateQueries({ queryKey: ["storage-usage"] });
            setAddOpen(false);
            setFormData({ title: "", description: "", is_public: false });
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-bold text-neutral-900">
                        {t("documents")}
                    </h1>
                    <p className="text-sm text-neutral-400 mt-0.5">
                        {documents?.length ?? 0} ta hujjat
                    </p>
                </div>
                <button className="btn-primary" onClick={() => setAddOpen(true)}>
                    <Plus size={15} />
                    {t("add_document")}
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Documents list */}
                <div className="lg:col-span-2 space-y-4">
                    <div className="relative max-w-sm">
                        <Search
                            size={15}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                        />
                        <input
                            type="text"
                            className="input pl-9"
                            placeholder="Hujjat qidirish..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <div className="card overflow-hidden">
                        {documentsTableMissing || error ? (
                            <EmptyState
                                icon={<FileText size={24} />}
                                title="Hali bu bo'limda ma'lumot yo'q"
                                description="Hujjatlar bo'limida hali ma'lumot qo'shilmagan. Birinchi hujjatingizni qo'shishingiz mumkin."
                                action={
                                    <button
                                        className="btn-primary btn-sm"
                                        onClick={() => setAddOpen(true)}>
                                        <Plus size={14} />
                                        Hujjat qo'shish
                                    </button>
                                }
                            />
                        ) : isLoading ? (
                            <TableSkeleton rows={5} cols={4} />
                        ) : !documents?.length ? (
                            <EmptyState
                                icon={<FileText size={24} />}
                                title="Hali bu bo'limda ma'lumot yo'q"
                                description="Hujjatlar qo'shilmagan"
                                action={
                                    <button
                                        className="btn-primary btn-sm"
                                        onClick={() => setAddOpen(true)}>
                                        <Plus size={14} />
                                        Hujjat qo'shish
                                    </button>
                                }
                            />
                        ) : (
                            <div className="divide-y divide-neutral-50">
                                {documents.map((doc) => (
                                    <div
                                        key={doc.id}
                                        className="flex items-start gap-4 px-5 py-4 hover:bg-neutral-50 transition-colors group">
                                        <div className="w-10 h-10 rounded-xl bg-neutral-100 flex items-center justify-center flex-shrink-0">
                                            {getFileTypeIcon(doc.file_type)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="font-medium text-neutral-900 truncate">
                                                {doc.title}
                                            </p>
                                            {doc.description && (
                                                <p className="text-xs text-neutral-400 mt-0.5 truncate">
                                                    {doc.description}
                                                </p>
                                            )}
                                            <div className="flex items-center gap-3 mt-1.5">
                                                <span className="text-xs text-neutral-400">
                                                    {(doc.owner as any)?.full_name}
                                                </span>
                                                <span className="text-xs text-neutral-300">
                                                    ·
                                                </span>
                                                <span className="text-xs text-neutral-400">
                                                    {format(
                                                        new Date(doc.created_at),
                                                        "dd.MM.yyyy",
                                                    )}
                                                </span>
                                                <span className="text-xs text-neutral-300">
                                                    ·
                                                </span>
                                                <span className="text-xs text-neutral-400">
                                                    {formatSize(doc.file_size)}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            {doc.file_url && (
                                                <>
                                                    <button
                                                        className="p-1.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-primary-500"
                                                        onClick={() =>
                                                            openStoredFile(
                                                                "documents",
                                                                doc.file_url,
                                                                doc.file_url,
                                                            )
                                                        }
                                                        title="Ochish">
                                                        <ExternalLink size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            downloadStoredFile(
                                                                "documents",
                                                                doc.file_url,
                                                                doc.title,
                                                                doc.file_url,
                                                            )
                                                        }
                                                        className="p-1.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-primary-500"
                                                        title="Yuklash">
                                                        <Download size={14} />
                                                    </button>
                                                </>
                                            )}
                                            <button
                                                className="p-1.5 rounded hover:bg-neutral-100 text-neutral-400 hover:text-danger-500"
                                                onClick={() => setDeleteTarget(doc)}>
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Recommendations */}
                <div className="space-y-4">
                    <div className="card p-5">
                        <h2 className="text-sm font-semibold text-neutral-800 mb-4">
                            {t("recommendations")}
                        </h2>
                        <div className="space-y-3">
                            {RECOMMENDATIONS.map((rec, i) => (
                                <div key={i} className="flex gap-3">
                                    <div className="w-6 h-6 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0 text-primary-600 text-xs font-bold">
                                        {i + 1}
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-neutral-700">
                                            {rec.title}
                                        </p>
                                        <p className="text-xs text-neutral-400 mt-0.5">
                                            {rec.body}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Add Document Modal */}
            <Modal
                open={addOpen}
                onClose={() => setAddOpen(false)}
                title={t("add_document")}
                size="md"
                footer={
                    <>
                        <button
                            className="btn-secondary"
                            onClick={() => setAddOpen(false)}>
                            {t("cancel")}
                        </button>
                        <button
                            className="btn-primary"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading || !formData.title.trim()}>
                            {uploading ? (
                                <Loader2 size={14} className="animate-spin" />
                            ) : (
                                <Plus size={14} />
                            )}
                            Fayl tanlash va saqlash
                        </button>
                    </>
                }>
                <div className="space-y-4">
                    <div>
                        <label className="label">Sarlavha *</label>
                        <input
                            className="input"
                            value={formData.title}
                            onChange={(e) =>
                                setFormData((f) => ({ ...f, title: e.target.value }))
                            }
                            placeholder="Hujjat nomi"
                        />
                    </div>
                    <div>
                        <label className="label">Tavsif</label>
                        <textarea
                            className="input"
                            rows={2}
                            value={formData.description}
                            onChange={(e) =>
                                setFormData((f) => ({
                                    ...f,
                                    description: e.target.value,
                                }))
                            }
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            id="is_public"
                            checked={formData.is_public}
                            onChange={(e) =>
                                setFormData((f) => ({
                                    ...f,
                                    is_public: e.target.checked,
                                }))
                            }
                            className="w-4 h-4 rounded"
                        />
                        <label htmlFor="is_public" className="text-sm text-neutral-700">
                            Ommaviy (barcha foydalanuvchilar ko'ra oladi)
                        </label>
                    </div>
                    <p className="text-xs text-neutral-400">
                        PDF, DOCX, XLSX, PNG, JPG fayllarni yuklash mumkin
                    </p>
                    <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg"
                        onChange={handleUploadAndCreate}
                    />
                </div>
            </Modal>

            <ConfirmDialog
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={() => deleteTarget && deleteDoc.mutate(deleteTarget.id)}
                loading={deleteDoc.isPending}
                message={`"${deleteTarget?.title}" hujjatini o'chirmoqchimisiz?`}
            />
        </div>
    );
}
