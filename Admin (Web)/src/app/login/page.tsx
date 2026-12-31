import type { Metadata } from "next";
import { Suspense } from "react";
import { Sprout } from "lucide-react";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Sprout className="size-6" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-brand-800">TraceRoot Admin</h1>
            <p className="text-xs text-muted">Platform administration console</p>
          </div>
        </div>
        <Suspense fallback={<div className="h-56" />}>
          <LoginForm />
        </Suspense>
        <p className="mt-6 text-center text-xs text-muted">
          Authorized administrators only. Every action is recorded in the audit log.
        </p>
      </div>
    </main>
  );
}