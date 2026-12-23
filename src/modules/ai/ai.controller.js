import { GoogleGenerativeAI } from "@google/generative-ai";
import { getDB } from "../../config/db.js";

export const recommendProducts = async (req, res) => {
  try {
    const db = getDB();
    const rawQuery =
      typeof req.body?.query === "string" ? req.body.query.trim() : "";

    if (!rawQuery) {
      return res.status(400).json({
        success: false,
        message: "Please describe what digital product you are looking for.",
      });
    }

    const userQuery = rawQuery.slice(0, 500);

    // Fetch approved products catalog
    const products = await db
      .collection("products")
      .find({ status: "approved" })
      .sort({ totalSales: -1 })
      .limit(30)
      .project({
        _id: 1,
        name: 1,
        category: 1,
        shortDescription: 1,
        price: 1,
        discountPrice: 1,
        tags: 1,
        fileType: 1,
        thumbnail: 1,
        averageRating: 1,
        sellerName: 1,
      })
      .toArray();

    if (products.length === 0) {
      return res.json({
        success: true,
        source: "catalog",
        summary: "No approved products are available in the marketplace yet.",
        recommendations: [],
      });
    }

    const getEffectivePrice = (p) => {
      const hasValidDiscount =
        p.discountPrice !== null &&
        p.discountPrice !== undefined &&
        p.discountPrice !== "" &&
        Number(p.discountPrice) < Number(p.price);

      return hasValidDiscount ? Number(p.discountPrice) : Number(p.price);
    };

    const catalogSummary = products.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      category: p.category,
      price: getEffectivePrice(p),
      fileType: p.fileType,
      tags: p.tags || [],
      description: p.shortDescription || "",
    }));

    // Fallback helper if GEMINI_API_KEY is missing or API errors
    const fallbackMatch = () => {
      const terms = [
        ...new Set(
          userQuery
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 2)
        ),
      ];

      const scored = products
        .map((p) => {
          const text = `${p.name || ""} ${p.category || ""} ${p.shortDescription || ""} ${p.fileType || ""} ${(p.tags || []).join(" ")}`.toLowerCase();
          const score = terms.reduce(
            (acc, term) => acc + (text.includes(term) ? 1 : 0),
            0
          );
          return { product: p, score };
        })
        .sort((a, b) => b.score - a.score);

      const matched = scored.filter((s) => s.score > 0).slice(0, 4);
      const recommendations =
        matched.length > 0
          ? matched.map((s) => s.product)
          : scored.slice(0, 4).map((s) => s.product);

      const summary =
        matched.length > 0
          ? `Here are the top matches from PixelMart for "${userQuery}".`
          : `No exact match found for "${userQuery}". Here are our most popular approved assets instead.`;

      return res.json({
        success: true,
        source: "smart-match",
        summary,
        recommendations,
      });
    };

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return fallbackMatch();
    }

    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const modelName = (
        process.env.GEMINI_MODEL || "gemini-2.0-flash"
      ).trim();
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
        },
      });

      const prompt = `You are PixelMart's AI product discovery assistant.
User query: ${JSON.stringify(userQuery)}

Available approved digital products JSON:
${JSON.stringify(catalogSummary)}

Select up to 4 most relevant product IDs from the list above, ordered from best match to least.
If nothing matches closely, return an empty productIds array and explain briefly.
Respond STRICTLY in valid JSON with no markdown fences:
{"summary": "Short 1-2 sentence helpful recommendation explanation", "productIds": ["id1", "id2"]}`;

      const result = await model.generateContent(prompt);
      const rawText = result.response.text().trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return fallbackMatch();
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const recommendedIds = Array.isArray(parsed.productIds)
        ? [...new Set(parsed.productIds.map((id) => String(id).trim()))]
        : [];

      const productMap = new Map(
        products.map((p) => [p._id.toString(), p])
      );
      const recommendations = recommendedIds
        .map((id) => productMap.get(id))
        .filter(Boolean)
        .slice(0, 4);

      if (recommendations.length === 0) {
        return fallbackMatch();
      }

      return res.json({
        success: true,
        source: "gemini-ai",
        summary:
          parsed.summary || "Recommended digital assets based on your request:",
        recommendations,
      });
    } catch (aiErr) {
      console.error("Gemini AI error, using fallback:", aiErr?.message || aiErr);
      return fallbackMatch();
    }
  } catch (error) {
    console.error("recommendProducts error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to generate AI recommendations.",
    });
  }
};