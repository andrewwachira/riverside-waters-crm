"use client";
import { useCallback, useState } from "react";
import Calendar from "@/components/Calender";
import MonthReminders from "@/components/Scheduler/MonthReminders";
import PastDueCatchUp from "@/components/Scheduler/PastDueCatchUp";

// Scheduler page: the calendar, the reminder table for the month it shows, and the
// one-off past-due catch-up
function SchedulerView() {
    const [shown, setShown] = useState(() => ({ month: new Date().getMonth(), year: new Date().getFullYear() }));
    const [refreshKey, setRefreshKey] = useState(0);
    const onMonthChange = useCallback((month, year) => setShown({ month, year }), []);

    return (
        <>
            <Calendar onMonthChange={onMonthChange} />
            <MonthReminders month={shown.month} year={shown.year} refreshKey={refreshKey} />
            <PastDueCatchUp onSent={() => setRefreshKey((k) => k + 1)} />
            <div className="h-[20vh]"></div>
        </>
    );
}

export default SchedulerView;
