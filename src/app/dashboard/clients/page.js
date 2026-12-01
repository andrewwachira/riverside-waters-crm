"use client"
import {useEffect,useState} from 'react';
import DefaultLayout from '@/components/Layouts/DefaultLayout'
import { getClients2,getClients3,searchClient,getClientsWithoutFilters} from '@/actions/server';
import ClientList from '@/components/Pagination/ClientListPagination';
import FilterByYear from '@/components/Layouts/FilterByYear';
import ClientTable, { ClientTableSkeleton } from '@/components/Clients/ClientTable';
import { Icon, ButtonLink, fadeUp } from '@/components/ui';

// short: the label on phones, where the three tabs share one row
const VIEWS = [
  { id: "all", label: "All clients", short: "All", icon: "users" },
  { id: "nofilters", label: "Missing filter info", short: "No filter info", icon: "clipboard" },
  { id: "year", label: "By installation year", short: "By year", icon: "calendar" },
];

function Clients() {
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(false);
  const [searchTxt,setSearchTxt] = useState("");
  const [search,setSearch] = useState(false);
  const [clients,setClients] = useState([]);
  const [numClients,setNumClients] = useState(0);
  const [page,setPage] = useState(1);
  const [limit,setLimit] = useState(25);
  const [filterType,setFilterType] = useState(null);
  const [year,setYear] = useState(new Date().getFullYear());
  const [fbyClients,setFbyClients] = useState([]);
  const view = filterType === "year" || filterType === "nofilters" ? filterType : "all";

  // The dashboard's "No filter info" card links here with ?view=nofilters
  useEffect(()=>{
    if(new URLSearchParams(window.location.search).get("view") === "nofilters") setFilterType("nofilters");
  },[])

  // Loads the paged list or the year view. Skipped while search results are shown.
  // `cancelled` drops responses that arrive after the user has already moved on.
  useEffect(()=>{
    if(search) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(false);
      try {
        if(filterType === "year"){
          const res = await getClients3(Number(year));
          if(cancelled) return;
          setFbyClients(res?.clients || []);
          if(res?.error) setError(res.error);
        } else {
          // "nofilters": clients with no filter record (linked from the dashboard)
          const res = filterType === "nofilters"
            ? await getClientsWithoutFilters(Number(page),Number(limit))
            : await getClients2(Number(page),Number(limit));
          if(cancelled) return;
          setClients(res?.clients || []);
          setNumClients(res?.numClients || 0);
          if(res?.error) setError(res.error);
        }
      } catch (err) {
        if(!cancelled) setError("Could not load clients. Please refresh the page.");
      } finally {
        if(!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  },[limit, page, filterType, year, search])

  const searchFunc = async(text) => {
      setLoading(true);
      setSearch(true);
      try {
        const res = await searchClient(text);
        if(res?.error){
          setError(res.error);
          setClients([]);
        } else {
          setError(false);
          setClients(res?.searchResults || []);
        }
      } catch (err) {
        setError("The search failed. Please try again.");
      } finally {
        setLoading(false);
      }
  }

  // Back to the normal list without reloading the whole page
  const clearSearch = () => {
    setSearchTxt("");
    setError(false);
    setSearch(false);
  }

  const switchView = (id) => {
    if(search) clearSearch();
    setFilterType(id === "all" ? "none" : id);
    setPage(1);
  }

  const heading = search ? `Search results` : view === "nofilters" ? "Clients with no filter information" : view === "year" ? `Installed in ${year}` : "All clients";
  const count = search ? clients.length : view === "year" ? fbyClients.length : numClients;
  const header = fadeUp(0), toolbar = fadeUp(1), body = fadeUp(2);

  return (
    <DefaultLayout>
      <div className="mx-auto max-w-screen-2xl space-y-5">

        {/* Header */}
        <div style={header.style} className={`${header.className} flex items-center gap-3 sm:items-end sm:gap-4`}>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-black dark:text-white sm:text-3xl">Clients</h1>
            <p className="text-sm text-body dark:text-bodydark">
              {view === "nofilters" && !search ? `${numClients} client${numClients === 1 ? "" : "s"} still need filter information` : "Everyone with a Riverside Water installation"}
            </p>
          </div>
          <div className="shrink-0"><ButtonLink href="/dashboard/forms" icon="plus" variant="primary"><span className="hidden sm:inline">Add client</span><span className="sm:hidden">Add</span></ButtonLink></div>
        </div>

        {/* Toolbar: search + views */}
        <div style={toolbar.style} className={`${toolbar.className} flex flex-col gap-3 rounded-2xl border border-stroke bg-white p-4 shadow-default dark:border-strokedark dark:bg-boxdark lg:flex-row lg:items-center`}>
          <form className="relative flex-1" onSubmit={(e)=>{ e.preventDefault(); if(searchTxt.trim()) searchFunc(searchTxt); }}>
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-body dark:text-bodydark">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="h-5 w-5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
            </span>
            <input value={searchTxt} onChange={(e)=>setSearchTxt(e.target.value)} type='search' aria-label="Search clients"
              placeholder='Name, phone or residence'
              className={`${search ? 'pr-36' : 'pr-24'} w-full rounded-xl border border-stroke bg-gray-2/50 py-2.5 pl-11 text-sm text-black outline-none transition focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/20 dark:border-strokedark dark:bg-meta-4 dark:text-white dark:focus:bg-boxdark`} />
            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 gap-1">
              {search && <button type='button' onClick={clearSearch} className='rounded-lg px-2.5 py-1.5 text-xs font-medium text-body transition hover:bg-gray-2 dark:hover:bg-meta-4'>Clear</button>}
              <button type='submit' className='rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white transition hover:bg-opacity-90'>Search</button>
            </div>
          </form>
          <div role="tablist" aria-label="Client views" className="grid grid-cols-3 gap-1 rounded-xl bg-gray-2 p-1 dark:bg-meta-4 lg:flex">
            {VIEWS.map((v) => {
              const active = !search && view === v.id;
              return (
                <button key={v.id} type="button" role="tab" aria-selected={active} onClick={() => switchView(v.id)}
                  className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium transition duration-200 sm:px-3 sm:text-sm ${active ? "bg-white text-primary shadow-sm dark:bg-boxdark" : "text-body hover:text-black dark:text-bodydark dark:hover:text-white"}`}>
                  <Icon name={v.icon} className="hidden h-4 w-4 sm:block" />
                  <span className="sm:hidden">{v.short}</span><span className="hidden sm:inline">{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Results */}
        <section style={body.style} className={`${body.className} rounded-2xl border border-stroke bg-white p-4 shadow-default dark:border-strokedark dark:bg-boxdark sm:p-6`}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-black dark:text-white">
              {heading}
              {!loading && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{count}</span>}
            </h2>
            {search && <span className="text-sm text-body dark:text-bodydark">for &ldquo;{searchTxt}&rdquo;</span>}
            {view === "year" && !search && (
              <div className="ml-auto flex items-center gap-1 rounded-xl border border-stroke p-1 dark:border-strokedark">
                <button type="button" onClick={()=>setYear(y => y - 1)} aria-label="Previous year" className="rounded-lg p-1.5 transition hover:bg-gray-2 dark:hover:bg-meta-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
                </button>
                <span className="min-w-[3.5rem] text-center text-sm font-semibold text-black tabular-nums dark:text-white">{year}</span>
                <button type="button" onClick={()=>setYear(y => y + 1)} aria-label="Next year" className="rounded-lg p-1.5 transition hover:bg-gray-2 dark:hover:bg-meta-4">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
                </button>
              </div>
            )}
          </div>

          {error ? (
            <div role="alert" className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <Icon name="alert" /><span className="flex-1">{error}</span>
              {search && <button type="button" onClick={clearSearch} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white transition hover:bg-rose-700">Clear search</button>}
            </div>
          ) : loading ? (
            <ClientTableSkeleton />
          ) : !search && view === "year" ? (
            <FilterByYear clients={fbyClients} year={year} />
          ) : clients.length < 1 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-stroke px-6 py-12 text-center dark:border-strokedark">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon name={search ? "users" : view === "nofilters" ? "check" : "users"} /></span>
              <p className="font-medium text-black dark:text-white">
                {search ? "No clients match your search" : view === "nofilters" ? "Every client has filter information" : "No clients registered yet"}
              </p>
              <p className="mt-1 text-sm text-body dark:text-bodydark">
                {search ? "Try a first or last name, part of a phone number, or a residence." : view === "nofilters" ? "Nothing to complete here." : "Add your first client to get started."}
              </p>
              {search && <button type="button" onClick={clearSearch} className="mt-4 rounded-xl border border-stroke px-4 py-2 text-sm font-medium transition hover:border-primary hover:text-primary dark:border-strokedark">Clear search</button>}
            </div>
          ) : (
            <>
              <ClientTable clients={clients} />
              {!search && <ClientList setPage={setPage} setLimit={setLimit} page={page} limit={limit} numClients={numClients}/>}
            </>
          )}
        </section>
      </div>
      <div className='h-[10vh]'></div>
    </DefaultLayout>
  )
}

export default Clients
