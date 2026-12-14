import React from "react";
import { BlinkSplitWorkspace } from "@/components/BlinkSplitWorkspace";

interface SplitPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstString(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function SplitPage({ searchParams }: SplitPageProps) {
  const params = await searchParams;
  const totalRaw = Number(firstString(params.total));
  const waysRaw = Number(firstString(params.ways));

  return (
    <BlinkSplitWorkspace
      initialState={{
        title: firstString(params.title),
        fiat: firstString(params.fiat),
        total: Number.isFinite(totalRaw) && totalRaw > 0 ? totalRaw : undefined,
        ways: Number.isFinite(waysRaw) && waysRaw >= 1 ? waysRaw : undefined,
        token: firstString(params.token),
        recipient: firstString(params.recipient),
      }}
    />
  );
}
