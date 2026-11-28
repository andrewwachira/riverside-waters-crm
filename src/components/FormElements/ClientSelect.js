"use client";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Popover } from "radix-ui";
import { matchesSearchWord } from "@/lib/utils/phone";

/**
 * Searchable client picker styled after the shadcn/ui Combobox
 * (Popover + search input + filtered list).
 *
 * Props:
 *  - clients:   array of { _id, firstName, lastName, phoneNumber, residence }
 *  - value:     the selected client object (or "" / null)
 *  - onChange:  called with the chosen client object
 *  - loading:   show a loading row instead of the list
 *  - error:     draw the trigger in the error state
 *  - placeholder
 */
function ClientSelect({ clients = [], value, onChange, loading = false, error = false, placeholder = "Select client..." }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [activeIndex, setActiveIndex] = useState(0);
    const listRef = useRef(null);
    const contentId = useId();

    const fullName = (c) => `${c.firstName ?? ""} ${c.lastName ?? ""}`.replace(/\s+/g, " ").trim();

    // Match on name, phone number or residence; every word typed must match
    const filtered = useMemo(() => {
        const list = Array.isArray(clients) ? clients : [];
        const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.length) return list;
        return list.filter((c) => {
            const haystack = `${fullName(c)} ${c.phoneNumber ?? ""} ${c.residence ?? ""}`.toLowerCase();
            return terms.every((t) => matchesSearchWord(haystack, t)); // "07..." also finds "2547..."
        });
    }, [clients, query]);

    // Reset the search each time the popover opens, and highlight the selected client
    useEffect(() => {
        if (open) {
            setQuery("");
            const selectedIndex = Array.isArray(clients) ? clients.findIndex((c) => c._id === value?._id) : -1;
            setActiveIndex(selectedIndex > -1 ? selectedIndex : 0);
        }
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    // Keep the highlighted row in view while using the arrow keys
    // (scrolls the list itself, after the popover has been positioned)
    useEffect(() => {
        if (!open) return;
        const frame = requestAnimationFrame(() => {
            const list = listRef.current;
            const el = list?.querySelector(`[data-index="${activeIndex}"]`);
            if (!list || !el) return;
            if (el.offsetTop < list.scrollTop) {
                list.scrollTop = el.offsetTop;
            } else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
                list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
            }
        });
        return () => cancelAnimationFrame(frame);
    }, [activeIndex, open]);

    const select = (client) => {
        onChange?.(client);
        setOpen(false);
    };

    const onKeyDown = (e) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => Math.max(i - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault(); // don't submit the surrounding form
            if (filtered[activeIndex]) select(filtered[activeIndex]);
        }
    };

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={contentId}
                    className={`flex h-12 w-full items-center justify-between rounded-md border bg-white px-4 text-left text-sm shadow-sm outline-none transition
                        hover:bg-gray-2 focus-visible:ring-2 focus-visible:ring-primary/40 dark:bg-form-input dark:hover:bg-meta-4
                        ${error ? "border-rose-500" : "border-stroke dark:border-form-strokedark"}`}
                >
                    <span className={`truncate ${value ? "text-black dark:text-white" : "text-body dark:text-bodydark"}`}>
                        {value ? fullName(value) : placeholder}
                    </span>
                    {/* chevrons-up-down */}
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-2 shrink-0 opacity-50">
                        <path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" />
                    </svg>
                </button>
            </Popover.Trigger>

            <Popover.Portal>
                <Popover.Content
                    id={contentId}
                    align="start"
                    sideOffset={6}
                    className="z-[99999] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-md border border-stroke bg-white p-0 text-black shadow-md
                        dark:border-strokedark dark:bg-boxdark dark:text-white"
                >
                    {/* search */}
                    <div className="flex items-center border-b border-stroke px-3 dark:border-strokedark">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2 shrink-0 opacity-50">
                            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
                        </svg>
                        <input
                            autoFocus
                            value={query}
                            onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
                            onKeyDown={onKeyDown}
                            placeholder="Search by name, phone or residence..."
                            className="flex h-11 w-full bg-transparent py-3 text-sm outline-none placeholder:text-body dark:placeholder:text-bodydark"
                        />
                    </div>

                    {/* options */}
                    <div ref={listRef} role="listbox" className="relative max-h-[300px] overflow-y-auto overflow-x-hidden p-1">
                        {loading ? (
                            <div className="py-6 text-center text-sm text-body dark:text-bodydark">Loading clients...</div>
                        ) : filtered.length === 0 ? (
                            <div className="py-6 text-center text-sm text-body dark:text-bodydark">No client found.</div>
                        ) : (
                            filtered.map((client, index) => {
                                const isSelected = value?._id === client._id;
                                return (
                                    <div
                                        key={client._id}
                                        data-index={index}
                                        role="option"
                                        aria-selected={isSelected}
                                        onMouseEnter={() => setActiveIndex(index)}
                                        onClick={() => select(client)}
                                        className={`relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none
                                            ${index === activeIndex ? "bg-gray-2 dark:bg-meta-4" : ""}`}
                                    >
                                        {/* check */}
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${isSelected ? "opacity-100" : "opacity-0"}`}>
                                            <path d="M20 6 9 17l-5-5" />
                                        </svg>
                                        <div className="min-w-0">
                                            <div className="truncate">{fullName(client)}</div>
                                            {(client.phoneNumber || client.residence) && (
                                                <div className="truncate text-xs text-body dark:text-bodydark">
                                                    {[client.phoneNumber, client.residence].filter(Boolean).join(" · ")}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}

export default ClientSelect;
