import { redirect } from "next/navigation";
import { getMyVisits } from "@/actions/team";
import TeamSchedule from "@/components/Team/TeamSchedule";

export const dynamic = "force-dynamic";

export default async function Page() {
    const data = await getMyVisits();
    if (data.status === 401) redirect("/team/sign-in");
    return <TeamSchedule data={data} />;
}
