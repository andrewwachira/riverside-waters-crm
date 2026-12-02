"use client";
import DefaultLayout from '@/components/Layouts/DefaultLayout';
import Breadcrumb from '@/components/Breadcrumbs/Breadcrumb';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import toast from 'react-hot-toast';
import useSWR, { useSWRConfig } from 'swr';
import { setGoogleSignIn, removeAdminSlot, addAdminSlot, deleteAdmin } from '@/actions/server';
import { Icon, Panel, initials } from '@/components/ui';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Toggle from '@/components/Settings/Toggle';
import SystemTypes from '@/components/Settings/SystemTypes';
import VisitTeam from '@/components/Settings/VisitTeam';
import GoogleCalendar from '@/components/Settings/GoogleCalendar';
import useColorMode from '@/hooks/useColorMode';

const fetchJson = async (key) => {
  const res = await fetch(key);
  return res.json();
};

const SETTINGS = "/api/system/getSettings";

function Settings() {
  const { mutate } = useSWRConfig();
  const { data: settings, error: settingsError, isLoading: settingsLoading } = useSWR(SETTINGS, fetchJson, { revalidateOnFocus: false });
  const { data: me } = useSWR("/api/userInfo", fetchJson);
  const [colorMode, setColorMode] = useColorMode();
  // The theme is saved in this browser only, so its switch is drawn after the page loads
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [pendingDelete, setPendingDelete] = useState(null); // { id, name } awaiting confirmation
  const [deleting, setDeleting] = useState(false);
  const [slotBusy, setSlotBusy] = useState("");             // "add" | "remove" while saving

  const isRoot = me?.isSuperAdmin === true;
  const admins = settings?.users || [];
  const slots = settings?.system?.adminAccounts;
  const rootOnly = "Only the Root admin can change this.";

  const changeSlots = async (direction) => {
    if (!isRoot) { toast.error(rootOnly); return; }
    if (direction === "remove" && admins.length >= slots) {
      toast.error("Every slot is in use. Delete an admin account first.");
      return;
    }
    setSlotBusy(direction);
    const res = await (direction === "add" ? addAdminSlot() : removeAdminSlot());
    setSlotBusy("");
    if (res.status === 200) {
      mutate(SETTINGS);
      toast.success(direction === "add" ? "Admin slot added" : "Admin slot removed");
    } else {
      toast.error(res.error);
    }
  };

  // Returns false on failure so the switch flips back
  const changeGoogleSignIn = async (enabled) => {
    if (!isRoot) { toast.error(rootOnly); return false; }
    const res = await setGoogleSignIn(enabled);
    if (res.status === 200) {
      toast.success(`Google sign-in ${enabled ? "turned on" : "turned off"}`);
      mutate(SETTINGS);
      return true;
    }
    toast.error(res.error);
    return false;
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    const res = await deleteAdmin(pendingDelete.id);
    setDeleting(false);
    if (res.status === 200) {
      mutate(SETTINGS);
      toast.success(`${pendingDelete.name} has been deleted`);
      setPendingDelete(null);
    } else {
      toast.error(res.error);
    }
  };

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const slotSummary = typeof slots !== "number" ? null
    : admins.length > slots ? `${plural(admins.length, "admin")}, but only ${plural(slots, "slot")}: no new admins can sign up`
    : admins.length === slots ? `All ${plural(slots, "slot")} in use: add one before a new admin signs up`
    : `${admins.length} of ${plural(slots, "slot")} in use`;

  return (
    <DefaultLayout>
      <Breadcrumb pageName="Settings" />
      <ConfirmDialog
        open={!!pendingDelete}
        title={`Delete ${pendingDelete?.name}?`}
        message="Their account is removed permanently and they can no longer sign in. Their past activity and the records they saved stay in the history."
        confirmLabel="Delete admin"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPendingDelete(null)}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Admin accounts */}
        <Panel index={0} icon="users" title="Admin accounts" count={admins.length || undefined}
          subtitle={isRoot ? "People who can sign in to this panel." : `People who can sign in to this panel. ${rootOnly}`}>
          {settingsLoading ? (
            <p className="text-sm text-body">Loading...</p>
          ) : settingsError || settings?.error ? (
            <p className="text-sm text-danger">Couldn&apos;t load the admin accounts.</p>
          ) : (
            <>
              <ul className="divide-y divide-stroke rounded-xl border border-stroke dark:divide-strokedark dark:border-strokedark">
                {admins.map((a) => {
                  const isMe = String(a._id) === String(me?._id);
                  const canDelete = isRoot && !isMe && !a.isSuperAdmin;
                  return (
                    <li key={a._id} className="flex items-center gap-3 px-4 py-3">
                      {a.image ? (
                        <Image src={a.image} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary dark:bg-primary/20">{initials(a.name)}</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-black dark:text-white">
                          {a.name}{isMe && <span className="ml-2 text-xs font-normal text-body">(you)</span>}
                        </p>
                        <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${a.isSuperAdmin ? "bg-primary/10 text-primary dark:bg-primary/20" : "bg-gray-2 text-body dark:bg-meta-4 dark:text-bodydark"}`}>
                          {a.isSuperAdmin ? "Root admin" : "Admin"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link href={`/dashboard/settings/admin-profile/${a._id}`}
                          className="rounded-lg border border-stroke px-3 py-1.5 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">
                          Profile
                        </Link>
                        {canDelete && (
                          <button type="button" onClick={() => setPendingDelete({ id: a._id, name: a.name })}
                            aria-label={`Delete ${a.name}`} title={`Delete ${a.name}`}
                            className="rounded-lg border border-stroke p-1.5 text-rose-600 transition hover:border-rose-300 hover:bg-rose-50 dark:border-strokedark dark:text-rose-400 dark:hover:bg-rose-500/10">
                            <Icon name="trash" className="h-4.5 w-4.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-2 px-4 py-3 dark:bg-meta-4">
                <div>
                  <p className="text-sm font-medium text-black dark:text-white">Admin slots</p>
                  <p className="text-xs text-body dark:text-bodydark">{slotSummary}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => changeSlots("remove")} disabled={!isRoot || !!slotBusy || slots <= 1}
                    aria-label="Remove an admin slot" title="Remove an admin slot"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-stroke bg-white transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-strokedark dark:bg-boxdark">
                    <Icon name="minus" className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-lg font-semibold text-black dark:text-white" aria-live="polite">{slotBusy ? "…" : slots ?? "-"}</span>
                  <button type="button" onClick={() => changeSlots("add")} disabled={!isRoot || !!slotBusy}
                    aria-label="Add an admin slot" title="Add an admin slot"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-stroke bg-white transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-strokedark dark:bg-boxdark">
                    <Icon name="plus" className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </Panel>

        {/* Purification system types */}
        <SystemTypes index={1} />

        {/* People who go on site visits */}
        <VisitTeam index={2} />

        <GoogleCalendar index={2} />

        {/* Sign-in */}
        <Panel index={2} icon="key" title="Sign-in" subtitle={isRoot ? "How admins sign in to this panel." : `How admins sign in to this panel. ${rootOnly}`}>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-stroke px-4 py-3 dark:border-strokedark">
            <div>
              <p className="font-medium text-black dark:text-white">Google sign-in</p>
              <p className="text-sm text-body dark:text-bodydark">Let admins sign in with their Google account as well as their password.</p>
            </div>
            {settings?.system ? (
              <Toggle key={String(settings.system.googleSignIn)} label="Google sign-in"
                initial={settings.system.googleSignIn === true} disabled={!isRoot} onChange={changeGoogleSignIn} />
            ) : (
              <span className="text-sm text-body">{settingsError ? "Unavailable" : "Loading..."}</span>
            )}
          </div>
        </Panel>

        {/* Appearance */}
        <Panel index={3} icon="sun" title="Appearance" subtitle="Saved on this device only.">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-stroke px-4 py-3 dark:border-strokedark">
            <div>
              <p className="font-medium text-black dark:text-white">Dark mode</p>
              <p className="text-sm text-body dark:text-bodydark">Easier on the eyes in low light.</p>
            </div>
            {mounted && (
              <Toggle key={colorMode} label="Dark mode" initial={colorMode === "dark"}
                onChange={(on) => { setColorMode(on ? "dark" : "light"); return true; }} />
            )}
          </div>
        </Panel>
      </div>
    </DefaultLayout>
  );
}

export default Settings;
