require("dotenv").config();
const dns = require("dns");
// Some hosts (Render included) route outbound IPv6 to nowhere, so an SMTP
// connection to a host that resolves AAAA first (e.g. Gmail) hangs instead of
// failing — preferring IPv4 here avoids that class of silent timeout.
if (typeof dns.setDefaultResultOrder === "function") dns.setDefaultResultOrder("ipv4first");
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const mongoSanitize = require("express-mongo-sanitize");
const hpp = require("hpp");
const compression = require("compression");
const jwt = require("jsonwebtoken");
const connectDB = require("./config/db");
const { fileFilter, generateSecureFilename, MAX_FILE_SIZE } = require("./middleware/upload");
const { sanitizeRequestBody, sanitizeQueryParams } = require("./middleware/validation");
const { detectMaliciousPayload, securityLogger } = require("./middleware/security");
const { canAccessRef } = require("./controllers/fileController");
const { classifyUploadPath } = require("./utils/uploadPath");
const { registerConversationHandlers } = require("./sockets/conversationRooms");
const presenceService = require("./services/presenceService");
const { startEmailOutboxWorker } = require("./services/emailOutboxService");
const logger = require("./utils/logger");
const { sendError } = require("./utils/sendError");
const { buildRegisterLimiters } = require("./middleware/registerLimiter");
const { assertUsernameSignupConfig } = require("./utils/usernameSignup");
const { MongoRateLimitStore } = require("./middleware/mongoRateLimitStore");
const RateLimitCounter = require("./models/RateLimitCounter");

const app = express();
const server = http.createServer(app);

// ============ CRASH PROTECTION ============
// Without these, one unawaited rejected promise or a synchronous throw
// outside a try/catch anywhere in the app (a controller, a socket handler, a
// third-party callback) terminates the entire Node process by default,
// dropping every in-flight HTTP request and Socket.IO connection for every
// user until the host restarts it. Logging + a controlled exit (so a process
// manager like Render can restart cleanly) is far safer than letting either
// event go unhandled.
process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { reason: reason instanceof Error ? reason.message : reason });
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception", { error: err.message, stack: err.stack });
  process.exit(1);
});

// ============ CONFIGURATION ============

// With USERNAME_SIGNUP_ENABLED on, refuse to start without a usable code pepper.
// The message names the variable and never prints its value.
try {
  assertUsernameSignupConfig();
} catch (err) {
  logger.error("Invalid configuration", { error: err.message });
  process.exit(1);
}

// Allow multiple origins
const allowedOrigins = (process.env.CLIENT_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowVercelPreviews = process.env.ALLOW_VERCEL_PREVIEWS === "true";

// Scoped to THIS project's own preview deployments (e.g.
// "strampeso-git-branch-team.vercel.app", "strampeso-abc123.vercel.app") —
// trusting bare ".vercel.app" would extend credentialed CORS access to any
// attacker-controlled app on that shared public hosting domain.
// Anyone can name a Vercel project "strampeso-<anything>", so when
// VERCEL_PREVIEW_SCOPE (your Vercel team/account slug) is set, a preview must
// also end in "-<scope>.vercel.app" — a suffix only your own team's
// deployments get. Without it the old, looser pattern still applies.
const vercelPreviewScope = String(process.env.VERCEL_PREVIEW_SCOPE || "").trim().toLowerCase();
const isVercelPreviewOrigin = (origin) => {
  if (!/^https:\/\/strampeso(-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return false;
  return !vercelPreviewScope || origin.toLowerCase().endsWith(`-${vercelPreviewScope}.vercel.app`);
};

// Localhost origins are for development. They stay allowed unless the host
// runs with NODE_ENV=production; ALLOW_LOCALHOST_ORIGINS=true re-enables them.
const allowLocalhostOrigins =
  process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCALHOST_ORIGINS === "true";

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (allowLocalhostOrigins && origin.match(/^http:\/\/localhost:\d+$/)) return true;
  if (allowLocalhostOrigins && origin.match(/^http:\/\/127\.0\.0\.1:\d+$/)) return true;
  return allowVercelPreviews && isVercelPreviewOrigin(origin);
};

// ============ SECURITY MIDDLEWARE ============

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: process.env.NODE_ENV === "production" ? {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "ws://localhost:3000", "ws://localhost:5173"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  } : false,
}));

// ============ RATE LIMITING ============

