"use client"
import { useEffect, useState } from 'react'
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import DefaultLayout from '@/components/Layouts/DefaultLayout'
import Breadcrumb from '@/components/Breadcrumbs/Breadcrumb'
import { editClientData } from '@/actions/server';
import { validateKenyanPhone } from '@/lib/utils/phone';
import { Icon, Panel } from '@/components/ui';
import { Field, inputClass } from '@/components/PurificationSystems/SystemFields';

// The client's own details: name, primary phone (reminders go there) and secondary contact.
// Location and installation date belong to each purification system and are edited there.
function EditClientInfo({ params }) {
  const router = useRouter();
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/clients/${params.id}/clientInfo`).then((r) => r.json()).catch(() => null);
      if (res?.status === 200) {
        setForm({
          firstName: res.client.firstName || "",
          lastName: res.client.lastName || "",
          phoneNumber: res.client.phoneNumber || "",
          // The API returns the raw client record, where the contact lives under contactPerson
          contactName: res.client.contactPerson?.name ?? "",
          contactCell: res.client.contactPerson?.phoneNumber ?? "",
        });
      } else {
        setLoadError(res?.error || "Could not load this client's details.");
      }
    })();
  }, [params.id]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const back = `/dashboard/clients/${params.id}`;

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!form.firstName.trim() || !form.lastName.trim()) { toast.error("Enter the client's first and last name"); return; }
    const phone = validateKenyanPhone(form.phoneNumber);
    if (phone !== true) { toast.error(phone); return; }
    if (form.contactCell.trim() && validateKenyanPhone(form.contactCell) !== true) { toast.error("Enter a valid Kenyan mobile number for the secondary contact, or leave it blank"); return; }
    setSaving(true);
    const res = await editClientData({ clientId: params.id, ...form });
    setSaving(false);
    if (res.status === 200) {
      toast.success("Client details updated");
      router.push(back);
      router.refresh();
    } else {
      toast.error(res.error || "Could not save the client's details");
    }
  };

  return (
    <DefaultLayout>
      <Breadcrumb pageName="clients" additonalRoute="edit-client-info" />
      <Panel icon="user" title="Edit client details"
        subtitle="Location and installation date belong to each purification system: edit them on the client's page.">
        {loadError ? (
          <p className="text-sm text-danger">{loadError}</p>
        ) : !form ? (
          <p className="text-sm text-body">Loading...</p>
        ) : (
          <form onSubmit={submit} className="max-w-2xl space-y-5" noValidate>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="First name" htmlFor="firstName" required>
                <input id="firstName" value={form.firstName} onChange={set("firstName")} className={inputClass} />
              </Field>
              <Field label="Last name" htmlFor="lastName" required>
                <input id="lastName" value={form.lastName} onChange={set("lastName")} className={inputClass} />
              </Field>
            </div>
            <Field label="Phone number (primary contact)" htmlFor="phoneNumber" required hint="Filter reminders go to this number unless a system has another onsite contact.">
              <input id="phoneNumber" type="tel" value={form.phoneNumber} onChange={set("phoneNumber")} placeholder="0720 123 123" className={inputClass} />
            </Field>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="Secondary contact name" htmlFor="contactName" hint="Another way to reach the client (optional)">
                <input id="contactName" value={form.contactName} onChange={set("contactName")} className={inputClass} />
              </Field>
              <Field label="Secondary contact phone" htmlFor="contactCell">
                <input id="contactCell" type="tel" value={form.contactCell} onChange={set("contactCell")} placeholder="0720 123 123 (optional)" className={inputClass} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button type="submit" disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-opacity-90 disabled:opacity-60">
                <Icon name="check" className="h-4.5 w-4.5" />{saving ? "Saving..." : "Save changes"}
              </button>
              <Link href={back} className="rounded-xl border border-stroke px-5 py-2.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">Cancel</Link>
            </div>
          </form>
        )}
      </Panel>
      <div className="h-[20vh]" />
    </DefaultLayout>
  )
}

export default EditClientInfo
