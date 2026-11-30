import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import connectDB from "./config/database.js";
import { seedStores } from "./utils/seedStores.js";
import { startSmartDevicePoller } from "./services/smartDeviceService.js";
import { startDailyReportScheduler } from "./services/dailyReportService.js";
import { startAutoAbsentScheduler } from "./services/autoAbsentService.js";

// Route imports
import authRoutes from "./routes/authRoutes.js";
import technicianRoutes from "./routes/technicianRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import billingRoutes from "./routes/billingRoutes.js";
import complaintRoutes from "./routes/complaintRoutes.js";
import equipmentRoutes from "./routes/equipmentRoutes.js";
import statsRoutes from "./routes/statsRoutes.js";
import storeRoutes from "./routes/storeRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import storeApprovalRoutes from "./routes/storeApprovalRoutes.js";
import mcpOAuthRoutes from "./routes/mcpOAuthRoutes.js";
import internalRoutes from "./routes/internalRoutes.js";

// For ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
// CORS: allow only known frontend origins.
// Note: Browser Origin header does NOT include a trailing slash.
const allowedOrigins = new Set(
  [
    process.env.FRONTEND_URL,
    process.env.CORS_ORIGINS,
    "http://localhost:5173",
    "https://cemaintenance.in",
  ]
    .flatMap((value) => (typeof value === "string" ? value.split(",") : []))
    .map((value) => value.trim())
    .filter(Boolean),
);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser clients (curl, server-to-server) that send no Origin.
    if (!origin) return callback(null, true);

    if (allowedOrigins.has(origin)) return callback(null, true);

    return callback(new Error(`CORS blocked for origin: ${origin}`));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Create uploads directory if it doesn't exist
if (!fs.existsSync("uploads")) {
  fs.mkdirSync("uploads", { recursive: true });
}

// Serve uploaded files
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

const startServer = async () => {
  // Connect to MongoDB
  await connectDB();

  // Optional one-time (or safe repeat) seeding of stores.
  // Useful for Render Free tier where Shell access isn't available.
  if (String(process.env.SEED_STORES_ON_START || "").toLowerCase() === "true") {
    try {
      const reactivate =
        String(process.env.SEED_STORES_REACTIVATE || "").toLowerCase() ===
        "true";
      const result = await seedStores({ reactivate });
      console.log(
        `🌱 Stores seeded on start. Created: ${result.createdCount}, Reactivated: ${result.updatedCount}, Total: ${result.totalAll}, Active: ${result.totalActive}`,
      );
    } catch (error) {
      console.error("❌ Store seed on start failed:", error);
    }
  }

  // Background sync of Tuya smart-breaker status and energy logs.
  startSmartDevicePoller();

  // WhatsApp daily summary to admins; catches up any day the cron missed.
  startDailyReportScheduler();

  // Marks absent anyone who missed the check-in window; catches up a missed day.
  startAutoAbsentScheduler();

  // Start server
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`🔗 API: http://localhost:${PORT}/api`);
  });
};

// Health check
app.get("/", (req, res) => {
  res.json({ status: "OK", message: "CMS Backend Server is running" });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "OK", message: "Server is running" });
});

// OAuth discovery for the CMS MCP server (RFC 8414)
app.get("/.well-known/oauth-authorization-server", (req, res) => {
  res.json({
    issuer: process.env.SERVER_URL,
    authorization_endpoint: `${process.env.SERVER_URL}/mcp-oauth/authorize`,
    token_endpoint: `${process.env.SERVER_URL}/mcp-oauth/token`,
    registration_endpoint: `${process.env.SERVER_URL}/mcp-oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  });
});

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/technician", technicianRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/equipment", equipmentRoutes);
app.use("/api/stores", storeRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/store-approval", storeApprovalRoutes);
app.use("/api/internal", internalRoutes);
app.use("/mcp-oauth", mcpOAuthRoutes);

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// Error handler
app.use((error, req, res, next) => {
  console.error("Error:", error.message);
  res.status(error.status || 500).json({
    success: false,
    message: error.message || "Internal server error",
  });
});

startServer();

export default app;