// Disable request limits locally so development does not get blocked by 429s.
// Gated strictly by this one explicit flag — an unset/misconfigured
// NODE_ENV (empty string, a typo like "prod") must never silently disable
// rate limiting in a real deployment the way a "!== production" check would.
const disableRateLimits = process.env.DISABLE_RATE_LIMITS === "true";

const rateLimitHandler = (req, res, next, options) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.status(options.statusCode).json(options.message);
};

const createLimiter = (options) => {
  if (disableRateLimits) {
    return (req, res, next) => next();
  }

  return rateLimit({
    ...options,
    handler: rateLimitHandler,
  });
};

// Global limiter
// 500/15min is a per-IP budget, but PH mobile carriers (Globe/Smart/DITO) and
// shared office/kiosk networks route many unrelated users through the same
// public IP via carrier-grade NAT — on a public-facing job board like this
// one, that shared budget gets exhausted by other people's traffic long
// before any single visitor has made anywhere near 500 requests themselves.
// Raised well above normal per-user usage so it still catches real abuse
// without routinely tripping on legitimate shared-IP traffic.
const globalLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  message: { message: "Too many requests from this IP, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Successful-sign-up limiter (see middleware/registerLimiter.js).
const registerLimiter = buildRegisterLimiters(
  createLimiter,
  (name) => new MongoRateLimitStore({ model: RateLimitCounter, name })
);

// Auth limiter
const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: { message: "Too many authentication attempts, please try again later." },
  skipSuccessfulRequests: true,
});

// Admin limiter
const adminLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { message: "Too many admin requests, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Search-suggestion limiter: fired while typing, so the budget is per-minute and generous
const suggestLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: { message: "Too many search suggestions requested, please slow down." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Upload limiter
const uploadLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { message: "Too many upload attempts. Please try again later." },
});

app.use(mongoSanitize());
app.use(hpp());
app.use(compression());

// Files go through multer, not these parsers, so JSON/form bodies never need
// 10 MB; a smaller cap makes oversized-body DoS cheaper to absorb.
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use(sanitizeRequestBody);
app.use(sanitizeQueryParams);
app.use(detectMaliciousPayload);
app.use(securityLogger);

// CORS
app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
        return;
      }
      logger.warn("CORS blocked", { origin });
      callback(new Error("CORS blocked for this origin"));
    },
    credentials: true,
    optionsSuccessStatus: 200,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  })
);

app.options("*", cors());

app.set("trust proxy", 1);

app.use("/api", globalLimiter);
app.use("/api/v1/admin", adminLimiter);
app.use("/api/admin", adminLimiter);
app.use("/api/v1/superadmin", adminLimiter);
app.use("/api/superadmin", adminLimiter);
app.use("/api/v1/auth/login", authLimiter);
app.use("/api/v1/auth/register", authLimiter);
app.use("/api/v1/auth/forgot-password", authLimiter);
app.use("/api/v1/auth/reset-password", authLimiter);
app.use("/api/v1/auth/google", authLimiter);
app.use("/api/v1/auth/email-change", authLimiter);
app.use("/api/v1/auth/verify-email", authLimiter);

// ============ FILE UPLOAD CONFIGURATION ============

const fs = require("fs");
const uploadDirs = ["uploads/profiles", "uploads/jobs", "uploads/resumes", "uploads/news", "uploads/temp"];
// fs.promises (not the *Sync variants) so creating these doesn't block the
// event loop during startup. Fire-and-forget is safe here: the directories
// only need to exist by the time an actual upload request arrives, which
// can't happen before server.listen() further down — long after this
// resolves in practice.
Promise.all(
  uploadDirs.map((dir) =>
    fs.promises
      .mkdir(path.join(__dirname, dir), { recursive: true, mode: 0o755 })
      .catch((err) => logger.error("Failed to create upload directory", { dir, error: err.message }))
  )
);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let uploadPath = "uploads/temp";
    if (req.uploadType === "profile") uploadPath = "uploads/profiles";
    if (req.uploadType === "job") uploadPath = "uploads/jobs";
    if (req.uploadType === "resume") uploadPath = "uploads/resumes";
    cb(null, path.join(__dirname, uploadPath));
  },
  filename: (req, file, cb) => {
    const secureFilename = generateSecureFilename(file);
    req.uploadedFiles = req.uploadedFiles || [];
    req.uploadedFiles.push({
      original: file.originalname,
      secure: secureFilename,
      mimetype: file.mimetype,
      size: file.size,
    });
    cb(null, secureFilename);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter: fileFilter,
});

