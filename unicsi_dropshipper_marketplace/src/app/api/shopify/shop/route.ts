import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1/";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;

    if (!token) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      );
    }

    const response = await fetch(`${API_BASE_URL}dropshipper/shopify/get-store`, {
      headers: {
        "Content-Type": "application/json",
        Cookie: `token=${token}`,
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "Store not connected" },
        { status: response.status }
      );
    }

    const data = await response.json();
    const store = data?.store || data?.data;

    return NextResponse.json({
      shop: store?.store_url?.replace("https://", "") || store?.store_name || null,
      store,
    });
  } catch (error) {
    console.error("Failed to fetch Shopify store:", error);
    return NextResponse.json(
      { error: "Failed to fetch store info" },
      { status: 500 }
    );
  }
}
