// The team's account pages (sign in, join) in the admins' look, with the team's own heading.
import AuthShell from "@/components/Accounts/AuthShell";

const HIGHLIGHTS = [
    { icon: "calendar", text: "Your visits for today, the week and the month" },
    { icon: "map", text: "Each client's address, with directions and who to call" },
    { icon: "clipboard", text: "The office's notes for every visit" },
];

export default function TeamShell(props) {
    return <AuthShell heading="Visit team" highlights={HIGHLIGHTS} {...props} />;
}
