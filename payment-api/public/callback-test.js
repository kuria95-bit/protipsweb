const button = document.getElementById("run");
const output = document.getElementById("results");

async function send(payload) {
  const response = await fetch("/mpesa/callback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  let data;
  try { data = await response.json(); }
  catch (_) { data = { message: "Non-JSON response" }; }
  return { status: response.status, data };
}

button.addEventListener("click", async () => {
  button.disabled = true;
  output.textContent = "Running safe checks…";
  const lines = [];
  try {
    const invalid = await send({ Body: { stkCallback: { ResultCode: 0 } } });
    lines.push("TEST 1 — Invalid callback rejected");
    lines.push("HTTP " + invalid.status + " | " + JSON.stringify(invalid.data));
    lines.push(invalid.status === 400 && invalid.data.ResultDesc === "Invalid callback payload" ? "PASS" : "CHECK RESULT");

    const unknown = await send({ Body: { stkCallback: {
      MerchantRequestID: "SAFE-DRY-RUN",
      CheckoutRequestID: "FAKE-NO-PAYMENT-CHECKOUT-20261204",
      ResultCode: 0,
      ResultDesc: "Simulation only"
    } } });
    lines.push("");
    lines.push("TEST 2 — Fake unknown checkout safely acknowledged");
    lines.push("HTTP " + unknown.status + " | " + JSON.stringify(unknown.data));
    lines.push(unknown.status === 200 && unknown.data.ResultDesc === "Unknown checkout acknowledged" ? "PASS" : "CHECK RESULT");
    lines.push("");
    lines.push("No real payment was initiated. No payment or subscription should have been changed.");
  } catch (error) {
    lines.push("TEST COULD NOT COMPLETE");
    lines.push(String(error));
  }
  output.textContent = lines.join("\n");
  button.disabled = false;
});