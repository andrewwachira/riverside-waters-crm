"use client";
import DefaultLayout from "@/components/Layouts/DefaultLayout";
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import PurificationSystemForm from "@/components/PurificationSystems/PurificationSystemForm";

export default function NewPurificationSystem({ params }) {
    return (
        <DefaultLayout>
            <Breadcrumb pageName="clients" additonalRoute="add-system" />
            <PurificationSystemForm clientId={params.id} />
            <div className="h-[20vh]" />
        </DefaultLayout>
    );
}
