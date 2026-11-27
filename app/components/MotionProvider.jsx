"use client";

import { LazyMotion } from "framer-motion";

const loadFeatures = () => import("./motion-features").then((mod) => mod.default);

/**
 * Lets the `m` components animate without shipping the whole engine in the
 * first bundle. Until the features arrive, elements render in their final
 * state, so nothing is hidden while it loads.
 */
export default function MotionProvider({ children }) {
  return <LazyMotion features={loadFeatures}>{children}</LazyMotion>;
}
