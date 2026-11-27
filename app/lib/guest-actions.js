"use server";

import { headers } from "next/headers";
import * as Sentry from "@sentry/nextjs";
import { checkOriginAwareRateLimit } from "./rate-limit";
import { getClientIp } from "./request-ip";
import { prepareGuestInput, guestReport, GUEST_LIMIT, GUEST_WINDOW_MS } from "@/lib/plan/guest-check";

/** Public, no-account, paste-only product check. No DB writes, nothing about the input is logged. */
export async function guestCheckProduct(text) {
  try {
    const ip = getClientIp(await headers());
    const rate = await checkOriginAwareRateLimit({ ip, email: null, action: "guest_product_check", limit: GUEST_LIMIT, windowMs: GUEST_WINDOW_MS });
    if (!rate.allowed) {
      return { success: false, error: "You've used the free try-outs for now. Sign up to keep checking products." };
    }
    const prepared = prepareGuestInput(text);
    if (prepared.error) return { success: false, error: prepared.error };
    return { success: true, report: guestReport(prepared.ingredients) };
  } catch (err) {
    Sentry.captureException(err, { tags: { scope: "guest-product-check" } });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