app.post("/api/v1/users/upload-profile-image", uploadLimiter, (req, res, next) => {
  req.uploadType = "profile";
  next();
});

app.post("/api/v1/jobs/:id/attachment", uploadLimiter, (req, res, next) => {
  req.uploadType = "job";
  next();
});

app.post("/api/v1/users/upload-resume", uploadLimiter, (req, res, next) => {
  req.uploadType = "resume";
  next();
});

app.use("/uploads", async (req, res, next) => {
  // Decode once and check the same path express.static will serve: an earlier
  // version tested ".." after normalising (too late to see it) and matched the
  // public folders with includes() on the raw path, so
  // /uploads/profiles/%2e%2e/ids/<file> skipped every check below.
  const classified = classifyUploadPath(req.path);
  if (!classified.ok) {
    return res.status(403).json({ message: "Invalid file path" });
  }
  const requestedPath = classified.normalized;

  // Profile pictures, news announcement images and employer cover images are
  // public assets (an <img> tag cannot send a Bearer token).
  if (classified.isPublic) {
    return next();
  }

  const token = req.headers.authorization?.split(" ")[1];
  if (!token) {
    return res.status(403).json({ message: "Access denied" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.scope) return res.status(403).json({ message: "Access denied" });
  } catch {
    return res.status(403).json({ message: "Access denied" });
  }

  try {
    const User = require("./models/User");
    const user = await User.findById(decoded.id).select("role isActive tokenVersion");
    if (!user || user.isActive === false) {
      return res.status(403).json({ message: "Access denied" });
    }
    if ((decoded.tokenVersion || 0) !== (user.tokenVersion || 0)) {
      return res.status(403).json({ message: "Access denied" });
    }

    // A valid token alone used to be enough to reach any non-public file here
    // (any authenticated user, any file). This mirrors the same ownership
    // check the signed-URL path (fileController.getSignedUrl) already
    // enforces, so this legacy local-storage static route can't grant a
    // wider audience than that one does for the exact same files.
    const ref = `/uploads${requestedPath}`;
    const allowed = await canAccessRef(ref, { id: decoded.id, role: user.role });
    if (!allowed) {
      return res.status(403).json({ message: "Access denied" });
    }
    await require("./controllers/fileController").auditIdAccess(ref, { ...req, user: { id: decoded.id, role: user.role } });
  } catch {
    return res.status(403).json({ message: "Access denied" });
  }

  next();
});

app.use("/uploads", express.static(path.join(__dirname, "uploads"), {
  maxAge: "7d",
  setHeaders: (res, filePath) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!filePath.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
      res.setHeader("Content-Disposition", "attachment");
    }
  },
}));

// ============ DATABASE CONNECTION ============

