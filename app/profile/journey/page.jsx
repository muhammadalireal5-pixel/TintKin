import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getJournal, getJourneyOverview } from "@/app/lib/journey-actions";
import PageHeader from "@/app/components/ui/PageHeader";
import JourneyClient from "./JourneyClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My skin journey",
  description: "Your routine, saved products and a private skin journal.",
  robots: { index: false, follow: false },
};

export default async function JourneyPage() {
  const [overview, journal] = await Promise.all([getJourneyOverview(), getJournal()]);
  return (
    <div className="tk-container pt-1 sm:pt-4 pb-10 max-w-2xl">
      <Link href="/profile" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-deep mb-3">
        <ArrowLeft size={15} /> Back to profile
      </Link>
      <PageHeader title="My skin journey" subtitle="Your routine, your saved products and a private note to yourself." />
      <JourneyClient overview={overview} journal={journal} />
    </div>
  );
}
