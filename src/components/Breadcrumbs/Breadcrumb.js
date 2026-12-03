import Link from "next/link"
// `href` overrides the link when the page name differs from its URL segment
// `hideTitle` is for pages with their own heading
const Breadcrumb = ({ pageName,additonalRoute,href,hideTitle }) => {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {hideTitle ? null : additonalRoute ? <h2 className="text-title-md2 font-semibold text-black dark:text-white">
        {pageName} / {additonalRoute} 
      </h2> : <h2 className="text-title-md2 font-semibold text-black dark:text-white">{pageName}</h2> }

      <nav>
        <ol className="flex flex-wrap items-center gap-x-2">
          <li>
            <Link className="font-medium" href="/dashboard">
              Dashboard /
            </Link>
          </li>
          <li className="font-medium text-primary"><Link href={href || `/dashboard/${pageName}`}>{pageName} </Link></li>
          { additonalRoute  && <li className="font-medium text-primary">/ {additonalRoute}</li>}
        </ol>
      </nav>
    </div>
  )
}

export default Breadcrumb

