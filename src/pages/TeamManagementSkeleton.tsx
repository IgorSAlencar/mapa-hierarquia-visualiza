import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import "./TeamManagement.css";

export function TeamContentSkeleton({ calendar = false }: { calendar?: boolean }) {
  const { user } = useAuth();
  const individual = user?.role === "supervisor" && !user.isAdmin;

  return (
    <div role="status" className="tm-skeleton">
      <span className="sr-only">Carregando gestão de equipe…</span>
      <div aria-hidden="true" className="pointer-events-none">
        {calendar ? (
          <div className="tm-team-section grid grid-cols-7 gap-2 p-4">
            <Skeleton className="col-span-7 mb-4 h-8 w-1/3" />
            {Array.from({ length: 35 }, (_, index) => (
              <Skeleton key={index} className="h-16 sm:h-24" />
            ))}
          </div>
        ) : (
          <>
            {!individual && (
              <div className="tm-metrics">
                {Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className={index === 0 ? "tm-metric tm-metric--total" : "tm-metric"}>
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                      <Skeleton className="h-3 w-20 max-w-[55%]" />
                    </div>
                    <Skeleton className="my-4 h-8 w-12" />
                    <Skeleton className="h-3 w-2/3 max-w-32" />
                  </div>
                ))}
              </div>
            )}
            <div className="tm-team-section">
              <div className="tm-section-heading">
                <div className="w-1/2">
                  <Skeleton className="h-5 w-44 max-w-full" />
                  <Skeleton className="mt-2 h-3 w-72 max-w-full" />
                </div>
                <Skeleton className="h-9 w-24" />
              </div>
              <div className="tm-filters">
                <Skeleton className="h-10 w-full max-w-sm" />
                {!individual && <Skeleton className="hidden h-10 w-48 sm:block" />}
              </div>
              <div className="h-10 border-y border-slate-100 bg-slate-50" />
              {Array.from({ length: individual ? 1 : 6 }, (_, index) => (
                <div key={index} className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 last:border-0">
                  <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-3.5 w-40 max-w-full" />
                    <Skeleton className="mt-2 h-3 w-24 max-w-full" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="mx-[8%] hidden h-3 w-[16%] sm:block" />
                  <Skeleton className="hidden h-8 w-24 sm:block" />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function TeamPageSkeleton() {
  return (
    <div className="tm-app tm-skeleton">
      <div className="tm-sidebar is-compact" aria-hidden="true">
        <div className="flex items-center justify-around gap-4 p-4 min-[621px]:flex-col min-[621px]:p-0">
          <Skeleton className="h-10 w-10 rounded-xl min-[621px]:mb-12" />
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-8 w-8" />
          ))}
        </div>
      </div>
      <div className="tm-workspace">
        <div className="tm-topbar" aria-hidden="true">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-7 w-32" />
        </div>
        <main className="tm-main">
          <div className="tm-hero" aria-hidden="true">
            <div className="w-full max-w-md">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="my-4 h-8 w-3/4" />
              <Skeleton className="h-4 w-full" />
            </div>
            <Skeleton className="tm-reference h-16 w-36" />
          </div>
          <TeamContentSkeleton />
        </main>
      </div>
    </div>
  );
}
