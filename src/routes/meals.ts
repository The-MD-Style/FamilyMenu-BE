import { Router, Request, Response } from "express";
import { body, param, validationResult } from "express-validator";
import multer from "multer";
import mongoose from "mongoose";
import Meal, { MEAL_TAGS, type MealTag, type IMealIngredient, type INutritionPer100g } from "../models/Meal.js";
import Product, { type IProduct } from "../models/Product.js";
import { protect } from "../middleware/auth.js";
import {
  uploadToCloudinary,
  deleteFromCloudinary,
} from "../config/cloudinary.js";

function parseMealIngredients(value: unknown): IMealIngredient[] {
  let arr: unknown[] = [];
  if (Array.isArray(value)) arr = value;
  else if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      arr = Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  const out: IMealIngredient[] = [];
  for (const v of arr) {
    if (v && typeof v === "object" && "productId" in v && "productName" in v && "quantityG" in v) {
      const q = Number((v as { quantityG: unknown }).quantityG);
      if (!Number.isFinite(q) || q <= 0) continue;
      const id = (v as { productId: unknown }).productId;
      const name = String((v as { productName: unknown }).productName).trim();
      if (!name) continue;
      out.push({
        productId: mongoose.Types.ObjectId.isValid(String(id)) ? new mongoose.Types.ObjectId(String(id)) : new mongoose.Types.ObjectId(),
        productName: name,
        quantityG: q,
      });
    }
  }
  return out;
}

async function computeNutritionForMeal(
  ingredients: IMealIngredient[]
): Promise<{ totalWeightG: number; nutritionPer100g: INutritionPer100g | null }> {
  if (ingredients.length === 0) {
    return { totalWeightG: 0, nutritionPer100g: null };
  }
  const ids = ingredients.map((i) => i.productId);
  const products = await Product.find({ _id: { $in: ids } }).lean();
  type ProductLean = Pick<IProduct, "_id" | "caloriesPer100" | "proteinPer100" | "fatPer100" | "carbsPer100">;
  const map = new Map<string, ProductLean>(
    (products as ProductLean[]).map((p: ProductLean) => [p._id.toString(), p])
  );
  let totalCal = 0, totalProtein = 0, totalFat = 0, totalCarbs = 0, totalWeight = 0;
  for (const ing of ingredients) {
    const p = map.get(ing.productId.toString());
    if (!p) continue;
    const factor = ing.quantityG / 100;
    totalCal += p.caloriesPer100 * factor;
    totalProtein += p.proteinPer100 * factor;
    totalFat += p.fatPer100 * factor;
    totalCarbs += p.carbsPer100 * factor;
    totalWeight += ing.quantityG;
  }
  if (totalWeight <= 0) {
    return { totalWeightG: 0, nutritionPer100g: null };
  }
  const scale = 100 / totalWeight;
  return {
    totalWeightG: totalWeight,
    nutritionPer100g: {
      calories: Math.round(totalCal * scale * 10) / 10,
      protein: Math.round(totalProtein * scale * 10) / 10,
      fat: Math.round(totalFat * scale * 10) / 10,
      carbs: Math.round(totalCarbs * scale * 10) / 10,
    },
  };
}

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only images are allowed"));
      return;
    }
    cb(null, true);
  },
});

router.use(protect);

