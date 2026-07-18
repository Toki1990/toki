import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini client lazily to prevent crashes if key is missing
let aiClient: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      aiClient = new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
    }
  }
  return aiClient;
}

// Curated suggestions when API key is missing or calls fail
function getCuratedSuggestions(district: string, category: string) {
  const list = [
    {
      name: "Premium Embroidered Panjabi",
      wholesalePrice: 450,
      retailPrice: 850,
      demandScore: 94,
      reason: `There is massive demand for comfortable embroidered panjabis in ${district || "the area"} due to upcoming festivals and seasonal changes.`,
      moq: 12
    },
    {
      name: "Digital Print Three-piece",
      wholesalePrice: 750,
      retailPrice: 1250,
      demandScore: 89,
      reason: `The demand for women's comfortable cotton and organza digital three-pieces in ${district || "Dhaka and major cities"} always remains at the top.`,
      moq: 6
    },
    {
      name: "Wireless Neckband Headphones",
      wholesalePrice: 320,
      retailPrice: 650,
      demandScore: 88,
      reason: `Among the youth, there is very strong demand for affordable Bluetooth neckbands with long battery life and good bass quality.`,
      moq: 10
    },
    {
      name: "Leather Wallet & Belt Combo",
      wholesalePrice: 180,
      retailPrice: 450,
      demandScore: 83,
      reason: `Leather wallet and belt combos are perfect for gifting or personal grooming kits and sell out extremely fast.`,
      moq: 12
    },
    {
      name: "Smart Portable Air Compressor",
      wholesalePrice: 1200,
      retailPrice: 2400,
      demandScore: 81,
      reason: `Demand for portable, easy tire-inflators is steadily rising in ${district || "urban areas"} for motorcyclists and car owners.`,
      moq: 4
    }
  ];

  const categoryLower = (category || "").toLowerCase();
  if (!categoryLower || categoryLower === "all" || categoryLower === "all category") {
    return list.slice(0, 3);
  }
  
  if (categoryLower.includes("cloth") || categoryLower.includes("clothing") || categoryLower.includes("ফ্যাশন")) {
    return list.filter(item => item.name.toLowerCase().includes("panjabi") || item.name.toLowerCase().includes("three-piece"));
  }
  if (categoryLower.includes("elect") || categoryLower.includes("gadget") || categoryLower.includes("গেজেট") || categoryLower.includes("smart")) {
    return list.filter(item => item.name.toLowerCase().includes("headphone") || item.name.toLowerCase().includes("compressor"));
  }
  return list.slice(2, 5);
}

// API routes
app.post("/api/ai-suggestions", async (req: any, res: any) => {
  const { district, category } = req.body;
  const ai = getGeminiClient();
  
  if (!ai) {
    return res.json({
      success: true,
      mode: "curated",
      suggestions: getCuratedSuggestions(district, category)
    });
  }

  try {
    const prompt = `You are a professional retail and ecommerce market researcher specializing in Bangladesh's retail, wholesale, and reseller market.
Provide a list of 3 high-demand products for reselling in the "${district || 'any'}" region, under the "${category || 'All'}" category.
For each product, generate:
1. Product Name (in English)
2. Suggested Wholesale Price in BDT (integer, realistically ৳100 - ৳2500)
3. Suggested Retail Price in BDT (integer, Wholesale + 40% to 120% margin)
4. Estimated Local Demand Score (percentage, integer e.g. 85)
5. Why this is high-demand in ${district || 'Bangladesh'} (Briefly in English, max 2 sentences)
6. Recommended Minimum Order Quantity (MOQ) (integer, multiple of 6 e.g., 6, 12, 18, 24)

Respond STRICTLY in JSON format following this schema:
{
  "products": [
    {
      "name": "Product Name in English",
      "wholesalePrice": 450,
      "retailPrice": 850,
      "demandScore": 92,
      "reason": "English reason",
      "moq": 12
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["products"],
          properties: {
            products: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ["name", "wholesalePrice", "retailPrice", "demandScore", "reason", "moq"],
                properties: {
                  name: { type: Type.STRING },
                  wholesalePrice: { type: Type.INTEGER },
                  retailPrice: { type: Type.INTEGER },
                  demandScore: { type: Type.INTEGER },
                  reason: { type: Type.STRING },
                  moq: { type: Type.INTEGER }
                }
              }
            }
          }
        }
      }
    });

    const text = response.text;
    if (text) {
      const data = JSON.parse(text.trim());
      return res.json({
        success: true,
        mode: "ai",
        suggestions: data.products
      });
    } else {
      throw new Error("Empty response from AI");
    }
  } catch (error) {
    console.error("Gemini API error:", error);
    return res.json({
      success: true,
      mode: "fallback",
      suggestions: getCuratedSuggestions(district, category)
    });
  }
});

// Vite static assets serving setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
