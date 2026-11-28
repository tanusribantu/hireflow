export function LoadingCardList({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="card animate-pulse">
          <div className="flex items-center justify-between gap-4">
            <div className="h-5 w-36 rounded bg-[var(--line)]" />
            <div className="h-4 w-24 rounded-full bg-[var(--line)]" />
          </div>
          <div className="mt-4 h-4 w-full rounded bg-[var(--line)]" />
          <div className="mt-2 h-4 w-5/6 rounded bg-[var(--line)]" />
          <div className="mt-4 flex items-center justify-between">
            <div className="h-4 w-28 rounded bg-[var(--line)]" />
            <div className="h-4 w-20 rounded bg-[var(--line)]" />
          </div>
        </div>
      ))}
    </div>
  );
}
