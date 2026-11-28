"use client"

// Page controls for the clients list. Disabled states are derived from the
// current page and total, so they can't drift out of sync.
function ClientList({setPage,setLimit,page,limit,numClients}) {
    const lastPage = Math.max(1, Math.ceil((Number(numClients) || 0) / (Number(limit) || 25)));
    const currentPage = Math.min(Math.max(Number(page) || 1, 1), lastPage);
    const atFirst = currentPage <= 1;
    const atLast = currentPage >= lastPage;

    const changeLimit = (value) => {
        setLimit(Number(value));
        setPage(1); // the old page number may not exist with a different page size
    };

    return (
        <div className='flex items-center justify-end p-3 w-full'>
           displaying <form className='mx-2' onSubmit={(e) => e.preventDefault()}>
                <select value={limit} onChange={(e) => changeLimit(e.target.value)}>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={75}>75</option>
                    <option value={100}>100</option>
                </select>
            </form> records
            <p className='px-4 '>page {currentPage} of {lastPage}</p>
            <div className='flex'>
                <button type="button" onClick={() => setPage(currentPage - 1)} disabled={atFirst} aria-label="Previous page" className='px-2 disabled:cursor-not-allowed disabled:opacity-40'>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="#63706B" className="size-6 inline">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                    </svg>
                </button>
                <button type="button" onClick={() => setPage(currentPage + 1)} disabled={atLast} aria-label="Next page" className='px-2 disabled:cursor-not-allowed disabled:opacity-40'>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="#63706B" className="size-6 inline">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                    </svg>
                </button>
            </div>
        </div>
    )
}

export default ClientList
