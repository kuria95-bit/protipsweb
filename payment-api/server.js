require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = Number(process.env.PORT || 10000);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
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

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = supabaseUrl && supabaseServiceRoleKey
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  : null;

app.get("/", (_req, res) => {
  res.json({
    service: "Pro Tipsters Payment API",
    status: "running",
    note: "Payment endpoints are not enabled until authentication and Daraja credentials are configured."
  });
});

app.get("/health", (_req, res) => {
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

app.use((err, _req, res, _next) => {
  console.error("Request error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Pro Tipsters Payment API listening on port ${PORT}`);
});