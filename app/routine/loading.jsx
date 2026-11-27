import { PageLoadingMarker } from "@/app/components/page-loading";

export default function PlanLoading() {
    const block = "bg-blush animate-pulse";
    return (
        <>
            <PageLoadingMarker />
            <div className="tk-container pt-1 sm:pt-4 pb-10" aria-busy="true" aria-label="Loading your plan">
                <div className="mb-5 space-y-2">
                    <div className={`h-9 w-24 rounded-xl ${block}`}></div>
                    <div className={`h-3 w-56 max-w-full rounded-full ${block}`}></div>
                </div>
                <div className="flex flex-col gap-5">
                    <div className={`h-11 rounded-full ${block}`}></div>
                    <div className={`h-44 rounded-[1.75rem] ${block}`}></div>
                    <div className="space-y-4">
                        {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="flex items-center gap-3">
                                <div className={`w-7 h-7 rounded-full ${block}`}></div>
                                <div className={`h-4 flex-1 rounded-full ${block}`}></div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </>
    );
}
