import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { format } from "date-fns";
import {
    Download,
    Edit2,
    Folder,
    FolderPlus,
    Search,
    Trash2,
    Upload,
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
import { EmptyState, ErrorState } from "../../components/ui/States";
import { useAuth } from "../../contexts/AuthContext";
import { useI18n } from "../../i18n";
import { isSuperAdminOrAdmin } from "../../lib/authAccessControl";
import { buildStoragePath, downloadStoredFile } from "../../lib/storage";
import type { DriveItem } from "../../types";

function formatFileSize(bytes: number | null): string {
    if (!bytes) return "-";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string | null) {
    if (!mimeType) return "📄";
    if (mimeType.startsWith("image/")) return "🖼️";
    if (mimeType === "application/pdf") return "📕";
    if (mimeType.includes("word") || mimeType.includes("document")) return "📝";
    if (mimeType.includes("excel") || mimeType.includes("spreadsheet")) return "📊";
    return "📄";
}

export default function MyDrivePage() {
    const { t } = useI18n();
    const { user, profile } = useAuth();
    const qc = useQueryClient();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const staffId = profile?.id || (user as any)?.uid || "";
    const authUid = (user as any)?.uid || "";
    const isAdmin = isSuperAdminOrAdmin(profile, user?.email);

    const [parentId, setParentId] = useState<string | null>(null);
    const [breadcrumbs, setBreadcrumbs] = useState<
        Array<{ id: string | null; name: string }>
    >([{ id: null, name: t("drive_root") }]);
    const [search, setSearch] = useState("");
    const [folderModalOpen, setFolderModalOpen] = useState(false);
    const [folderName, setFolderName] = useState("");
    const [renameTarget, setRenameTarget] = useState<DriveItem | null>(null);
    const [renameName, setRenameName] = useState("");
    const [deleteTarget, setDeleteTarget] = useState<DriveItem | null>(null);
    const [uploading, setUploading] = useState(false);

    const {
        data: items,
        isLoading,
        error,
        refetch,
    } = useQuery({
        queryKey: ["drive-items", parentId, search, staffId, isAdmin],
        enabled: Boolean(user && profile),
        queryFn: async () => {
            try {
                let data: DriveItem[] = [];
                const driveRef = collection(db, "drive_items");
                if (isAdmin) {
                    const snap = await getDocs(query(driveRef, orderBy("name")));
                    data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as DriveItem));
                } else {
                    const queries = [
                        getDocs(query(driveRef, where("uploaded_by", "==", staffId))),
                        getDocs(query(driveRef, where("is_shared", "==", true))),
                    ];
                    if (authUid && authUid !== staffId) {
                        queries.push(getDocs(query(driveRef, where("uploaded_by", "==", authUid))));
                    }
                    const snaps = await Promise.all(queries);
                    const seen = new Set<string>();
                    snaps.forEach((s) => {
                        s.docs.forEach((d) => {
                            if (!seen.has(d.id)) {
                                seen.add(d.id);
                                data.push({ id: d.id, ...d.data() } as DriveItem);
                            }
                        });
                    });
                    data.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
                }
                data = data.filter((d) => !(d as any).deleted_at);

                if (search) {
                    data = data.filter((d) => d.name.toLowerCase().includes(search.toLowerCase()));
                } else {
                    data = data.filter((d) => (parentId ? d.parent_id === parentId : !d.parent_id));
                }
                return data;
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_drive") || "[]");
                let data = local.filter((d: any) => !d.deleted_at);
                if (search) {
                    data = data.filter((d: any) => d.name.toLowerCase().includes(search.toLowerCase()));
                } else {
                    data = data.filter((d: any) => (parentId ? d.parent_id === parentId : !d.parent_id));
                }
                return data as DriveItem[];
            }
        },
    });

    const driveTableMissing = false;

    const createFolder = useMutation({
        mutationFn: async (name: string) => {
            const newFolder = {
                name,
                item_type: "folder",
                parent_id: parentId,
                uploaded_by: staffId,
                created_at: new Date().toISOString(),
            };
            try {
                await addDoc(collection(db, "drive_items"), newFolder);
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_drive") || "[]");
                local.push({ id: crypto.randomUUID(), ...newFolder });
                localStorage.setItem("crm_local_drive", JSON.stringify(local));
            }
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["drive-items"] });
            setFolderModalOpen(false);
            setFolderName("");
        },
    });

    const renameItem = useMutation({
        mutationFn: async ({ id, name }: { id: string; name: string }) => {
            try {
                await updateDoc(doc(db, "drive_items", id), { name });
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_drive") || "[]");
                const updated = local.map((d: any) => (d.id === id ? { ...d, name } : d));
                localStorage.setItem("crm_local_drive", JSON.stringify(updated));
            }
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["drive-items"] });
            setRenameTarget(null);
        },
    });

    const deleteItem = useMutation({
        mutationFn: async (item: DriveItem) => {
            try {
                await updateDoc(doc(db, "drive_items", item.id), {
                    deleted_at: new Date().toISOString(),
                });
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_drive") || "[]");
                const filtered = local.filter((d: any) => d.id !== item.id);
                localStorage.setItem("crm_local_drive", JSON.stringify(filtered));
            }
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["drive-items"] });
            setDeleteTarget(null);
        },
    });

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !user) return;

        setUploading(true);
        try {
            const uploaderId = profile?.id || (user as any)?.uid || (user as any)?.id || "user_anon";
            const path = buildStoragePath(uploaderId, file);
            const newItem = {
                name: file.name,
                item_type: "file",
                parent_id: parentId,
                file_url: path,
                file_size: file.size,
                mime_type: file.type,
                storage_path: path,
                uploaded_by: uploaderId,
                created_at: new Date().toISOString(),
            };

            try {
                await addDoc(collection(db, "drive_items"), newItem);
            } catch (e) {
                const local = JSON.parse(localStorage.getItem("crm_local_drive") || "[]");
                local.push({ id: crypto.randomUUID(), ...newItem });
                localStorage.setItem("crm_local_drive", JSON.stringify(local));
            }

            toast.success("Fayl yuklandi");
            qc.invalidateQueries({ queryKey: ["drive-items"] });
            qc.invalidateQueries({ queryKey: ["storage-usage"] });
        } catch (err: any) {
            toast.error(err.message || "Yuklashda xatolik");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleDownload = (item: DriveItem) =>
        downloadStoredFile("drive", item.storage_path, item.name, item.file_url);

    const navigateFolder = (item: DriveItem) => {
        if (item.item_type !== "folder") return;
        setParentId(item.id);
        setBreadcrumbs((b) => [...b, { id: item.id, name: item.name }]);
        setSearch("");
    };

    const navigateBreadcrumb = (idx: number) => {
        const crumb = breadcrumbs[idx];
        setParentId(crumb.id);
        setBreadcrumbs((b) => b.slice(0, idx + 1));
        setSearch("");
    };

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-bold text-neutral-900">
                        {t("my_drive")}
                    </h1>
                    <p className="text-sm text-neutral-400 mt-0.5">
                        {items?.length ?? 0} ta element
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        onChange={handleUpload}
                    />
                    <button
                        className="btn-secondary"
                        onClick={() => setFolderModalOpen(true)}
                    >
                        <FolderPlus size={15} />
                        {t("new_folder")}
                    </button>
                    <button
                        className="btn-primary"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                    >
                        <Upload size={15} />
                        {uploading ? t("uploading") : t("upload_file")}
                    </button>
                </div>
            </div>

            {/* Breadcrumbs & Search */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <nav className="flex items-center gap-1.5 text-sm">
                    {breadcrumbs.map((b, i) => (
                        <span key={i} className="flex items-center gap-1.5">
                            {i > 0 && <span className="text-neutral-300">/</span>}
                            <button
                                onClick={() => navigateBreadcrumb(i)}
                                className={clsx(
                                    "hover:text-primary-600 transition-colors",
                                    i === breadcrumbs.length - 1
                                        ? "font-semibold text-neutral-900"
                                        : "text-neutral-500"
                                )}
                            >
                                {b.name}
                            </button>
                        </span>
                    ))}
                </nav>
                <div className="relative w-full sm:w-64">
                    <Search
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                    />
                    <input
                        type="text"
                        className="input pl-9 text-sm"
                        placeholder="Fayl qidirish..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

            {/* Content Table */}
            <div className="card overflow-hidden">
                {driveTableMissing || error ? (
                    <ErrorState
                        message="Drayv ma'lumotlarini yuklab bo'lmadi"
                        onRetry={() => refetch()}
                    />
                ) : isLoading ? (
                    <TableSkeleton rows={5} cols={5} />
                ) : !items?.length ? (
                    <EmptyState
                        icon={<Folder size={24} />}
                        title="Bu papka bo'sh"
                        description="Yangi fayl yuklang yoki papka yarating"
                        action={
                            <button
                                className="btn-primary btn-sm"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                {t("upload_file")}
                            </button>
                        }
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b border-neutral-100 bg-neutral-50/50">
                                    <th className="table-header">Nomi</th>
                                    <th className="table-header">Hajmi</th>
                                    <th className="table-header">Yuklangan sana</th>
                                    <th className="table-header w-24">Amallar</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-50">
                                {items.map((item) => (
                                    <tr
                                        key={item.id}
                                        className="hover:bg-neutral-50 transition-colors"
                                    >
                                        <td className="table-cell">
                                            <div
                                                className={clsx(
                                                    "flex items-center gap-2.5",
                                                    item.item_type === "folder"
                                                        ? "cursor-pointer"
                                                        : ""
                                                )}
                                                onClick={() =>
                                                    item.item_type === "folder" &&
                                                    navigateFolder(item)
                                                }
                                            >
                                                <span className="text-xl">
                                                    {item.item_type === "folder"
                                                        ? "📁"
                                                        : getFileIcon(item.mime_type)}
                                                </span>
                                                <span className="text-sm font-medium text-neutral-800 hover:text-primary-600">
                                                    {item.name}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="table-cell text-xs text-neutral-500">
                                            {item.item_type === "folder"
                                                ? "—"
                                                : formatFileSize(item.file_size)}
                                        </td>
                                        <td className="table-cell text-xs text-neutral-400">
                                            {format(
                                                new Date(item.created_at),
                                                "dd.MM.yyyy HH:mm"
                                            )}
                                        </td>
                                        <td className="table-cell">
                                            <div className="flex items-center gap-1">
                                                {item.item_type === "file" && (
                                                    <button
                                                        className="btn-ghost btn-xs text-neutral-400 hover:text-neutral-700"
                                                        title="Yuklab olish"
                                                        onClick={() => handleDownload(item)}
                                                    >
                                                        <Download size={14} />
                                                    </button>
                                                )}
                                                <button
                                                    className="btn-ghost btn-xs text-neutral-400 hover:text-neutral-700"
                                                    title="Nomini o'zgartirish"
                                                    onClick={() => {
                                                        setRenameTarget(item);
                                                        setRenameName(item.name);
                                                    }}
                                                >
                                                    <Edit2 size={14} />
                                                </button>
                                                <button
                                                    className="btn-ghost btn-xs text-danger-500 hover:text-danger-700"
                                                    title="O'chirish"
                                                    onClick={() => setDeleteTarget(item)}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Create Folder Modal */}
            <Modal
                open={folderModalOpen}
                onClose={() => setFolderModalOpen(false)}
                title="Yangi papka"
            >
                <div className="space-y-4">
                    <div>
                        <label className="label">Papka nomi</label>
                        <input
                            type="text"
                            className="input"
                            placeholder="Papka nomini kiriting..."
                            value={folderName}
                            onChange={(e) => setFolderName(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && folderName.trim()) {
                                    createFolder.mutate(folderName.trim());
                                }
                            }}
                        />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            className="btn-secondary"
                            onClick={() => setFolderModalOpen(false)}
                        >
                            Bekor qilish
                        </button>
                        <button
                            className="btn-primary"
                            disabled={!folderName.trim() || createFolder.isPending}
                            onClick={() => createFolder.mutate(folderName.trim())}
                        >
                            Yaratish
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Rename Modal */}
            <Modal
                open={!!renameTarget}
                onClose={() => setRenameTarget(null)}
                title="Nomini o'zgartirish"
            >
                <div className="space-y-4">
                    <div>
                        <label className="label">Yangi nom</label>
                        <input
                            type="text"
                            className="input"
                            value={renameName}
                            onChange={(e) => setRenameName(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && renameName.trim() && renameTarget) {
                                    renameItem.mutate({
                                        id: renameTarget.id,
                                        name: renameName.trim(),
                                    });
                                }
                            }}
                        />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            className="btn-secondary"
                            onClick={() => setRenameTarget(null)}
                        >
                            Bekor qilish
                        </button>
                        <button
                            className="btn-primary"
                            disabled={!renameName.trim() || renameItem.isPending}
                            onClick={() =>
                                renameTarget &&
                                renameItem.mutate({
                                    id: renameTarget.id,
                                    name: renameName.trim(),
                                })
                            }
                        >
                            Saqlash
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Delete Confirm */}
            <ConfirmDialog
                open={!!deleteTarget}
                title="O'chirishni tasdiqlang"
                message={`"${deleteTarget?.name}" ni o'chirishni xohlaysizmi?`}
                onConfirm={() => deleteTarget && deleteItem.mutate(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
            />
        </div>
    );
}
