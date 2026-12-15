import { redirect } from "next/navigation";
import { currentTechnician } from "@/lib/technicians/session";
import TeamSignIn from "@/components/Team/TeamSignIn";

export const dynamic = "force-dynamic";
export const metadata = { title: "Team sign-in · Riverside Water" };

export default async function Page() {
    if (await currentTechnician()) redirect("/team");
    return <TeamSignIn />;
}
