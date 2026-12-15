// The visit team pages: their own visits only, made for phones. Kept outside /dashboard, so none of the
// admin pages, menus or sessions are involved (see lib/technicians/session.js).
export const metadata = {
    title: "Riverside Water · My visits",
    description: "Site visits for the Riverside Water team",
    robots: { index: false, follow: false },
};

export const viewport = { themeColor: "#3C50E0", width: "device-width", initialScale: 1 };

export default function TeamLayout({ children }) {
    return <div className="min-h-dvh bg-whiten text-body">{children}</div>;
}
