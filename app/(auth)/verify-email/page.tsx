import type { Metadata } from "next";
import { Suspense } from "react";
import { OtpVerificationForm } from "@/features/auth/components/otp-verification-form";

export const metadata: Metadata = {
  title: "Verify email | BuzzFlow",
};

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <OtpVerificationForm />
    </Suspense>
  );
}
