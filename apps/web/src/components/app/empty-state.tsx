import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-xl border border-dashed bg-card/40 px-6 py-12 text-center", className)}>
      {icon ? <div className="text-muted-foreground/50">{icon}</div> : null}
      <p className="mt-3 text-xs font-medium">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[11px] leading-5 text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-red-500/25 bg-red-500/5 p-4">
      <p className="text-xs font-medium text-red-600 dark:text-red-400">Could not load this data</p>
      <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{message}</p>
      {onRetry ? (
        <button onClick={onRetry} className="mt-2 text-[11px] font-medium text-primary hover:underline">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="h-8 animate-pulse rounded bg-muted" />
      ))}
    </div>
  );
}
