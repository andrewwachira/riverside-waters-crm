import DashboardFrame from "@/components/Layouts/DashboardFrame";
import DisplaySettings from "@/components/Layouts/DisplaySettings";

export default function DashboardLayout({ children }) {
  return (
    <>
      <DisplaySettings />
      <DashboardFrame>{children}</DashboardFrame>
    </>
  );
}
