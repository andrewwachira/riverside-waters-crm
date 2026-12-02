"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui";

// A calm confirmation dialog: title, message, a danger (or primary) confirm button and Cancel.
// Escape or a click on the backdrop cancels. Focus starts on Cancel, so Enter never confirms by accident.
// Rendered into <body>: inside an animated panel (CSS transform) "fixed" would be confined to the panel.
export default function ConfirmDialog({ open, title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "danger", busy = false, onConfirm, onCancel }) {
    const cancelRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        cancelRef.current?.focus();
        const onKey = (e) => { if (e.key === "Escape") onCancel?.(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onCancel]);

    if (!open || typeof document === "undefined") return null;
    const confirmStyle = tone === "danger" ? "bg-rose-600 hover:bg-rose-700" : "bg-primary hover:bg-opacity-90";

    return createPortal(
        <div className="fixed inset-0 z-999999 flex items-center justify-center bg-black/50 px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel?.(); }}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message"
                className="motion-safe:animate-fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-boxdark">
                <div className="flex items-start gap-4">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone === "danger" ? "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400" : "bg-primary/10 text-primary"}`}>
                        <Icon name="alert" />
                    </span>
                    <div>
                        <h2 id="confirm-title" className="text-lg font-semibold text-black dark:text-white">{title}</h2>
                        <p id="confirm-message" className="mt-1 text-sm text-body dark:text-bodydark">{message}</p>
                    </div>
                </div>
                <div className="mt-6 flex justify-end gap-3">
                    <button ref={cancelRef} type="button" onClick={onCancel}
                        className="rounded-xl border border-stroke px-4 py-2.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">{cancelLabel}</button>
                    <button type="button" onClick={onConfirm} disabled={busy}
                        className={`rounded-xl px-4 py-2.5 text-sm font-medium text-white transition disabled:opacity-60 ${confirmStyle}`}>{busy ? "Working..." : confirmLabel}</button>
                </div>
            </div>
        </div>,
        document.body
    );
}
