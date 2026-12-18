
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import salesRoutes from "./modules/sales/sales.routes.js";
import dbRoutes from "./routes/db.routes.js";
import businessRoutes from "./modules/business/business.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import categoryRoutes from "./modules/category/category.routes.js";
import customerRoutes from "./modules/customers/customer.routes.js";
import reportsRoutes from "./modules/reports/reports.routes.js";
import dashboardRoutes from "./modules/dashboard/dashboard.routes.js";
import transactionRoutes from "./modules/transactions/transaction.routes.js";
import priceGuardRoutes from "./modules/price-guard/priceGuard.routes.js";
import employeesRoutes from "./modules/employees/employees.routes.js";
import billingRoutes from "./modules/billing/billing.routes.js";
import { paystackWebhookController } from "./modules/billing/billing.controller.js";
import swaggerSpec from "./config/swagger.js";


const app = express();

const developmentOrigins =
  process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:5173", "http://localhost:5174"];

const configuredOrigins = (process.env.FRONTEND_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = [
  ...new Set([...developmentOrigins, ...configuredOrigins]),
];

// ==========================================
// SECURITY MIDDLEWARE
// ==========================================

app.use(helmet());

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

// ==========================================
// REQUEST PARSING
// ==========================================

app.post(
  "/api/billing/webhook",
  express.raw({ type: "application/json" }),
  paystackWebhookController,
);
app.use(express.json());

app.use(cookieParser());

// ==========================================
// HTTP REQUEST LOGGING
// ==========================================

app.use(morgan("dev"));

// ==========================================
// SWAGGER API DOCUMENTATION
// ==========================================

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec),
);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "BizPoint API is running successfully!",
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// DATABASE ROUTES
// ==========================================

app.use("/api/db", dbRoutes);

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

// ==========================================
// BILLING ROUTES
// ==========================================

app.use("/api/billing", billingRoutes);

// ==========================================
// BUSINESS ROUTES
// ==========================================

app.use("/api/business", businessRoutes);
app.use(
  "/api/business/:businessId/reports",
  reportsRoutes,
);
app.use("/api/business/:businessId/dashboard", dashboardRoutes);

// ==========================================
// CATEGORY ROUTES
// ==========================================

app.use(
  "/api/business/:businessId/categories",
  categoryRoutes,
);

// ==========================================
// CUSTOMER ROUTES
// ==========================================

app.use(
  "/api/business/:businessId/customers",
  customerRoutes,
);

// ==========================================
// EMPLOYEE ROUTES
// ==========================================

app.use(
  "/api/business/:businessId/employees",
  employeesRoutes,
);

// ==========================================
// PRICE GUARD ROUTES
// ==========================================

app.use(
  "/api/business/:businessId/price-guard",
  priceGuardRoutes,
);


// ==========================================
// SALES ROUTES
// ==========================================

app.use(
  "/api/business/:businessId/sales",
  salesRoutes,
);

// ==========================================
// TRANSACTION ROUTES
// ==========================================

app.use(
  "/api/business/:businessId/transactions",
  transactionRoutes,
);

// ==========================================
// SERVER CONFIGURATION
// ==========================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`BizPoint API running on http://localhost:${PORT}`);
});

