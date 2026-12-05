import crypto from "crypto";

export const ticketCurrencies = ["NGN", "USD", "GBP", "EUR"] as const;
export type TicketCurrency = (typeof ticketCurrencies)[number];

export interface PaystackStatus {
  configured: boolean;
  missingEnvVars: string[];
}

export function getPaystackStatus(): PaystackStatus {
  const configured = Boolean(process.env.PAYSTACK_SECRET_KEY?.trim());
  return {
    configured,
    missingEnvVars: configured ? [] : ["PAYSTACK_SECRET_KEY"],
  };
}

export function formatTicketPrice(
  price?: number | null,
  currency: string = "NGN",
  isFree: boolean = true
): string {
  if (isFree || !price || price <= 0) return "Free";
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      maximumFractionDigits: price % 1 === 0 ? 0 : 2,
    }).format(price);
  } catch {
    return `${currency || "NGN"} ${price.toLocaleString()}`;
  }
}

export function generateTicketCode(): string {
  return `EHB-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export function generatePaymentReference(): string {
  return `ehb_evt_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

export async function initializePaystackTransaction({
  email,
  amount,
  currency,
  reference,
  callbackUrl,
  metadata,
}: {
  email: string;
  amount: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
}): Promise<
  | { ok: true; authorizationUrl: string; accessCode: string; reference: string }
  | { ok: false; configured: boolean; message: string }
> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      ok: false,
      configured: false,
      message: "PAYSTACK_SECRET_KEY is not configured.",
    };
  }

  const amountInSubunits = Math.round(amount * 100);
  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      amount: amountInSubunits,
      currency: currency || "NGN",
      reference,
      callback_url: callbackUrl,
      metadata,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    status?: boolean;
    message?: string;
    data?: { authorization_url?: string; access_code?: string; reference?: string };
  };

  if (!res.ok || !data.status || !data.data?.authorization_url) {
    return {
      ok: false,
      configured: true,
      message: data.message || `Paystack initialize failed (${res.status}).`,
    };
  }

  return {
    ok: true,
    authorizationUrl: data.data.authorization_url,
    accessCode: data.data.access_code || "",
    reference: data.data.reference || reference,
  };
}

export async function verifyPaystackTransaction(reference: string): Promise<
  | { ok: true; amountPaid: number; currency: string; paidAt: string | null }
  | { ok: false; message: string }
> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) {
    return { ok: false, message: "PAYSTACK_SECRET_KEY is not configured." };
  }

  const res = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
      cache: "no-store",
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    status?: boolean;
    message?: string;
    data?: { status?: string; amount?: number; currency?: string; paid_at?: string };
  };

  if (!res.ok || !data.status || data.data?.status !== "success") {
    return {
      ok: false,
      message: data.message || "Payment has not been completed yet.",
    };
  }

  return {
    ok: true,
    amountPaid: (data.data.amount || 0) / 100,
    currency: data.data.currency || "NGN",
    paidAt: data.data.paid_at || null,
  };
}
