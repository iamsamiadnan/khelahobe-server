import { config } from "./config";

// https://developer.sslcommerz.com/docs
const sandbox = "https://sandbox.sslcommerz.com";

export async function createSession(fields: Record<string, string>): Promise<string> {
  const response = await fetch(`${sandbox}/gwprocess/v4/api.php`, {
    method: "POST",
    body: new URLSearchParams({
      ...fields,
      store_id: config.sslcommerz.storeId!,
      store_passwd: config.sslcommerz.storePassword!,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const session = await response.json();
  if (session.status !== "SUCCESS" || !session.GatewayPageURL) {
    throw new Error(`SSLCommerz session refused: ${session.failedreason}`);
  }
  return session.GatewayPageURL;
}

export async function isPaymentValid(valId: string, tranId: string, amount: number) {
  const query = new URLSearchParams({
    val_id: valId,
    store_id: config.sslcommerz.storeId!,
    store_passwd: config.sslcommerz.storePassword!,
    format: "json",
  });
  const response = await fetch(`${sandbox}/validator/api/validationserverAPI.php?${query}`, {
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();

  return (
    (result.status === "VALID" || result.status === "VALIDATED") &&
    result.tran_id === tranId &&
    Number(result.currency_amount ?? result.amount) === amount &&
    (result.currency_type ?? result.currency) === "BDT"
  );
}
