"use client";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import PurificationSystemForm from "@/components/PurificationSystems/PurificationSystemForm";

export default function EditPurificationSystem({ params }) {
    return (
        <>
            <Breadcrumb pageName="clients" additonalRoute="edit-system" />
            <PurificationSystemForm clientId={params.id} systemId={params.systemId} />
            <div className="h-[20vh]" />
        </>
    );
}
