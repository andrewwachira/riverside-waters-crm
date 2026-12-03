"use client";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import PurificationSystemForm from "@/components/PurificationSystems/PurificationSystemForm";

export default function NewPurificationSystem({ params }) {
    return (
        <>
            <Breadcrumb pageName="clients" additonalRoute="add-system" />
            <PurificationSystemForm clientId={params.id} />
            <div className="h-[20vh]" />
        </>
    );
}
