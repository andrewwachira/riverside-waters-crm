"use client";
import DefaultLayout from "@/components/Layouts/DefaultLayout";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import PurificationSystemForm from "@/components/PurificationSystems/PurificationSystemForm";

export default function EditPurificationSystem({ params }) {
    return (
        <DefaultLayout>
            <Breadcrumb pageName="clients" additonalRoute="edit-system" />
            <PurificationSystemForm clientId={params.id} systemId={params.systemId} />
            <div className="h-[20vh]" />
        </DefaultLayout>
    );
}
