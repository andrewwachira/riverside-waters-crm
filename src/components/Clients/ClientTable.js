"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, initials } from "@/components/ui";

const fmt = (d) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }) : "-";

// Shimmering placeholder rows while the list loads
export function ClientTableSkeleton({ rows = 8 }) {
  return (
    <div className="overflow-hidden rounded-xl border border-stroke dark:border-strokedark">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-stroke px-4 py-3.5 last:border-0 dark:border-strokedark">
          <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full bg-gray-2 dark:bg-meta-4"><div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/60 to-transparent motion-safe:animate-shimmer dark:via-white/10" /></div>
          <div className="flex-1 space-y-2">
            <div className="relative h-3.5 w-40 overflow-hidden rounded bg-gray-2 dark:bg-meta-4"><div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/60 to-transparent motion-safe:animate-shimmer dark:via-white/10" /></div>
            <div className="relative h-3 w-24 overflow-hidden rounded bg-gray-2 dark:bg-meta-4"><div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/60 to-transparent motion-safe:animate-shimmer dark:via-white/10" /></div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Clients as a table; the whole row opens the client's page
export default function ClientTable({ clients, showInstalled = true }) {
  const router = useRouter();
  return (
    <>
    {/* Phones: compact cards instead of a sideways-scrolling table */}
    <ul className="divide-y divide-stroke overflow-hidden rounded-xl border border-stroke dark:divide-strokedark dark:border-strokedark md:hidden">
      {clients.map((c) => {
        const name = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim();
        return (
          <li key={c._id}>
            <Link href={`/dashboard/clients/${c._id}`} className="flex items-center gap-3 px-4 py-3 transition-colors active:bg-primary/5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(name)}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-medium text-black dark:text-white">{name || "Unnamed client"}</span>
                  {c.isActive === false && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">Inactive</span>}
                </span>
                <span className="block truncate text-xs text-body dark:text-bodydark">{[c.phoneNumber, c.residence].filter(Boolean).join(" - ")}</span>
                {showInstalled && <span className="block text-xs text-body dark:text-bodydark">Installed {fmt(c.dateOfInstallation)}</span>}
              </span>
              <Icon name="arrow" className="h-4 w-4 shrink-0 text-body dark:text-bodydark" />
            </Link>
          </li>
        );
      })}
    </ul>
    <div className="hidden overflow-x-auto rounded-xl border border-stroke dark:border-strokedark md:block">
      <table className="w-full min-w-[760px] table-auto text-left text-sm">
        <thead>
          <tr className="bg-gray-2 text-xs uppercase tracking-wide text-body dark:bg-meta-4 dark:text-bodydark">
            <th className="px-4 py-3 font-semibold">Client</th>
            <th className="px-4 py-3 font-semibold">Phone</th>
            <th className="px-4 py-3 font-semibold">Residence</th>
            <th className="px-4 py-3 font-semibold">Contact person</th>
            {showInstalled && <th className="px-4 py-3 font-semibold">Installed</th>}
            <th className="w-10 px-4 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stroke dark:divide-strokedark">
          {clients.map((c, i) => {
            const name = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim();
            const href = `/dashboard/clients/${c._id}`;
            return (
              <tr key={c._id} onClick={() => router.push(href)} style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}
                className="group cursor-pointer transition-colors duration-150 hover:bg-primary/5 motion-safe:animate-fade-up dark:hover:bg-meta-4/40">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(name)}</span>
                    <span className="min-w-0">
                      <Link href={href} onClick={(e) => e.stopPropagation()} className="block truncate font-medium text-black transition group-hover:text-primary dark:text-white">{name || "Unnamed client"}</Link>
                      {c.isActive === false && <span className="mt-0.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">Inactive</span>}
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{c.phoneNumber}</td>
                <td className="px-4 py-3">{c.residence || <span className="text-body">-</span>}</td>
                <td className="px-4 py-3">
                  {c.contactPerson?.name
                    ? <><span className="block text-black dark:text-white">{c.contactPerson.name}</span>{c.contactPerson.phoneNumber && <span className="block text-xs text-body dark:text-bodydark">{c.contactPerson.phoneNumber}</span>}</>
                    : <span className="text-body dark:text-bodydark">-</span>}
                </td>
                {showInstalled && <td className="whitespace-nowrap px-4 py-3">{fmt(c.dateOfInstallation)}</td>}
                <td className="px-4 py-3 text-body dark:text-bodydark">
                  <Icon name="arrow" className="h-4 w-4 transition motion-safe:group-hover:translate-x-0.5 group-hover:text-primary" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
