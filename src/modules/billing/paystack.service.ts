
import { createHmac, timingSafeEqual } from "node:crypto";

const PAYSTACK_API_URL = "https://api.paystack.co";

export class PaystackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackError";
  }
}

export class PaystackTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackTransportError";
  }
}

interface PaystackResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

export interface PaystackTransaction {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackVerifiedTransaction {
  id: number;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  channel: string;
  paid_at: string | null;
  gateway_response: string;
  customer: {
    email: string;
  };
  authorization?: {
    authorization_code: string;
    reusable: boolean;
    channel: string;
    card_type?: string;
    bank?: string;
    last4?: string;
    exp_month?: string;
    exp_year?: string;
  };
}

export interface PaystackAuthorizationCharge {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  message?: string;
  gateway_response?: string;
}

function getSecretKey(): string {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (!secretKey) {
    throw new PaystackError(
      "Paystack is not configured. Missing PAYSTACK_SECRET_KEY.",
    );
  }

  return secretKey;
}

async function paystackRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const secretKey = getSecretKey();

  let response: Response;

  try {
    response = await fetch(`${PAYSTACK_API_URL}${endpoint}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch (error) {
    throw new PaystackTransportError(
      error instanceof Error
        ? error.message
        : "Unable to reach Paystack.",
    );
  }

  let result: PaystackResponse<T>;

  try {
    result = (await response.json()) as PaystackResponse<T>;
  } catch {
    throw new PaystackTransportError(
      "Paystack returned an unreadable response.",
    );
  }

  if (!response.ok && response.status >= 500) {
    throw new PaystackTransportError(
      result.message ||
        "Paystack server error. Transaction outcome is uncertain.",
    );
  }

  if (!response.ok || !result.status) {
    throw new PaystackError(
      result.message || "Paystack request failed.",
    );
  }

  return result.data;
}

export async function initializePaystackTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
}) {
  return paystackRequest<PaystackTransaction>(
    "/transaction/initialize",
    {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        currency: "NGN",
        reference: input.reference,
        callback_url: input.callbackUrl,
        metadata: input.metadata,
      }),
    },
  );
}

export async function verifyPaystackTransaction(reference: string) {
  return paystackRequest<PaystackVerifiedTransaction>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
    },
  );
}

export async function chargePaystackAuthorization(input: {
  authorizationCode: string;
  email: string;
  amountKobo: number;
  reference: string;
}) {
  return paystackRequest<PaystackAuthorizationCharge>(
    "/transaction/charge_authorization",
    {
      method: "POST",
      body: JSON.stringify({
        authorization_code: input.authorizationCode,
        email: input.email,
        amount: input.amountKobo,
        reference: input.reference,
        currency: "NGN",
      }),
    },
  );
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  signature: string | undefined,
): boolean {
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) {
    return false;
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (!secretKey) {
    return false;
  }

  const expectedSignature = createHmac("sha512", secretKey)
    .update(rawBody)
    .digest("hex");

  const received = Buffer.from(signature, "hex");
  const expected = Buffer.from(expectedSignature, "hex");

  return timingSafeEqual(received, expected);
}
