import jwt from "jsonwebtoken";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { getAuth } from "../config/auth.js";
import { getDB } from "../config/db.js";

const buildUserQuery = (id) => {
  if (ObjectId.isValid(id)) {
    return { $or: [{ _id: new ObjectId(id) }, { _id: id }, { id }] };
  }
  return { $or: [{ _id: id }, { id }] };
};

export const verifyToken = async (req, res, next) => {
  try {
    const db = getDB();
    let userId = null;

    // 1. Check Bearer JWT first
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId || decoded.id;
      } catch (err) {
        return res.status(401).json({
          success: false,
          message:
            err.name === "TokenExpiredError"
              ? "Session token expired. Please log in again."
              : "Invalid authentication token.",
        });
      }
    }

    // 2. Fallback to Better Auth session cookie
    if (!userId) {
      const auth = getAuth();
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (session?.user?.id) {
        userId = session.user.id;
      }
    }

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Missing authentication credentials.",
      });
    }

    // 3. Always fetch latest role & status from MongoDB (never trust client)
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