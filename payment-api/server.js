require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { createClient } = require("@supabase/supabase-js");
const admin = require("firebase-admin");

const app = express();
const PORT = Number(process.env.PORT || 10000);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      "connect-src": ["'self'", ...(supabaseUrl ? [supabaseUrl] : [])]
    }
  }
}));
app.use(cors({
  origin(origin, callback) {
    // Allow server-to-server and local health checks without an Origin header.
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed"));
  }
}));
app.use(express.json({ limit: "20kb" }));
app.use(rateLimit({ windowMs: 60 * 1000, limit: 60 }));
app.use(express.static(path.join(__dirname, "public")));

// Firebase Admin verifies customer identity tokens issued by the existing Pro Tipsters app.
let firebaseAdminReady = false;
try {
  const serviceAccountText = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountText) {
    const serviceAccount = JSON.parse(serviceAccountText);
    if (serviceAccount.private_key) serviceAccount.private_key = serviceAccount.private_key.replace(/\\\\n/g, "\\n");
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    firebaseAdminReady = true;
  }
} catch (error) {
  console.error("Firebase Admin configuration is invalid:", error.message);
}

async function requireFirebaseCustomer(req, res, next) {
  if (!firebaseAdminReady) return res.status(503).json({ error: "Customer authentication is not configured." });
  const match = (req.get("authorization") || "").match(/^Bearer\\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: "Customer sign-in is required." });
  try {
    req.firebaseUser = await admin.auth().verifyIdToken(match[1]);
    return next();
  } catch (_error) {
    return res.status(401).json({ error: "Customer session is invalid or expired." });
  }
}

const supabase = supabaseUrl && supabaseServiceRoleKey
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  : null;

// Verify the Supabase access token and look up the account's server-controlled role.
async function requireAdmin(req, res, next) {
  if (!supabase) {
    return res.status(503).json({ error: "Authentication service is not configured." });
  }

  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: "Sign in is required." });
  }

  try {
    const { data: userData, error: authError } = await supabase.auth.getUser(match[1]);
    if (authError || !userData?.user?.id) {
      return res.status(401).json({ error: "Your session is invalid or expired." });
    }

    const { data: admin, error: adminError } = await supabase
      .from("admin_users")
      .select("user_id, email, role, active")
      .eq("user_id", userData.user.id)
      .eq("active", true)
      .maybeSingle();

    if (adminError) {
      console.error("Admin lookup failed:", adminError.message);
      return res.status(500).json({ error: "Could not verify administrator access." });
    }

    if (!admin || admin.role !== "owner") {
      return res.status(403).json({ error: "Administrator access denied." });
    }

    req.admin = { id: admin.user_id, email: admin.email, role: admin.role };
    return next();
  } catch (error) {
    console.error("Admin authentication failed:", error.message);
    return res.status(500).json({ error: "Administrator authentication failed." });
  }
}

app.get("/", (_req, res) => {
  res.json({
    service: "Pro Tipsters Payment API",
    status: "running",
    note: "Payment endpoints are not enabled until authentication and Daraja credentials are configured."
  });
});

app.get("/health/firebase", (_req, res) => {\n  res.status(firebaseAdminReady ? 200 : 503).json({ status: firebaseAdminReady ? "configured" : "not_configured" });\n});\n\napp.get("/customer/me", requireFirebaseCustomer, (req, res) => {\n  res.json({ authenticated: true, uid: req.firebaseUser.uid, email: req.firebaseUser.email || null });\n});\n\napp.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "pro-tipsters-payment-api" });
});

app.get("/health/database", async (_req, res) => {
  if (!supabase) {
    return res.status(503).json({
      status: "not_configured",
      message: "Supabase server environment variables are missing."
    });
  }

  const { error } = await supabase
    .from("packages")
    .select("id, name, price_kes, duration_days")
    .eq("active", true)
    .limit(1);

  if (error) {
    console.error("Supabase health check failed:", error.message);
    return res.status(503).json({ status: "error", message: "Database connection check failed." });
  }

  return res.json({ status: "ok", database: "connected" });
});

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// Only the public/publishable Supabase key is returned to the browser.
// The service-role key remains exclusively on this server.
app.get("/admin/config", (_req, res) => {
  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).json({ error: "Admin login configuration is incomplete." });
  }
  return res.json({ supabaseUrl, anonKey: supabaseAnonKey });
});

// Protected identity check for the private administrator dashboard.
app.get("/admin/me", requireAdmin, (req, res) => {
  res.json({ authenticated: true, admin: req.admin });
});



// Owner-only package management. Prices and durations are validated server-side.
app.get("/admin/packages", requireAdmin, async (_req, res) => {
  const { data, error } = await supabase
    .from("packages")
    .select("id, name, price_kes, duration_days, active")
    .order("price_kes", { ascending: true });
  if (error) {
    console.error("Package list failed:", error.message);
    return res.status(500).json({ error: "Could not load packages." });
  }
  return res.json({ packages: data || [] });
});

