import jwt from "jsonwebtoken";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { getAuth } from "../config/auth.js";
import { getDB } from "../config/db.js";

export const buildUserQuery = (id) => {
  const idStr = String(id || "").trim();
  if (/^[0-9a-fA-F]{24}$/.test(idStr) && ObjectId.isValid(idStr)) {
    return { $or: [{ _id: new ObjectId(idStr) }, { _id: idStr }, { id: idStr }] };
  }
  return { $or: [{ _id: idStr }, { id: idStr }] };
};

export const verifyToken = async (req, res, next) => {
  try {
    const db = getDB();
    let userId = null;

    // 1. Check Bearer JWT first (expired/invalid hole cookie/session fallback try korbe)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token && token !== "null" && token !== "undefined") {
        try {
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          userId = decoded.userId || decoded.id || null;
        } catch {
          userId = null;
        }
      }
    }

    // 2. Fallback to Better Auth session cookie
    if (!userId) {
      try {
        const auth = getAuth();
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
        });
        if (session?.user?.id) {
          userId = session.user.id;
        }
      } catch {
        userId = null;
      }
    }

    // 3. Fallback to Better Auth sessionToken in body/header
    // (Vercel cross-site cookie block holeo /api/jwt eta diye kaj korbe)
    if (!userId) {
      const bodyToken =
        typeof req.body?.sessionToken === "string"
          ? req.body.sessionToken
          : "";
      const headerToken =
        typeof req.headers["x-session-token"] === "string"
          ? req.headers["x-session-token"]
          : "";
      const rawSessionToken = (bodyToken || headerToken).trim();

      if (rawSessionToken) {
        const sessionDoc = await db.collection("session").findOne({
          token: rawSessionToken,
        });

        const isNotExpired =
          sessionDoc &&
          (!sessionDoc.expiresAt ||
            new Date(sessionDoc.expiresAt) > new Date());

        if (isNotExpired && sessionDoc.userId) {
          userId = sessionDoc.userId.toString();
        }
      }
    }

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Missing authentication credentials.",
      });
    }

    // 4. Always fetch latest role & status from MongoDB (never trust client)
    const userDoc = await db.collection("user").findOne(buildUserQuery(userId));
    if (!userDoc) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User account not found.",
      });
    }

    if (userDoc.accountStatus === "blocked") {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked by an administrator.",
      });
    }

    req.user = {
      id: userDoc._id.toString(),
      email: userDoc.email,
      name: userDoc.name,
      role: userDoc.role || "buyer",
      accountStatus: userDoc.accountStatus || "active",
      image: userDoc.image || "",
    };

    next();
  } catch (error) {
    console.error("verifyToken error:", error);
    return res.status(500).json({
      success: false,
      message: "Authentication verification failed.",
    });
  }
};

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "Unauthorized." });
  }
  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: `Forbidden: Requires ${allowedRoles.join(" or ")} access.`,
    });
  }
  next();
};

export const verifyAdmin = requireRole("admin");
export const verifySeller = requireRole("seller");
export const verifyBuyer = requireRole("buyer");