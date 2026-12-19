import { GoogleGenerativeAI } from "@google/generative-ai";
import { getDB } from "../../config/db.js";

export const recommendProducts = async (req, res) => {
  try {
    const db = getDB();
    const { query } = req.body;

    if (!query || !query.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please describe what digital product you are looking for.",
      });
    }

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
        summary: "No approved products are available in the marketplace yet.",
        recommendations: [],
      });
    }

    const catalogSummary = products.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      category: p.category,
      price: p.discountPrice ?? p.price,
      fileType: p.fileType,
      tags: p.tags || [],
      description: p.shortDescription,
    }));

    // Fallback helper if GEMINI_API_KEY is missing or API errors
    const fallbackMatch = () => {
      const terms = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const scored = products
        .map((p) => {
          const text = `${p.name} ${p.category} ${p.shortDescription} ${(p.tags || []).join(" ")}`.toLowerCase();
          const score = terms.reduce((acc, term) => acc + (text.includes(term) ? 1 : 0), 0);
          return { product: p, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((s) => s.product);

      return res.json({
        success: true,
        source: "smart-match",
        summary: `Here are the top matches from PixelMart for "${query.trim()}".`,
        recommendations: scored,
      });
    };

    if (!process.env.GEMINI_API_KEY) {
      return fallbackMatch();
    }

    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

      const prompt = `You are PixelMart's AI product discovery assistant.
User query: "${query.trim()}"

Available approved digital products JSON:
${JSON.stringify(catalogSummary)}

Select up to 4 most relevant product IDs from the list above.
Respond STRICTLY in valid JSON with no markdown fences:
{"summary": "Short 1-2 sentence helpful recommendation explanation", "productIds": ["id1", "id2"]}`;

      const result = await model.generateContent(prompt);
      const rawText = result.response.text().trim().replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(rawText);

      const recommendedIds = Array.isArray(parsed.productIds) ? parsed.productIds : [];
      const recommendations = products.filter((p) =>
        recommendedIds.includes(p._id.toString())
      );

      if (recommendations.length === 0) {
        return fallbackMatch();
      }

      return res.json({
        success: true,
        source: "gemini-ai",
        summary: parsed.summary || "Recommended digital assets based on your request:",
        recommendations,
      });
    } catch (aiErr) {
      console.error("Gemini AI error, using fallback:", aiErr.message);
      return fallbackMatch();
    }
  } catch (error) {
    console.error("recommendProducts error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to generate AI recommendations.",
    });
  }
};