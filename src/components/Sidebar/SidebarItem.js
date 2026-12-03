import Link from "next/link";

// `collapsed`: only the icon shows on desktop, so the name becomes a tooltip
export default function SidebarItem({ item, active, collapsed, onChoose }) {
  const choose = (e) => {
    // Opening in a new tab or window leaves this page where it is
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    onChoose(item.route);
  };
  return (
    <li>
      <Link
        href={item.route}
        onClick={choose}
        aria-label={item.label}
        aria-current={active ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        className={`sidebar-item flex h-10 items-center gap-2.5 rounded-lg px-4 font-medium text-bodydark1 transition-colors duration-100 hover:bg-graydark focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-meta-4 ${active ? "bg-graydark dark:bg-meta-4" : ""}`}
      >
        <span className="flex w-5.5 shrink-0 justify-center">{item.icon}</span>
        <span className="sidebar-label">{item.label}</span>
      </Link>
    </li>
  );
}
