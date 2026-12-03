"use client";
import { useRef, useState } from "react";
import toast from "react-hot-toast";
import { sendDentalMessage } from "@/actions/communications";
import { Icon, Panel } from "@/components/ui";
import { MAX_MESSAGE_LENGTH, smsParts } from "@/lib/utils/messageTemplates";
import { normalizeKenyanPhone } from "@/lib/utils/phone";
import MessageLogs from "./MessageLogs";

const label = "mb-2 block text-sm font-medium text-black dark:text-white";
const input = (bad) => `w-full rounded-xl border bg-white px-4 py-3 text-black outline-none transition placeholder:text-body/60 focus:ring-2 dark:bg-form-input dark:text-white ${bad
  ? "border-rose-500 focus:ring-rose-500/20" : "border-stroke focus:border-primary focus:ring-primary/20 dark:border-strokedark"}`;
const EMPTY = { phoneNumber: "", name: "", message: "" };

// Riverside Dental: a text to one patient, with the log of every dental text under it
export default function DentalMessages({ status }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [version, setVersion] = useState(0); // reloads the log after a send
  const busy = useRef(false);                // a double click arrives before the button is drawn disabled

  const change = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((x) => ({ ...x, [field]: undefined, send: undefined }));
  };
  const length = [...form.message].length, parts = smsParts(form.message);

  const send = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    const found = {};
    if (!normalizeKenyanPhone(form.phoneNumber)) found.phoneNumber = "Enter a valid Kenyan mobile number, e.g. 0712 345 678";
    if (!form.message.trim()) found.message = "Write the message";
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(found.phoneNumber ? "dental-phone" : "dental-message")?.focus();
      return;
    }
    busy.current = true;
    setSending(true);
    const res = await sendDentalMessage(form).catch(() => ({ error: "The connection was lost. Check the log below before sending again: the text may have gone out." }));
    busy.current = false;
    setSending(false);
    setVersion((v) => v + 1);
    if (res.error) { setErrors({ send: res.error }); return; } // what was typed stays, to correct and send again
    toast.success(`Text sent to ${form.name.trim() || form.phoneNumber}`);
    setForm(EMPTY);
  };

  return (
    <div className="space-y-6">
      <Panel icon="send" title="Text a patient">
        <form onSubmit={send} noValidate className="max-w-2xl space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="dental-phone" className={label}>Patient&apos;s phone number</label>
              <input id="dental-phone" type="tel" inputMode="tel" autoComplete="off" placeholder="0712 345 678" value={form.phoneNumber} onChange={change("phoneNumber")}
                aria-invalid={!!errors.phoneNumber} aria-describedby={errors.phoneNumber ? "dental-phone-error" : undefined} className={input(errors.phoneNumber)} />
              {errors.phoneNumber && <p id="dental-phone-error" className="mt-1.5 text-sm text-rose-600 dark:text-rose-400">{errors.phoneNumber}</p>}
            </div>
            <div>
              <label htmlFor="dental-name" className={label}>Name <span className="font-normal text-body dark:text-bodydark">(optional, for the log)</span></label>
              <input id="dental-name" type="text" autoComplete="off" maxLength={80} value={form.name} onChange={change("name")} className={input()} />
            </div>
          </div>
          <div>
            <label htmlFor="dental-message" className={label}>Message</label>
            <textarea id="dental-message" rows={5} maxLength={MAX_MESSAGE_LENGTH} value={form.message} onChange={change("message")}
              aria-invalid={!!errors.message} aria-describedby={errors.message ? "dental-message-error" : "dental-message-size"} className={input(errors.message)} />
            <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-sm">
              <span id="dental-message-error" className="text-rose-600 dark:text-rose-400">{errors.message}</span>
              <span id="dental-message-size" className="ml-auto text-xs">{length} characters, {parts} SMS part{parts === 1 ? "" : "s"}</span>
            </div>
          </div>
          {errors.send && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <Icon name="alert" className="h-5 w-5 shrink-0" /><span className="min-w-0 break-words">Not sent: {errors.send}</span>
            </p>
          )}
          <button type="submit" disabled={sending} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 font-medium text-white transition hover:bg-opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60 sm:w-auto">
            <Icon name="send" className="h-4 w-4" />{sending ? "Sending..." : "Send text"}
          </button>
        </form>
      </Panel>
      <div id="log" className="scroll-mt-28"><MessageLogs organisation="rsd" initialStatus={status} refreshKey={version} /></div>
    </div>
  );
}
