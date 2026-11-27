import { getLatestData, getUserReports, getReportStatus } from "@/app/lib/actions";
import { redirect } from "next/navigation";
import Link from "next/link";
import PageHeader from "@/app/components/ui/PageHeader";
import { ArrowLeft } from "lucide-react";
import GenerateReportForm from "./GenerateReportForm";
import ReportCard from "./ReportCard";
import { ONBOARDING_PATH } from "@/lib/journey";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
    const { user } = await getLatestData();
    if (!user?.onboardingComplete) redirect(ONBOARDING_PATH);

    const [reports, status] = await Promise.all([getUserReports(), getReportStatus()]);

    return (
        <div className="tk-container py-6 sm:py-10">
            <PageHeader
                title="Skin reports"
                action={
                    <Link
                        href="/dashboard"
                        className="tk-pill-btn tk-btn-ghost inline-flex items-center gap-1.5 text-sm"
                        aria-label="Back to dashboard"
                    >
                        <ArrowLeft size={16} />
                        <span className="hidden sm:inline">Dashboard</span>
                    </Link>
                }
            />

            <div className="tk-stack">
                {/* A ready report is the one hero; otherwise a quiet explainer */}
                {status?.ready ? (
                    <section className="tk-hero p-6 sm:p-7 tk-pop" aria-label="Report ready">
                        <h2 className="relative text-xl font-semibold">Your check-in report is ready</h2>
                        <p className="relative mt-1 mb-4 text-sm text-white/85 max-w-xl">
                            How your focus areas moved, your strongest areas and what to do next.
                        </p>
                        <div className="relative z-10">
                            <GenerateReportForm status={status} onHero />
                        </div>
                    </section>
                ) : (
                    <section className="tk-section" aria-label="Next report">
                        <h2 className="tk-section-title">Next report</h2>
                        <p className="text-sm text-muted max-w-2xl">
                            Each plan check-in (days 7, 14 and 28) unlocks a report: how your focus areas moved,
                            your strongest areas and what to do next.
                        </p>
                        <GenerateReportForm status={status} />
                    </section>
                )}

                <section className="tk-section" aria-label="Your reports">
                    <h2 className="tk-section-title">Your reports</h2>
                    {reports.length === 0 ? (
                        <p className="text-sm text-muted max-w-md">
                            Your first report unlocks when you complete your day 7 check-in. We&apos;ll also let
                            you know by email.
                        </p>
                    ) : (
                        <div className="grid gap-4">
                            {reports.map((report) => (
                                <ReportCard key={report.id} report={report} userName={user.displayName || ""} />
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
