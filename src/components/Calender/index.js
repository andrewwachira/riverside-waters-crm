"use client"
import Breadcrumb from "../Breadcrumbs/Breadcrumb";
import {useState,useEffect,useMemo} from "react";
import Link from "next/link";
// import { getScheduleData } from "@/actions/server";
import { getDateDiff } from "@/lib/utils";
import useColorMode from "@/hooks/useColorMode";
import useSWR from "swr";

const FILTER_DATES = [
  ["u3_ChangeDate", "Ultra 3 filters"],
  ["ro_ChangeDate", "Reverse Osmosis"],
  ["pc_ChangeDate", "Post Carbon"],
  ["rc_ChangeDate", "Remineralizing Cartilage"],
];

async function fetchSchedule(key) {
  const res = await fetch(key);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.status !== 200) throw new Error(body.message || "Could not load the calendar. Please refresh the page.");
  return body.payload;
}

// onMonthChange(month, year) tells the Scheduler page which month is shown (month: 0-11)
const Calendar = ({ onMonthChange }) => {
  const [colorMode, setColorMode] = useColorMode();
  const [month,setMonth] = useState(new Date().getMonth());
  const [year,setYear] = useState(new Date().getFullYear());
  const monthsArray = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const currentYear = new Date().getFullYear();
  // const currentDay = new Date().getDay();
  const currentDate = new Date().getDate();
  const currentMonth = new Date().getMonth();
  // Rebuilt whenever the month changes (it used to be built once, so other months kept the first month's layout)
  const weeks = useMemo(() => generateCalendar(), [month, year]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onMonthChange?.(month, year); }, [month, year]); // eslint-disable-line react-hooks/exhaustive-deps

  // Previous/Next wrap across years instead of going to month -1 or 12
  const prevMonth = () => { if (month === 0) { setMonth(11); setYear(y => y - 1); } else setMonth(m => m - 1); };
  const nextMonth = () => { if (month === 11) { setMonth(0); setYear(y => y + 1); } else setMonth(m => m + 1); };
  

  // The API sends only each active system's current round. Loaded once: it is not refetched when the
  // window regains focus (that showed the spinner again and looked like the page reloading).
  const { data, error: loadError, isLoading: loading } = useSWR("/api/scheduler", fetchSchedule, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5 * 60 * 1000,
  });
  const scheduleDataErr = loadError?.message;

  // Every filter due date, built once per load (not on every render or for every cell)
  const allEvents = useMemo(() => {
    if (!data) return [];
    const clientsById = new Map(data.clients.map((c) => [c._id, c]));
    const out = [];
    for (const f of data.filters) {
      const client = clientsById.get(f.clientId);
      if (!client) continue;
      for (const [key, name] of FILTER_DATES) {
        if (f[key]) out.push({ client, name, date: new Date(f[key]) });
      }
    }
    return out;
  }, [data]);

  // The month shown: day of month -> one entry per client with the filters due that day
  const eventsByDay = useMemo(() => {
    const days = new Map();
    for (const e of allEvents) {
      if (e.date.getMonth() !== month || e.date.getFullYear() !== year) continue;
      const day = e.date.getDate();
      if (!days.has(day)) days.set(day, new Map());
      const perClient = days.get(day);
      if (!perClient.has(e.client._id)) perClient.set(e.client._id, { client: e.client, names: [] });
      perClient.get(e.client._id).names.push(e.name);
    }
    return days;
  }, [allEvents, month, year]);
  
  function isLeapYear(year) {
      return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
  };

  function getDaysInMonth(month){
    const daysInMonth = monthDays[month];
    return (month === 1 && isLeapYear(year)) ? 29 : daysInMonth;
  };

  function generateCalendar(){
    const daysInCurrentMonth = getDaysInMonth(month);
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    const weeks = [];
    let currentDay = 1;
    // Create each week of the calendar
    while (currentDay <= daysInCurrentMonth) {
        const week = [];
        // Fill initial empty cells for the first week
        for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
            if (weeks.length === 0 && dayOfWeek < firstDayOfMonth) {
                week.push(null);
            } else if (currentDay > daysInCurrentMonth) {
                week.push(null);
            } else {
                week.push(currentDay);
                currentDay++;
            }
        }
        weeks.push(week);
    }
    return weeks;
  };

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex mb-2">
      <button className="mr-4 flex items-center border-b" onClick={()=>setYear(prevState => --prevState)}> 
        <svg className="rotate-90 scale-110 hidden fill-current sm:block" width="12" height="8" viewBox="0 0 12 8" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" clipRule="evenodd" d="M0.410765 0.910734C0.736202 0.585297 1.26384 0.585297 1.58928 0.910734L6.00002 5.32148L10.4108 0.910734C10.7362 0.585297 11.2638 0.585297 11.5893 0.910734C11.9147 1.23617 11.9147 1.76381 11.5893 2.08924L6.58928 7.08924C6.26384 7.41468 5.7362 7.41468 5.41077 7.08924L0.410765 2.08924C0.0853277 1.76381 0.0853277 1.23617 0.410765 0.910734Z" fill="" />
        </svg>
        {year -1}
      </button>
      <button className="ml-0 flex items-center border-b" onClick={()=>setYear(prevState => ++prevState)}> {year +1}
        <svg className=" -rotate-90 scale-110 hidden fill-current sm:block" width="12" height="8" viewBox="0 0 12 8" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path fillRule="evenodd" clipRule="evenodd" d="M0.410765 0.910734C0.736202 0.585297 1.26384 0.585297 1.58928 0.910734L6.00002 5.32148L10.4108 0.910734C10.7362 0.585297 11.2638 0.585297 11.5893 0.910734C11.9147 1.23617 11.9147 1.76381 11.5893 2.08924L6.58928 7.08924C6.26384 7.41468 5.7362 7.41468 5.41077 7.08924L0.410765 2.08924C0.0853277 1.76381 0.0853277 1.23617 0.410765 0.910734Z" fill="" />
        </svg>
      </button>
      </div>
      <Breadcrumb pageName={`scheduler`} additonalRoute={`${year}`} />
      {scheduleDataErr && <div className="w-fit border border-rose-600 rounded-md m-auto my-3 bg-rose-200 p-3 text-rose-800">{scheduleDataErr}</div>}
      <div className="flex items-center justify-center">
        <button className="px-1 mx-4  bg-primary px-4 py-2 rounded-md text-center text-sm text-white" onClick={prevMonth} >Previous</button>
        <h1 className="text-3xl py-2 w-full text-black dark:text-slate:400 font-bold text-center dark:text-white dark:font-thin">{monthsArray[month]}</h1>
        <button className="px-1 mx-4 bg-primary px-4 py-2 rounded-md text-center text-sm text-white" onClick={nextMonth}>Next</button>
      </div>
       <div className="w-full max-w-full rounded-sm border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark">
       <table className="w-full">
          <thead>
            <tr className="grid grid-cols-7 rounded-t-sm bg-primary text-white">
              <th className="flex h-15 items-center justify-center rounded-tl-sm p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Sunday </span>
                <span className="block lg:hidden"> Sun </span>
              </th>
              <th className="flex h-15 items-center justify-center p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Monday </span>
                <span className="block lg:hidden"> Mon </span>
              </th>
              <th className="flex h-15 items-center justify-center p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Tuesday </span>
                <span className="block lg:hidden"> Tue </span>
              </th>
              <th className="flex h-15 items-center justify-center p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Wednesday </span>
                <span className="block lg:hidden"> Wed </span>
              </th>
              <th className="flex h-15 items-center justify-center p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Thursday </span>
                <span className="block lg:hidden"> Thur </span>
              </th>
              <th className="flex h-15 items-center justify-center p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Friday </span>
                <span className="block lg:hidden"> Fri </span>
              </th>
              <th className="flex h-15 items-center justify-center rounded-tr-sm p-1 text-xs font-semibold sm:text-base xl:p-5">
                <span className="hidden lg:block"> Saturday </span>
                <span className="block lg:hidden"> Sat </span>
              </th>
            </tr>
          </thead>
          { loading ?
          <tbody>
            <tr><td className="flex items-center justify-center bg-white py-6 dark:bg-boxdark">
              <span className="h-10 w-10 animate-spin rounded-full border-4 border-solid border-primary border-t-transparent"></span>
              <span className="m-3">Loading...</span>
            </td></tr>
          </tbody>
           :
          <tbody>
              {
              weeks.length > 1 ? weeks.map((week, index) => (
                <tr className="grid grid-cols-7" key={index}>
                    {week.map((day, i) => {
                      const events = day ? [...(eventsByDay.get(day)?.values() || [])] : [];

                      return(
                        <td className={ `ease relative h-20 cursor-pointer border border-stroke p-2 transition duration-500 hover:bg-gray dark:border-strokedark dark:hover:bg-meta-4 md:h-25 md:p-6 xl:h-31 ${day === currentDate && month === currentMonth && year === currentYear && 'bg-orange-500'}`} key={i}>
                         <span className="font-medium text-black dark:text-white">{day || ''}</span>
                         { events.length > 0 && events.map((event,idx) => (
                         <Link href={`/dashboard/clients/${event.client._id}`}  key={idx} className="group h-16 w-full flex-grow cursor-pointer py-1 md:h-30">
                            <span className="group-hover:text-primary md:hidden">
                              More
                            </span>                           
                             <span className="event invisible absolute left-0 z-9 mb-1 flex w-[100%] flex-col rounded-sm border-l-[3px] border-primary text-sm bg-gray px-3 py-1 text-left opacity-0 group-hover:visible group-hover:opacity-100 dark:bg-meta-4 md:visible md:w-fit md:opacity-100">
                              <span className="event-name text-sm font-semibold text-black dark:text-white">
                                {`${event.client.firstName ?? ""} ${event.client.lastName ?? ""}`.trim()}
                              </span>
                              <span className="time text-sm font-medium text-black dark:text-white">
                                {event.names.join(", ")}
                              </span>
                            </span>
                          </Link>
                          ))}
                        </td> )
                  })}
                </tr>
                )
              )
            : <tr>
                <span className="flex h-full items-center justify-center bg-white dark:bg-black">
                  <span className="h-16 my-3 w-16 animate-spin rounded-full border-4 border-solid border-primary border-t-transparent"></span>
                  <span className="m-3">Loading...</span>
                </span>
              </tr>
            }
          </tbody>
          }
        </table>
      </div> 

    </div>
  );
};

export default Calendar;
