"use client";
// A dropdown with a search box at the top (shadcn's combobox look), built on Radix Popover.
// Keyboard: type to filter, arrow keys to move, Enter to choose, Escape to close.
// With allowNew, a typed value that isn't in the list can be chosen as it is ("Use “Kiambu Road”").
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Popover } from "radix-ui";

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * value:     the chosen option's value ("" for none)
 * options:   [string] or [{ value, label, hint? }]
 * onChange:  (value) => void
 * allowNew:  a typed value can be used even if it isn't an option
 */
export default function Combobox({ id, value, options = [], onChange, placeholder = "Choose...", searchPlaceholder = "Search...", empty = "Nothing found.", allowNew = false, newLabel = (t) => `Use “${t}”`, disabled = false, className = "", "aria-label": ariaLabel }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);
    const listRef = useRef(null);
    const listId = useId();

    const items = useMemo(() => options.map((o) => (typeof o === "string" ? { value: o, label: o } : o)), [options]);
    const chosen = items.find((o) => o.value === value);
    const shown = useMemo(() => {
        const q = norm(query);
        if (!q) return items;
        const words = q.split(" ");
        const hits = items.filter((o) => words.every((w) => norm(o.label).includes(w)));
        // Options that start with what was typed come first
        return hits.sort((a, b) => (norm(b.label).startsWith(q) - norm(a.label).startsWith(q)));
    }, [items, query]);
    const typed = query.trim();
    const canAdd = allowNew && typed && !items.some((o) => norm(o.label) === norm(typed));
    const rows = canAdd ? [...shown, { value: typed, label: newLabel(typed), isNew: true }] : shown;

    useEffect(() => { if (open) { setQuery(""); setActive(Math.max(0, items.findIndex((o) => o.value === value))); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { setActive(0); }, [query]);
    useEffect(() => { listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active, open]);

    const choose = (row) => { onChange(row.value); setOpen(false); };
    const onKeyDown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(rows.length - 1, i + 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
        else if (e.key === "Enter") { e.preventDefault(); if (rows[active]) choose(rows[active]); }
    };

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild disabled={disabled}>
                <button id={id} type="button" role="combobox" aria-expanded={open} aria-controls={listId} aria-label={ariaLabel}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border border-stroke bg-transparent px-4 py-2.5 text-left text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-gray-2 dark:border-strokedark dark:bg-form-input dark:disabled:bg-meta-4 ${className}`}>
                    <span className={`truncate ${value ? "text-black dark:text-white" : "text-body dark:text-bodydark"}`}>{chosen?.label ?? (value || placeholder)}</span>
                    <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-body opacity-60 dark:text-bodydark">
                        <path fillRule="evenodd" d="M10 3a.75.75 0 0 1 .55.24l3.25 3.5a.75.75 0 1 1-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 0 1-1.1-1.02l3.25-3.5A.75.75 0 0 1 10 3Zm-3.76 9.2a.75.75 0 0 1 1.06.04l2.7 2.908 2.7-2.908a.75.75 0 1 1 1.1 1.02l-3.25 3.5a.75.75 0 0 1-1.1 0l-3.25-3.5a.75.75 0 0 1 .04-1.06Z" clipRule="evenodd" />
                    </svg>
                </button>
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Content align="start" sideOffset={6} collisionPadding={12} onOpenAutoFocus={(e) => {
                        e.preventDefault();
                        const box = e.currentTarget;
                        box.querySelector("input")?.focus();
                        // Open at the chosen option, not the top of a long list
                        requestAnimationFrame(() => box.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "center" }));
                    }}
                    className="z-999999 w-[var(--radix-popover-trigger-width)] min-w-[14rem] overflow-hidden rounded-xl border border-stroke bg-white shadow-lg outline-none dark:border-strokedark dark:bg-boxdark">
                    <div className="flex items-center gap-2 border-b border-stroke px-3 dark:border-strokedark">
                        <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-body opacity-60 dark:text-bodydark">
                            <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z" clipRule="evenodd" />
                        </svg>
                        <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} placeholder={searchPlaceholder} autoComplete="off"
                            role="searchbox" aria-controls={listId} aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
                            className="h-10 w-full bg-transparent text-sm text-black outline-none placeholder:text-body dark:text-white dark:placeholder:text-bodydark" />
                    </div>
                    <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
                        {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-body dark:text-bodydark">{empty}</li>}
                        {rows.map((row, i) => (
                            <li key={`${row.isNew ? "new:" : ""}${row.value}`} id={`${listId}-${i}`} data-index={i} role="option" aria-selected={row.value === value && !row.isNew}
                                onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(row)}
                                className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm ${i === active ? "bg-gray-2 dark:bg-meta-4" : ""} ${row.isNew ? "text-primary" : "text-black dark:text-white"}`}>
                                <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 shrink-0 text-primary ${row.value === value && !row.isNew ? "" : "invisible"}`}>
                                    <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clipRule="evenodd" />
                                </svg>
                                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                                {row.hint && <span className="shrink-0 text-xs text-body dark:text-bodydark">{row.hint}</span>}
                            </li>
                        ))}
                    </ul>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}
