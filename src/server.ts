
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import dbRoutes from "./routes/db.routes.js";
import businessRoutes from "./modules/business/business.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import swaggerUi from "swagger-ui-express";
import swaggerSpec from "./config/swagger.js";
const app = express();

const developmentOrigins = process.env.NODE_ENV === "production"
  ? []
  : ["http://localhost:5173", "http://localhost:5174"];
const configuredOrigins = (process.env.FRONTEND_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = [...new Set([...developmentOrigins, ...configuredOrigins])];


// Security middleware
app.use(helmet());

// Cross-origin configuration
app.use(cors({
  origin: allowedOrigins,
  credentials: true,
}));

// Parse incoming JSON requests
app.use(express.json());

app.use(cookieParser());

// HTTP request logging
app.use(morgan("dev"));


// Swagger API Documentation
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
// Health check endpoint
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "BizPoint API is running successfully!",
    timestamp: new Date().toISOString(),
  });
});



// Database routes
app.use("/api/db", dbRoutes);

// Authentication routes
app.use("/api/auth", authRoutes);

// Business routes
app.use("/api/business", businessRoutes);

// Server configuration
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`BizPoint API running on http://localhost:${PORT}`);
});