/** Toate mâncărurile (pentru pagina principală) */
router.get("/", async (req: Request, res: Response): Promise<void> => {
  try {
    const tagFilter = (req.query.tag as MealTag) || undefined;
    const filter: { tag?: MealTag } = {};
    if (tagFilter && MEAL_TAGS.includes(tagFilter)) filter.tag = tagFilter;
    const meals = await Meal.find(filter).sort({ createdAt: -1 }).lean();
    res.json(meals);
  } catch (err) {
    console.error("List meals error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/** Doar mâncărurile utilizatorului curent */
router.get("/mine", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!._id;
    const tagFilter = (req.query.tag as MealTag) || undefined;
    const filter: { user: typeof userId; tag?: MealTag } = { user: userId };
    if (tagFilter && MEAL_TAGS.includes(tagFilter)) filter.tag = tagFilter;
    const meals = await Meal.find(filter).sort({ createdAt: -1 }).lean();
    res.json(meals);
  } catch (err) {
    console.error("List my meals error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/** Detalii meal – oricine poate vedea (edit/delete rămân doar pentru owner) */
router.get("/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    const meal = await Meal.findOne({ _id: req.params.id }).lean();
    if (!meal) {
      res.status(404).json({ message: "Meal not found" });
      return;
    }
    res.json(meal);
  } catch (err) {
    console.error("Get meal error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post(
  "/",
  upload.single("image"),
  [
    body("name").trim().notEmpty().withMessage("Name is required"),
    body("tag").isIn(MEAL_TAGS).withMessage("Invalid tag"),
    body("description").optional().trim(),
    body("class").optional().trim(),
  ],
  async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }
      const { name, description, tag, class: mealClass } = req.body;
      const ingredients = parseMealIngredients(req.body.ingredients);
      const { totalWeightG, nutritionPer100g } = await computeNutritionForMeal(ingredients);
      let imageUrl: string | null = null;
      let imagePublicId: string | null = null;
      if (req.file?.buffer) {
        const result = await uploadToCloudinary(req.file.buffer);
        imageUrl = result.secure_url;
        imagePublicId = result.public_id;
      }
      const meal = await Meal.create({
        name,
        description: description || "",
        tag,
        class: mealClass || req.user!.selectedClass || null,
        ingredients,
        totalWeightG,
        nutritionPer100g,
        imageUrl,
        imagePublicId,
        user: req.user!._id,
      });
      res.status(201).json(meal);
    } catch (err) {
      console.error("Create meal error:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.put(
  "/:id",
  upload.single("image"),
  [
    param("id").isMongoId(),
    body("name").optional().trim().notEmpty(),
    body("tag").optional().isIn(MEAL_TAGS),
    body("description").optional().trim(),
    body("class").optional().trim(),
  ],
  async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }
      const meal = await Meal.findOne({
        _id: req.params.id,
        user: req.user!._id,
      });
      if (!meal) {
        res.status(404).json({ message: "Meal not found" });
        return;
      }
      if (req.body.name != null) meal.name = req.body.name;
      if (req.body.tag != null) meal.tag = req.body.tag;
      if (req.body.description != null) meal.description = req.body.description;
      if (req.body.class != null) meal.class = req.body.class;
      if (req.body.ingredients !== undefined) {
        meal.ingredients = parseMealIngredients(req.body.ingredients);
        const { totalWeightG, nutritionPer100g } = await computeNutritionForMeal(meal.ingredients);
        meal.totalWeightG = totalWeightG;
        meal.nutritionPer100g = nutritionPer100g;
      }
      if (req.file?.buffer) {
        if (meal.imagePublicId) await deleteFromCloudinary(meal.imagePublicId);
        const result = await uploadToCloudinary(req.file.buffer);
        meal.imageUrl = result.secure_url;
        meal.imagePublicId = result.public_id;
      } else if (req.body.removeImage === "true" || req.body.removeImage === true) {
        if (meal.imagePublicId) {
          await deleteFromCloudinary(meal.imagePublicId);
          meal.imagePublicId = null;
          meal.imageUrl = null;
        }
      }
      await meal.save();
      res.json(meal);
    } catch (err) {
      console.error("Update meal error:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    const meal = await Meal.findOne({
      _id: req.params.id,
      user: req.user!._id,
    });
    if (!meal) {
      res.status(404).json({ message: "Meal not found" });
      return;
    }
    if (meal.imagePublicId) await deleteFromCloudinary(meal.imagePublicId);
    await Meal.deleteOne({ _id: meal._id });
    res.status(204).send();
  } catch (err) {
    console.error("Delete meal error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
