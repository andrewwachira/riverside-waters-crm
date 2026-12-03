import Image from "next/image";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import DentalMessages from "@/components/Communications/DentalMessages";

// Riverside Dental communications: text a patient, and every dental text sent
export default function RSD({ searchParams }) {
  return (
    <>
      <Breadcrumb pageName="Communications" href="/dashboard/sms" additonalRoute="Riverside Dental" hideTitle />
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <span className="rounded-xl border border-stroke bg-white p-2 dark:border-strokedark">
          <Image src="/images/rsd.jpg" alt="Riverside Dental Suite" width={390} height={180} className="h-16 w-auto" priority />
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-2xl font-bold text-black dark:text-white">Riverside Dental communications</h1>
          <p className="text-sm">Text a patient and see every dental message sent. Patients are not saved as Riverside Water clients.</p>
        </div>
      </div>
      <DentalMessages status={searchParams?.status === "Failed" ? "Failed" : ""} />
    </>
  );
}
