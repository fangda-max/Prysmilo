"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RemovedAccountsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/image");
  }, [router]);

  return null;
}
