"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import PageHeader from "@/app/components/ui/PageHeader";
import { useToast } from "@/app/components/ToastProvider";
import { CREDIT_COST } from "@/lib/constants/credits";

function conversionLine(credits) {
    const scans = Math.floor(credits / CREDIT_COST.scan);
    const sims = Math.floor(credits / CREDIT_COST.simulation);
    return `Good for about ${scans} scans or ${sims} simulations.`;
}

// Owns its own buy handler/loading state so the navigation side effect isn't
// a callback closed over inside the parent's list .map() (the React Compiler
// flags mutating window.location from a render-time list callback).
function CreditPackRow({ pack }) {
    const [isLoading, setIsLoading] = useState(false);

    const handleBuy = () => {
        setIsLoading(true);
        window.location.href = `/api/checkout/credits?productId=${pack.polarProductId}`;
    };

    return (
        <li className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold text-primary leading-snug">{pack.label}</h3>
                <p className="text-xs sm:text-sm text-muted mt-0.5">{pack.description || conversionLine(pack.credits)}</p>
            </div>
            <button
                onClick={handleBuy}
                disabled={!pack.polarProductId || isLoading}
                className="tk-pill-btn tk-btn-soft shrink-0 min-h-11 px-5 flex items-center justify-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
                {isLoading ? "Redirecting…" : <>Buy <ArrowRight size={16} aria-hidden="true" /></>}
            </button>
        </li>
    );
}

function CustomAmountCard({ pricePerCreditCents, minCustomCredits, maxCustomCredits }) {
    const [credits, setCredits] = useState(minCustomCredits);
    const [isLoading, setIsLoading] = useState(false);

    const clamp = (n) => {
        if (!Number.isFinite(n)) return minCustomCredits;
        return Math.min(maxCustomCredits, Math.max(minCustomCredits, Math.round(n)));
    };

    const priceCents = Math.round(credits * pricePerCreditCents);

    const handleBuy = () => {
        setIsLoading(true);
        window.location.href = `/api/checkout/credits/custom?credits=${credits}`;
    };

    return (
        <section className="tk-card p-5 sm:p-6" aria-label="Custom amount">
            <h2 className="text-base font-semibold text-primary">Pick your own amount</h2>
            <p className="text-sm text-muted mb-4">Choose exactly how many credits you need.</p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex items-center gap-2 shrink-0">
                    <input
                        type="number"
                        min={minCustomCredits}
                        max={maxCustomCredits}
                        step={1}
                        value={credits}
                        aria-label="Number of credits"
                        onChange={(e) => setCredits(clamp(Number(e.target.value)))}
                        className="w-24 px-3 py-2 rounded-xl tk-input text-center font-medium text-base"
                    />
                    <span className="text-sm text-muted">credits</span>
                </div>
                <p className="text-sm text-muted flex-1">
                    {conversionLine(credits)} ~${(priceCents / 100).toFixed(2)}
                </p>
                <button
                    onClick={handleBuy}
                    disabled={isLoading}
                    className="tk-pill-btn tk-btn-primary shrink-0 min-h-11 flex items-center justify-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {isLoading ? "Redirecting…" : <>Buy <ArrowRight size={16} aria-hidden="true" /></>}
                </button>
            </div>
            <p className="text-xs text-muted mt-3">
                {minCustomCredits}–{maxCustomCredits} credits per purchase. Final price is confirmed at checkout.
            </p>
        </section>
    );
}

export default function ShopClient({ creditBalance, packs, pricePerCreditCents, minCustomCredits, maxCustomCredits, customPurchaseEnabled }) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { showToast } = useToast();

    useEffect(() => {
        if (searchParams.get("error") === "checkout_failed") {
            showToast({ type: 'error', title: 'Checkout failed', message: "Couldn't start checkout. Please try again." });
            router.replace("/shop");
        } else if (searchParams.get("purchased") === "1") {
            showToast({ type: 'success', title: 'Credits added', message: "Your credit balance has been topped up." });
            router.replace("/shop");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const hasAnything = packs.length > 0 || customPurchaseEnabled;

    return (
        <div className="tk-container py-6 sm:py-10 max-w-2xl">
            <PageHeader
                title="Credit shop"
                subtitle={`Credits top up your plan's monthly allowance: ${CREDIT_COST.scan} credits per scan, ${CREDIT_COST.simulation} per simulation. Available on every plan, including Free.`}
            />

            <div className="tk-stack">
                <section className="tk-hero p-6 tk-pop" aria-label="Your balance">
                    <p className="relative text-xs font-semibold uppercase tracking-[0.08em] text-white/80">Your balance</p>
                    <p className="relative mt-1 text-4xl font-semibold">{creditBalance} <span className="text-base font-medium text-white/80">credits</span></p>
                    <p className="relative mt-1 text-sm text-white/85">{conversionLine(creditBalance)}</p>
                </section>

                {hasAnything ? (
                    <>
                        {packs.length > 0 && (
                            <section className="tk-section" aria-label="Credit packs">
                                <h2 className="tk-section-title">Credit packs</h2>
                                <ul className="tk-rows">
                                    {packs.map((pack) => (
                                        <CreditPackRow key={pack.id} pack={pack} />
                                    ))}
                                </ul>
                            </section>
                        )}
                        {customPurchaseEnabled && (
                            <CustomAmountCard
                                pricePerCreditCents={pricePerCreditCents}
                                minCustomCredits={minCustomCredits}
                                maxCustomCredits={maxCustomCredits}
                            />
                        )}
                    </>
                ) : (
                    <p className="text-sm text-muted">The shop isn&apos;t set up yet. Check back soon.</p>
                )}
            </div>
        </div>
    );
}
