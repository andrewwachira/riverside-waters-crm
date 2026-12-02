"use client";
import { useEffect, useRef } from "react";

/**
 * A form on the Forms page opened from a link such as
 * /dashboard/forms?form=filters&client=<id>&system=<id>&date=2026-12-10 (a finished site visit).
 * Calls open() when the link is for this form. Returns a ref holding { client, system, date }, or null.
 */
export default function useFormLink(form, open) {
    const link = useRef(null);
    const opener = useRef(open);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get("form") !== form || !params.get("client")) return;
        link.current = { client: params.get("client"), system: params.get("system"), date: params.get("date") };
        opener.current();
    }, [form]);
    return link;
}
