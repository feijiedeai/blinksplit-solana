import { NextResponse } from "next/server";
import { ACTIONS_CORS_HEADERS } from "@/lib/solana-actions";

export const runtime = "nodejs";

const ACTIONS_RULES_PAYLOAD = {
  rules: [
    {
      pathPattern: "/split",
      apiPath: "/api/actions/split",
    },
    {
      pathPattern: "/split/*",
      apiPath: "/api/actions/split/*",
    },
    {
      pathPattern: "/api/actions/split",
      apiPath: "/api/actions/split",
    },
  ],
};

export async function GET() {
  return NextResponse.json(ACTIONS_RULES_PAYLOAD, {
    status: 200,
    headers: {
      ...ACTIONS_CORS_HEADERS,
      "Cache-Control": "public, max-age=300",
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: ACTIONS_CORS_HEADERS,
  });
}