(async () => {
  await connectDB();

  // ============ ROUTES ============
  console.log("📁 Loading route files...");
  
  const authRoutes = require("./routes/authRoutes");
  const accountRecoveryRoutes = require("./routes/accountRecoveryRoutes");
  const { startRecoveryMaintenanceWorker } = require("./services/recoveryMaintenanceService");
  const { startPurgeWorker } = require("./services/purgeWorker");
  console.log("✅ Auth routes loaded");
  
  const jobRoutes = require("./routes/jobRoutes");
  console.log("✅ Job routes loaded");
  
  const employerRoutes = require("./routes/employerRoutes");
  console.log("✅ Employer routes loaded");
  
  const adminRoutes = require("./routes/adminRoutes");
  console.log("✅ Admin routes loaded");

  const superadminRoutes = require("./routes/superadminRoutes");
  console.log("✅ Superadmin routes loaded");
  
  const messageRoutes = require("./routes/messageRoutes");
  console.log("✅ Message routes loaded");
  
  const userRoutes = require("./routes/userRoutes");
  console.log("✅ User routes loaded");

  // --- NEW: Recommendation routes ---
  const recommendationRoutes = require("./routes/recommendationRoutes");
  console.log("✅ Recommendation routes loaded");

  const notificationRoutes = require("./routes/notificationRoutes");
  console.log("✅ Notification routes loaded");

  const followRoutes = require("./routes/followRoutes");
  console.log("✅ Follow routes loaded");

  const jobLikeRoutes = require("./routes/jobLikeRoutes");
  console.log("✅ Job Like routes loaded");

  const newsRoutes = require("./routes/newsRoutes");
  console.log("✅ News routes loaded");

  const newsLikeRoutes = require("./routes/newsLikeRoutes");
  console.log("✅ News Like routes loaded");

  const fileRoutes = require("./routes/fileRoutes");
  console.log("✅ File routes loaded");

  const reportRoutes = require("./routes/reportRoutes");
  console.log("✅ Report routes loaded");

  const appealRoutes = require("./routes/appealRoutes");
  console.log("✅ Appeal routes loaded");

  const spesRoutes = require("./routes/spesRoutes");
  console.log("✅ SPES routes loaded");

  const verificationRoutes = require("./routes/verificationRoutes");
  console.log("✅ Verification routes loaded");

  const employerAccountRoutes = require("./routes/employerAccountRoutes");
  console.log("✅ Employer account routes loaded");

  const jobseekerDocumentRoutes = require("./routes/jobseekerDocumentRoutes");
  console.log("✅ Jobseeker document routes loaded");

  const systemOptionRoutes = require("./routes/systemOptionRoutes");
  console.log("✅ System option routes loaded");

  const { publicRouter: bannerTemplatePublicRoutes, superadminRouter: bannerTemplateSuperadminRoutes } = require("./routes/bannerTemplateRoutes");
  const { publicRouter: avatarPresetPublicRoutes, superadminRouter: avatarPresetSuperadminRoutes } = require("./routes/avatarPresetRoutes");
  console.log("✅ Banner template routes loaded");

  const profileRoutes = require("./routes/profileRoutes");
  console.log("✅ Profile view routes loaded");

  const mountApiRoutes = (basePath) => {
    console.log(`📁 Mounting routes at ${basePath}...`);
    
    app.use(`${basePath}/recommendations/jobs/suggest`, suggestLimiter);
    app.use(`${basePath}/auth/login`, authLimiter);
    app.use(`${basePath}/auth/register`, authLimiter);
    app.use(`${basePath}/auth/register`, registerLimiter);
    app.use(`${basePath}/auth/forgot-password`, authLimiter);
    app.use(`${basePath}/auth/reset-password`, authLimiter);
    app.use(`${basePath}/auth/google`, authLimiter);
    app.use(`${basePath}/auth/email-change`, authLimiter);
    app.use(`${basePath}/auth/verify-email`, authLimiter);
    
    try {
      app.use(`${basePath}/auth`, authRoutes);
      app.use(`${basePath}/account-recovery-requests`, accountRecoveryRoutes);
      console.log(`✅ ${basePath}/auth mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/auth`, { error: e.message });
    }
    
    try {
      app.use(`${basePath}/jobs`, jobRoutes);
      console.log(`✅ ${basePath}/jobs mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/jobs`, { error: e.message });
    }
    
    try {
      app.use(`${basePath}/employer`, employerRoutes);
      console.log(`✅ ${basePath}/employer mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/employer`, { error: e.message });
    }
    
    try {
      app.use(`${basePath}/admin`, adminRoutes);
      console.log(`✅ ${basePath}/admin mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/admin`, { error: e.message });
    }

    try {
      app.use(`${basePath}/superadmin`, superadminRoutes);
      console.log(`✅ ${basePath}/superadmin mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/superadmin`, { error: e.message });
    }
    
    try {
      app.use(`${basePath}/messages`, messageRoutes);
      console.log(`✅ ${basePath}/messages mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/messages`, { error: e.message });
    }
    
    try {
      app.use(`${basePath}/users`, userRoutes);
      console.log(`✅ ${basePath}/users mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/users`, { error: e.message });
    }

    try {
      app.use(`${basePath}/notifications`, notificationRoutes);
      console.log(`✅ ${basePath}/notifications mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/notifications`, { error: e.message });
    }

    // --- NEW: Mount recommendation routes ---
    try {
      app.use(`${basePath}/recommendations`, recommendationRoutes);
      console.log(`✅ ${basePath}/recommendations mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/recommendations`, { error: e.message });
    }

    // --- NEW: Mount follow routes ---
    try {
      app.use(`${basePath}/follows`, followRoutes);
      console.log(`✅ ${basePath}/follows mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/follows`, { error: e.message });
    }

    // --- NEW: Mount job like routes ---
    try {
      app.use(`${basePath}/job-likes`, jobLikeRoutes);
      console.log(`✅ ${basePath}/job-likes mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/job-likes`, { error: e.message });
    }

    try {
      app.use(`${basePath}/news`, newsRoutes);
      console.log(`✅ ${basePath}/news mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/news`, { error: e.message });
    }

    try {
      app.use(`${basePath}/news-likes`, newsLikeRoutes);
      console.log(`✅ ${basePath}/news-likes mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/news-likes`, { error: e.message });
    }

    try {
      app.use(`${basePath}/files`, fileRoutes);
      console.log(`✅ ${basePath}/files mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/files`, { error: e.message });
    }

    try {
      app.use(`${basePath}/reports`, reportRoutes);
      console.log(`✅ ${basePath}/reports mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/reports`, { error: e.message });
    }

    try {
      app.use(`${basePath}/appeals`, appealRoutes);
      console.log(`✅ ${basePath}/appeals mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/appeals`, { error: e.message });
    }

    try {
      app.use(`${basePath}/spes`, spesRoutes);
      console.log(`✅ ${basePath}/spes mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/spes`, { error: e.message });
    }

    try {
      app.use(`${basePath}/verification`, verificationRoutes);
      console.log(`✅ ${basePath}/verification mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/verification`, { error: e.message });
    }

    try {
      app.use(`${basePath}/system-options`, systemOptionRoutes);
      console.log(`✅ ${basePath}/system-options mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/system-options`, { error: e.message });
    }

    try {
      app.use(`${basePath}/banner-templates`, bannerTemplatePublicRoutes);
      app.use(`${basePath}/superadmin/banner-templates`, bannerTemplateSuperadminRoutes);
      console.log(`✅ ${basePath}/banner-templates mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/banner-templates`, { error: e.message });
    }

    try {
      app.use(`${basePath}/avatar-presets`, avatarPresetPublicRoutes);
      app.use(`${basePath}/superadmin/avatar-presets`, avatarPresetSuperadminRoutes);
      console.log(`✅ ${basePath}/avatar-presets mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/avatar-presets`, { error: e.message });
    }

    try {
      app.use(`${basePath}/profile/government-id`, require("./routes/governmentIdRoutes"));
      console.log(`✅ ${basePath}/profile/government-id mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/profile/government-id`, { error: e.message });
    }

    try {
      app.use(`${basePath}/profiles`, profileRoutes);
      console.log(`✅ ${basePath}/profiles mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/profiles`, { error: e.message });
    }

    try {
      app.use(`${basePath}/employers`, employerAccountRoutes);
      console.log(`✅ ${basePath}/employers mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/employers`, { error: e.message });
    }

    try {
      app.use(`${basePath}/jobseeker/documents`, jobseekerDocumentRoutes);
      console.log(`✅ ${basePath}/jobseeker/documents mounted`);
    } catch (e) {
      logger.error(`Failed to mount ${basePath}/jobseeker/documents`, { error: e.message });
    }

    console.log(`✅ All routes mounted at ${basePath}`);
  };

  mountApiRoutes("/api/v1");
  mountApiRoutes("/api");

  app.locals.upload = upload;

  app.get("/health", (req, res) => {
    res.status(200).json({ 
      status: "ok", 
      timestamp: new Date(),
      uptime: process.uptime()
    });
  });

  // ============ SOCKET.IO ============
  const io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error("CORS blocked for this origin"));
        }
      },
      credentials: true,
      methods: ["GET", "POST"],
      allowedHeaders: ["Content-Type", "Authorization"],
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    transports: ["websocket", "polling"],
    allowEIO3: true,
  });

  app.set("io", io);
  require("./services/socketRevocation").setSocketServer(io);

  // Messenger-style active status (activity tracking, sweep, privacy-aware
  // broadcasts). In memory only; see services/activeStatusService.js.
  const { createActiveStatusService } = require("./services/activeStatusService");
  const activeStatus = createActiveStatusService({
    io,
    User: require("./models/User"),
    Conversation: require("./models/Conversation"),
  });
  app.set("activeStatus", activeStatus);
  activeStatus.start();

  // Socket authentication middleware
  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token;

    if (!token) {
      logger.warn("Socket connection attempt without token");
      return next(new Error("Authentication required"));
    }

    try {
      const jwt = require("jsonwebtoken");
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.scope) return next(new Error("Invalid token"));

      // A password change/reset bumps tokenVersion server-side, invalidating
      // every token signed before it — this closes that same gap for
      // real-time connections, not just REST requests (see middleware/auth.js).
      const User = require("./models/User");
      const user = await User.findById(decoded.id).select("tokenVersion isActive accountStatus");
      if (!user || (decoded.tokenVersion || 0) !== (user.tokenVersion || 0)) {
        return next(new Error("Invalid token"));
      }

      // Mirrors verifyToken's suspended/disabled/deactivated check — a still-
      // unexpired token for an account moderated after it was issued must not
      // be able to open a new real-time connection (REST calls already block
      // this; the socket handshake was the one gap). Reuses the same "Invalid
      // token" message as the tokenVersion check above so the client's
      // existing connect_error handling (which disconnects and stops
      // retrying on that exact string — see SocketContext.jsx) covers this
      // case too, instead of retry-looping forever against a blocked account.
      if (user.isActive === false) {
        return next(new Error("Invalid token"));
      }

      socket.userId = decoded.id;
      socket.userRole = decoded.role;
      console.log(`✅ Socket authenticated for user: ${socket.userId}`);
      next();
    } catch (err) {
      logger.error("Socket authentication error", { error: err.message });
      next(new Error("Invalid token"));
    }
  });

  // Track user connections
  const userConnections = new Map();

  io.on("connection", (socket) => {
    console.log(`✅ User connected: ${socket.userId}`);

    // Join a user-specific room for real-time notifications.
    socket.join(`user:${String(socket.userId)}`);

    // Active status: per-socket activity, aggregated per user. Never throws.
    activeStatus.handleConnection(socket);

    // Track user's active sockets
    if (!userConnections.has(socket.userId)) {
      userConnections.set(socket.userId, new Set());
    }
    userConnections.get(socket.userId).add(socket.id);

    // join/leave_conversation and typing relays. Joining checks that the
    // user is a participant of the conversation (see sockets/conversationRooms.js).
    registerConversationHandlers(socket, {
      Conversation: require("./models/Conversation"),
      presenceService,
      logger,
    });

    // Note: sending a message is handled exclusively via the REST endpoint
    // (POST /messages/conversations/:id/messages -> messageController.sendMessage),
    // which runs through the full validation/sanitization middleware chain,
    // presence-aware notification collapsing, and the correct `user:<id>`
    // room targeting. There is deliberately no socket-based "send_message"
    // path here anymore — a second implementation of the same write path
    // only invites the two to drift out of sync (as happened with room
    // naming and sender population), so ship exactly one.

    socket.on("disconnect", () => {
      console.log(`❌ User disconnected: ${socket.userId}`);
      if (userConnections.has(socket.userId)) {
        userConnections.get(socket.userId).delete(socket.id);
        if (userConnections.get(socket.userId).size === 0) {
          userConnections.delete(socket.userId);
          presenceService.clearUserPresence(socket.userId);
        }
      }
      if (socket.rooms) {
        socket.rooms.forEach((room) => {
          if (room !== socket.id) {
            socket.to(room).emit("user_disconnected", { 
              userId: socket.userId,
              socketId: socket.id 
            });
          }
        });
        socket.rooms.clear();
      }
    });
  });

  // ============ ERROR HANDLING ============
  
  app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ 
          message: `File too large. Max size is ${MAX_FILE_SIZE / 1024 / 1024}MB` 
        });
      }
      if (err.code === "LIMIT_UNEXPECTED_FILE") {
        return res.status(400).json({ message: "Unexpected file field" });
      }
      return res.status(400).json({ message: err.message });
    }
    next(err);
  });

  app.use((err, req, res, next) => {
    logger.error("Server error", { error: err.message, stack: err.stack, path: req.path });

    if (req.uploadedFiles) {
      req.uploadedFiles.forEach((file) => {
        const filePath = path.join(__dirname, "uploads", "temp", file.secure);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      });
    }

    sendError(res, err, "Something went wrong", err.status || 500);
  });

  app.use((req, res) => {
    res.status(404).json({ message: "Route not found" });
  });

  // ============ START SERVER ============
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`\n🚀 Server running on port ${PORT}`);
    console.log(`📡 Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`🔗 API Base URL: http://localhost:${PORT}/api/v1`);
    console.log(`📝 Allowed origins: ${allowedOrigins.join(", ")}`);

    // Background drain of queued notification emails (see
    // services/emailOutboxService.js). Started here — after connectDB()
    // above and with the server actually accepting requests — rather than
    // at module load, so its first tick never races the DB connection.
    // Disable with EMAIL_WORKER_ENABLED=false (e.g. in tests).
    startEmailOutboxWorker();
    startRecoveryMaintenanceWorker();
    startPurgeWorker();

    console.log(`\n✅ All systems ready!\n`);
  });
})();
