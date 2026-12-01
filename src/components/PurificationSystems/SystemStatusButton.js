"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { setPurificationSystemActive } from "@/actions/purificationSystems";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui";

// Deactivate (removed or replaced) or reactivate one purification system, after a confirmation.
export default function SystemStatusButton({ systemId, label, active }) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    const confirm = async () => {
        setBusy(true);
        const res = await setPurificationSystemActive({ systemId, active: !active });
        setBusy(false);
        if (res.status === 200) {
            toast.success(active ? `${label} deactivated` : `${label} reactivated`);
            setOpen(false);
            router.refresh();
        } else {
            toast.error(res.error || "Something went wrong");
        }
    };

    return (
        <>
            <button type="button" onClick={() => setOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">
                <Icon name="power" className="h-4 w-4" />{active ? "Deactivate" : "Reactivate"}
            </button>
            <ConfirmDialog
                open={open}
                tone={active ? "danger" : "primary"}
                title={active ? `Deactivate ${label}?` : `Reactivate ${label}?`}
                message={active
                    ? "Use this when the system has been removed or replaced. Its filter history and tests are kept, and no more reminders are sent for it."
                    : "Reminders for this system's filters will start again from its latest filter round."}
                confirmLabel={active ? "Deactivate" : "Reactivate"}
                busy={busy}
                onConfirm={confirm}
                onCancel={() => !busy && setOpen(false)}
            />
        </>
    );
}
