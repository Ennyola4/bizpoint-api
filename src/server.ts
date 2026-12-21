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
import {
  processScheduledFreeDowngrades,
  processExpiredSubscriptions,
  processDueSubscriptionRenewals,
  reconcilePendingRenewalPayments,
} from "./modules/billing/billing.service.js";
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

app.use("/api/billing",
  billingRoutes
);

// ==========================================
// BUSINESS ROUTES
// ==========================================

app.use("/api/business",
  businessRoutes
);


app.use(
  "/api/business/:businessId/reports",
  reportsRoutes,
);


app.use("/api/business/:businessId/dashboard",
  dashboardRoutes
);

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

const SCHEDULED_DOWNGRADE_INTERVAL = 60 * 1000;

let isProcessingExpiredSubscriptions = false;

async function runExpiredSubscriptions() {
  if (isProcessingExpiredSubscriptions) {
    return;
  }

  isProcessingExpiredSubscriptions = true;

  try {
    const result = await processExpiredSubscriptions();

    if (result.processedCount > 0) {
      console.log(
        `Expired ${result.processedCount} subscription(s) after grace period.`,
      );
    }
  } catch (error) {
    console.error("Subscription expiry processing failed:", error);
  } finally {
    isProcessingExpiredSubscriptions = false;
  }
}

let isProcessingScheduledDowngrades = false;

async function runScheduledDowngrades() {
  if (isProcessingScheduledDowngrades) {
    return;
  }

  isProcessingScheduledDowngrades = true;

  try {
    const result = await processScheduledFreeDowngrades();

    if (result.processedCount > 0) {
      console.log(
        `Processed ${result.processedCount} scheduled Free downgrade(s).`,
      );
    }
  } catch (error) {
    console.error("Scheduled Free downgrade processing failed:", error);
  } finally {
    isProcessingScheduledDowngrades = false;
  }
}

let isReconcilingRenewalPayments = false;

async function runRenewalReconciliation() {
  if (isReconcilingRenewalPayments) {
    return;
  }

  isReconcilingRenewalPayments = true;

  try {
    const result = await reconcilePendingRenewalPayments();

    if (result.checkedCount > 0) {
      console.log(
        `Renewal reconciliation: ${result.successfulCount} successful, ${result.failedCount} failed, ${result.pendingCount} pending, ${result.errorCount} errors.`,
      );
    }
  } catch (error) {
    console.error("Renewal reconciliation failed:", error);
  } finally {
    isReconcilingRenewalPayments = false;
  }
}

let isProcessingDueRenewals = false;

async function runDueSubscriptionRenewals() {
  if (isProcessingDueRenewals) {
    return;
  }

  isProcessingDueRenewals = true;

  try {
    const result = await processDueSubscriptionRenewals();

    if (
      result.pastDueCount > 0 ||
      result.createdCount > 0 ||
      result.successfulCount > 0 ||
      result.failedCount > 0 ||
      result.pendingCount > 0 ||
      result.reviewRequiredCount > 0
    ) {
      console.log(
        `Due renewals: ${result.pastDueCount} moved to PAST_DUE, ${result.createdCount} payment(s) created, ${result.successfulCount} successfully renewed, ${result.failedCount} confirmed failures, ${result.pendingCount} pending, ${result.reviewRequiredCount} requiring manual review.`,
      );
    }
  } catch (error) {
    console.error("Due subscription renewal processing failed:", error);
  } finally {
    isProcessingDueRenewals = false;
  }
}
app.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`BizPoint API running on port ${PORT}`);

  // Process any downgrades that became due while the server was offline.
  void runScheduledDowngrades();

  // Process subscriptions whose grace periods expired while the server was offline.
  void runExpiredSubscriptions();
  void runRenewalReconciliation().then(() => runDueSubscriptionRenewals());

  // Check for newly due downgrades every 60 seconds.
  setInterval(() => {
    void runScheduledDowngrades();
  }, SCHEDULED_DOWNGRADE_INTERVAL);

  // Check for expired subscriptions every 60 seconds.
  setInterval(() => {
    void runExpiredSubscriptions();
  }, SCHEDULED_DOWNGRADE_INTERVAL);

  // Reconcile pending payments, then process due renewals every 60 seconds.
  setInterval(() => {
    void runRenewalReconciliation().then(() => runDueSubscriptionRenewals());
  }, SCHEDULED_DOWNGRADE_INTERVAL);
});






