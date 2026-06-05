"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RemovedRegisterPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/image");
  }, [router]);

  return null;
}
