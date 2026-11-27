import { PageLoadingMarker } from "@/app/components/page-loading";
import DashboardSkeleton from "./DashboardSkeletons";

export default function DashboardLoading() {
  return (
    <>
      <PageLoadingMarker />
      {/* Same container as the page itself, so nothing shifts when it swaps in. */}
      <div className="tk-container pt-1 sm:pt-4 pb-10">
        <DashboardSkeleton />
      </div>
    </>
  );
}
