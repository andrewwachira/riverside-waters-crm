// Shown inside the dashboard's frame while a page loads
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="flex justify-center py-24">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
    </div>
  );
}
