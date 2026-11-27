import { PageLoadingMarker } from "@/app/components/page-loading";

export default function ProgressLoading() {
    const block = "bg-blush animate-pulse";
    return (
        <>
            <PageLoadingMarker />
            <div className="tk-container pt-1 sm:pt-4 pb-10" aria-busy="true" aria-label="Loading your progress">
                <div className="mb-5">
                    <div className={`h-9 w-36 rounded-xl ${block}`}></div>
                </div>
                <div className="flex flex-col gap-6">
                    <div className={`h-40 rounded-[1.75rem] ${block}`}></div>
                    <div className={`h-52 w-full rounded-2xl ${block}`}></div>
                    <div className="space-y-3">
                        <div className={`h-4 w-full rounded-full ${block}`}></div>
                        <div className={`h-4 w-full rounded-full ${block}`}></div>
                        <div className={`h-4 w-2/3 rounded-full ${block}`}></div>
                    </div>
                </div>
            </div>
        </>
    );
}
