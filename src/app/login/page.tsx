"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useShop } from "@/lib/store";

// The login form itself is shown by AppShell while nobody is logged in.
// Once logged in, this page just goes to the app's home screen.
export default function LoginPage() {
  const { phase } = useShop();
  const router = useRouter();
  useEffect(() => {
    if (phase === "ready") router.replace("/");
  }, [phase, router]);
  return <p className="py-20 text-center text-gray-500">লোড হচ্ছে...</p>;
}