app.put("/admin/packages/:id", requireAdmin, async (req, res) => {
  const { name, price_kes, duration_days, active } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.trim().length > 60 ||
      !Number.isInteger(price_kes) || price_kes < 1 || price_kes > 1000000 ||
      !Number.isInteger(duration_days) || duration_days < 1 || duration_days > 365 ||
      typeof active !== "boolean") {
    return res.status(400).json({ error: "Enter a valid name, price, duration and active status." });
  }
  const { data, error } = await supabase
    .from("packages")
    .update({ name: name.trim(), price_kes, duration_days, active })
    .eq("id", req.params.id)
    .select("id, name, price_kes, duration_days, active")
    .maybeSingle();
  if (error) {
    console.error("Package update failed:", error.message);
    return res.status(500).json({ error: "Could not save package changes." });
  }
  if (!data) return res.status(404).json({ error: "Package not found." });
  return res.json({ package: data, message: "Package saved." });
});


app.get("/admin/jackpot-schedules", requireAdmin, async (_req, res) => {
  const { data, error } = await supabase.from("jackpot_schedules")
    .select("jackpot_code, display_name, max_access_days, closes_at, active").order("jackpot_code");
  if (error) {
    console.error("Jackpot schedule list failed:", error.message);
    return res.status(500).json({ error: "Could not load jackpot schedules." });
  }
  return res.json({ schedules: data || [] });
});

app.put("/admin/jackpot-schedules/:code", requireAdmin, async (req, res) => {
  const { closes_at, active } = req.body || {};
  if (!["midweek", "mega"].includes(req.params.code) ||
      !(closes_at === null || (typeof closes_at === "string" && !Number.isNaN(Date.parse(closes_at)))) ||
      typeof active !== "boolean") {
    return res.status(400).json({ error: "Enter a valid closing date/time and active status." });
  }
  const { data, error } = await supabase.from("jackpot_schedules")
    .update({ closes_at, active, updated_at: new Date().toISOString() })
    .eq("jackpot_code", req.params.code)
    .select("jackpot_code, display_name, max_access_days, closes_at, active").maybeSingle();
  if (error) {
    console.error("Jackpot schedule update failed:", error.message);
    return res.status(500).json({ error: "Could not save jackpot schedule." });
  }
  if (!data) return res.status(404).json({ error: "Jackpot schedule not found." });
  return res.json({ schedule: data, message: "Jackpot schedule saved." });
});


// Owner-only read views. Select only columns confirmed in the database schema.
app.get("/admin/customers", requireAdmin, async (_req, res) => {
  const { data, error } = await supabase.from("customers")
    .select("id, firebase_uid, email, phone, created_at")
    .order("created_at", { ascending: false }).limit(200);
  if (error) {
    console.error("Customer list failed:", error.message);
    return res.status(500).json({ error: "Could not load customers." });
  }
  return res.json({ customers: data || [] });
});

app.get("/admin/payments", requireAdmin, async (_req, res) => {
  const { data, error } = await supabase.from("payments")
    .select("id, customer_id, package_id, phone, amount_kes, checkout_request_id, merchant_request_id, mpesa_receipt, status, created_at, completed_at")
    .order("created_at", { ascending: false }).limit(200);
  if (error) {
    console.error("Payment list failed:", error.message);
    return res.status(500).json({ error: "Could not load payments." });
  }
  return res.json({ payments: data || [] });
});

app.get("/admin/subscriptions", requireAdmin, async (_req, res) => {
  const { data, error } = await supabase.from("subscriptions")
    .select("id, customer_id, package_id, payment_id")
    .limit(200);
  if (error) {
    console.error("Subscription list failed:", error.message);
    return res.status(500).json({ error: "Could not load subscriptions." });
  }
  return res.json({ subscriptions: data || [] });
});


// Daraja sandbox OAuth check. This verifies credentials only; it does not initiate a charge.
app.get("/admin/daraja-check", requireAdmin, async (_req, res) => {
  const required = ["DARAJA_CONSUMER_KEY", "DARAJA_CONSUMER_SECRET", "DARAJA_SHORTCODE", "DARAJA_PASSKEY"];
  const missing = required.filter((key) => !process.env[key]);
  if (process.env.DARAJA_ENV !== "sandbox" || missing.length) {
    return res.status(400).json({ ok: false, error: "Daraja sandbox configuration is incomplete.", missing });
  }
  try {
    const credentials = Buffer.from(
      process.env.DARAJA_CONSUMER_KEY + ":" + process.env.DARAJA_CONSUMER_SECRET
    ).toString("base64");
    const response = await fetch("https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials", {
      headers: { Authorization: "Basic " + credentials }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.access_token) {
      console.error("Daraja OAuth check failed:", result.errorMessage || response.status);
      return res.status(502).json({ ok: false, error: "Safaricom did not accept the sandbox credentials. Check the Consumer Key and Secret." });
    }
    return res.json({ ok: true, message: "Daraja sandbox credentials verified. No payment was initiated." });
  } catch (error) {
    console.error("Daraja OAuth request failed:", error.message);
    return res.status(502).json({ ok: false, error: "Could not reach Safaricom sandbox. Try again shortly." });
  }
});

app.use((err, _req, res, _next) => {
  console.error("Request error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Pro Tipsters Payment API listening on port ${PORT}`);
});
