// Shown straight away when a client is opened, while their page is put together on the server
const Bar = ({ className }) => (
  <div className={`relative overflow-hidden rounded bg-gray-2 dark:bg-meta-4 ${className}`}>
    <div className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/60 to-transparent motion-safe:animate-shimmer dark:via-white/10" />
  </div>
);
const Card = ({ children, className = "" }) => (
  <div className={`rounded-2xl border border-stroke bg-white p-6 shadow-default dark:border-strokedark dark:bg-boxdark ${className}`}>{children}</div>
);

export default function Loading() {
  return (
    <div role="status" aria-label="Loading the client" className="mx-auto max-w-screen-2xl space-y-6">
      <Bar className="h-7 w-48" />
      <Card>
        <div className="flex items-center gap-5">
          <Bar className="h-16 w-16 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-3"><Bar className="h-7 w-56 max-w-full" /><Bar className="h-4 w-80 max-w-full" /></div>
        </div>
      </Card>
      <Card><Bar className="mb-5 h-5 w-48" /><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Bar className="h-24" /><Bar className="hidden h-24 sm:block" /></div></Card>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="space-y-4"><Bar className="h-5 w-32" /><Bar className="h-10" /><Bar className="h-10" /><Bar className="h-10" /></Card>
        <Card className="space-y-4 xl:col-span-2"><Bar className="h-5 w-24" /><div className="grid gap-4 sm:grid-cols-2"><Bar className="h-28" /><Bar className="h-28" /><Bar className="h-28" /><Bar className="h-28" /></div></Card>
      </div>
    </div>
  );
}
