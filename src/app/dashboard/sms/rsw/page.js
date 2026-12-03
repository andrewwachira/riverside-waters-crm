"use client";
import { useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import SendMessage from "@/components/Communications/SendMessage";
import MessageLogs from "@/components/Communications/MessageLogs";
import EmailLogs from "@/components/Communications/EmailLogs";
import Templates from "@/components/Communications/Templates";

const TABS = [
    { id: "send", label: "Send message" },
    { id: "logs", label: "Message log" },
    { id: "emails", label: "Email log" },
    { id: "templates", label: "Templates" },
];

// Riverside Water communications: send SMS, see every message sent, manage templates
function RSW() {
    // The tab is in the address, so other pages can link to it and the Back button returns to it
    const params = useSearchParams();
    const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "send";
    const setTab = (id) => window.history.replaceState(null, "", id === "send" ? "/dashboard/sms/rsw" : `/dashboard/sms/rsw?tab=${id}`);
    const [logsVersion, setLogsVersion] = useState(0); // bumps after a send so the log reloads
    const [templatesVersion, setTemplatesVersion] = useState(0); // bumps after a template change

    return (
        <>
            <Breadcrumb pageName="Communications" href="/dashboard/sms" additonalRoute="Riverside Water" hideTitle />
            <div className="mb-6 flex flex-wrap items-center gap-4">
                <Image width={90} height={90} src={"/images/riverside-water-logo.png"} alt="Riverside Water logo" />
                <div>
                    <h1 className="text-2xl font-bold text-black dark:text-white">Riverside Water communications</h1>
                    <p className="text-sm">Text clients, review every message sent (including automatic filter reminders) and manage message templates.</p>
                </div>
            </div>

            <div role="tablist" className="mb-6 flex flex-wrap gap-2 border-b border-stroke dark:border-strokedark">
                {TABS.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => setTab(t.id)}
                        className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium ${tab === t.id ? "border-primary text-primary" : "border-transparent hover:text-primary"}`}>
                        {t.label}
                    </button>
                ))}
            </div>

            {/* Send stays mounted so switching tabs doesn't lose a half-written message */}
            <div className={tab === "send" ? "" : "hidden"}>
                <SendMessage onSent={() => setLogsVersion((v) => v + 1)} templatesVersion={templatesVersion} />
            </div>
            {tab === "logs" && <MessageLogs refreshKey={logsVersion} initialStatus={params.get("status") === "Failed" ? "Failed" : ""} />}
            {tab === "emails" && <EmailLogs />}
            {tab === "templates" && <Templates onChange={() => setTemplatesVersion((v) => v + 1)} />}
            <div className="h-[20vh]"></div>
        </>
    );
}

export default RSW;
