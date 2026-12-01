"use client"

// Page controls for the clients list. Disabled states are derived from the
// current page and total, so they can't drift out of sync.
function ClientList({setPage,setLimit,page,limit,numClients}) {
    const total = Number(numClients) || 0;
    const perPage = Number(limit) || 25;
    const lastPage = Math.max(1, Math.ceil(total / perPage));
    const currentPage = Math.min(Math.max(Number(page) || 1, 1), lastPage);
    const atFirst = currentPage <= 1;
    const atLast = currentPage >= lastPage;
    const from = total ? (currentPage - 1) * perPage + 1 : 0;
    const to = Math.min(currentPage * perPage, total);

    const changeLimit = (value) => {
        setLimit(Number(value));
        setPage(1); // the old page number may not exist with a different page size
    };

    // Page numbers to show: first, last, and a window around the current page
    const pages = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, lastPage])]
        .filter((p) => p >= 1 && p <= lastPage).sort((a, b) => a - b);

    const btn = "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40";

    return (
        <div className='mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm'>
            <p className="text-body dark:text-bodydark">
                Showing <span className="font-semibold text-black dark:text-white">{from}-{to}</span> of <span className="font-semibold text-black dark:text-white">{total}</span>
            </p>
            <label className="ml-auto flex items-center gap-2 text-body dark:text-bodydark sm:ml-0">
                Rows
                <select value={perPage} onChange={(e) => changeLimit(e.target.value)}
                    className="rounded-lg border border-stroke bg-transparent px-2 py-1.5 text-black outline-none focus:border-primary dark:border-strokedark dark:bg-boxdark dark:text-white">
                    {[25, 50, 75, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
            </label>
            <nav className='flex w-full items-center justify-center gap-1 sm:ml-auto sm:w-auto sm:justify-end' aria-label="Pagination">
                <button type="button" onClick={() => setPage(currentPage - 1)} disabled={atFirst} aria-label="Previous page" className={`${btn} hover:bg-gray-2 dark:hover:bg-meta-4`}>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
                </button>
                {pages.map((p, i) => (
                    <span key={p} className="flex items-center gap-1">
                        {i > 0 && p - pages[i - 1] > 1 && <span className="px-1 text-body">...</span>}
                        <button type="button" onClick={() => setPage(p)} aria-current={p === currentPage ? "page" : undefined}
                            className={`${btn} ${p === currentPage ? "bg-primary text-white shadow-sm" : "hover:bg-gray-2 dark:hover:bg-meta-4"}`}>{p}</button>
                    </span>
                ))}
                <button type="button" onClick={() => setPage(currentPage + 1)} disabled={atLast} aria-label="Next page" className={`${btn} hover:bg-gray-2 dark:hover:bg-meta-4`}>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
                </button>
            </nav>
        </div>
    )
}

export default ClientList
