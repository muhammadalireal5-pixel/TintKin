"use client";

import { useEffect } from "react";
import { seedReportStatus } from "@/app/components/reportStatus";

/** Hands the server-loaded report status to the nav so it doesn't ask again. Renders nothing. */
export default function ReportStatusSeed({ status }) {
  useEffect(() => {
    seedReportStatus(status);
  }, [status]);
  return null;
}
