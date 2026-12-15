import { redirect } from "next/navigation";
import { currentTechnician } from "@/lib/technicians/session";
import TeamJoin from "@/components/Team/TeamJoin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join the visit team · Riverside Water" };

export default async function Page() {
    if (await currentTechnician()) redirect("/team");
    return <TeamJoin />;
}
