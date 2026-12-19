import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const buildUserQuery = (id) => {
  if (ObjectId.isValid(id)) {
    return { $or: [{ _id: new ObjectId(id) }, { _id: id }, { id }] };
  }
  return { $or: [{ _id: id }, { id }] };
};

// GET /api/users/profile
export const getMyProfile = async (req, res) => {
  try {
    const db = getDB();
    const user = await db.collection("user").findOne(buildUserQuery(req.user.id), {
      projection: {
        name: 1,
        email: 1,
        image: 1,
        phone: 1,
        bio: 1,
        role: 1,
        accountStatus: 1,
        wishlist: 1,
        createdAt: 1,
      },
    });
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to load profile." });
  }
};

// PATCH /api/users/profile (Cannot edit role or accountStatus)
export const updateMyProfile = async (req, res) => {
  try {
    const db = getDB();
    const { name, image, phone, bio } = req.body;

    const updates = { updatedAt: new Date() };
    if (name !== undefined && name.trim()) updates.name = name.trim();
    if (image !== undefined) updates.image = image.trim();
    if (phone !== undefined) updates.phone = phone.trim();
    if (bio !== undefined) updates.bio = bio.trim();

    await db.collection("user").updateOne(buildUserQuery(req.user.id), { $set: updates });
    const updated = await db.collection("user").findOne(buildUserQuery(req.user.id), {
      projection: { name: 1, email: 1, image: 1, phone: 1, bio: 1, role: 1, accountStatus: 1 },
    });

    res.json({ success: true, message: "Profile updated successfully.", data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update profile." });
  }
};

// GET /api/users/wishlist
export const getWishlist = async (req, res) => {
  try {
    const db = getDB();
    const user = await db.collection("user").findOne(buildUserQuery(req.user.id));
    const wishlistIds = (user?.wishlist || [])
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (wishlistIds.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const products = await db
      .collection("products")
      .find({ _id: { $in: wishlistIds }, status: "approved" })
      .toArray();

    res.json({ success: true, data: products });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to fetch wishlist." });
  }
};

// POST /api/users/wishlist/:productId (Toggle / Add without duplicates)
export const toggleWishlist = async (req, res) => {
  try {
    const db = getDB();
    const { productId } = req.params;

    if (!ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: "Invalid product ID." });
    }

    const user = await db.collection("user").findOne(buildUserQuery(req.user.id));
    const current = Array.isArray(user?.wishlist) ? user.wishlist : [];
    const exists = current.includes(productId);

    await db.collection("user").updateOne(
      buildUserQuery(req.user.id),
      exists ? { $pull: { wishlist: productId } } : { $addToSet: { wishlist: productId } }
    );

    res.json({
      success: true,
      wishlisted: !exists,
      message: exists ? "Removed from wishlist." : "Added to wishlist.",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to update wishlist." });
  }
};