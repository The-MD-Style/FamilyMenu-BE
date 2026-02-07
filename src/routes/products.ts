import { Router, Request, Response } from "express";
import { body, param, validationResult } from "express-validator";
import Product from "../models/Product.js";
import { protect } from "../middleware/auth.js";

const router = Router();

router.use(protect);

/** Toate produsele (vizibile pentru toți – pentru autocomplete la mâncăruri) */
router.get("/", async (req: Request, res: Response): Promise<void> => {
  try {
    const products = await Product.find({}).sort({ name: 1 }).lean();
    res.json(products);
  } catch (err) {
    console.error("List products error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/** Doar produsele utilizatorului curent (pentru pagina „Produse”) */
router.get("/mine", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!._id;
    const products = await Product.find({ user: userId }).sort({ name: 1 }).lean();
    res.json(products);
  } catch (err) {
    console.error("List my products error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

/** Detalii produs – oricine poate vedea (edit/delete doar owner) */
router.get("/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.findOne({ _id: req.params.id }).lean();
    if (!product) {
      res.status(404).json({ message: "Product not found" });
      return;
    }
    res.json(product);
  } catch (err) {
    console.error("Get product error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post(
  "/",
  [
    body("name").trim().notEmpty().withMessage("Name is required"),
    body("description").optional().trim(),
    body("caloriesPer100").isFloat({ min: 0 }).withMessage("Calorii invalide"),
    body("proteinPer100").isFloat({ min: 0 }).withMessage("Proteine invalide"),
    body("fatPer100").isFloat({ min: 0 }).withMessage("Grăsimi invalide"),
    body("carbsPer100").isFloat({ min: 0 }).withMessage("Carbohidrați invalizi"),
  ],
  async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }
      const { name, description, caloriesPer100, proteinPer100, fatPer100, carbsPer100 } = req.body;
      const product = await Product.create({
        name: name.trim(),
        description: (description ?? "").trim(),
        caloriesPer100: Number(caloriesPer100),
        proteinPer100: Number(proteinPer100),
        fatPer100: Number(fatPer100),
        carbsPer100: Number(carbsPer100),
        user: req.user!._id,
      });
      res.status(201).json(product);
    } catch (err) {
      console.error("Create product error:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.put(
  "/:id",
  [
    param("id").isMongoId(),
    body("name").optional().trim().notEmpty(),
    body("description").optional().trim(),
    body("caloriesPer100").optional().isFloat({ min: 0 }),
    body("proteinPer100").optional().isFloat({ min: 0 }),
    body("fatPer100").optional().isFloat({ min: 0 }),
    body("carbsPer100").optional().isFloat({ min: 0 }),
  ],
  async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }
      const product = await Product.findOne({
        _id: req.params.id,
        user: req.user!._id,
      });
      if (!product) {
        res.status(404).json({ message: "Product not found" });
        return;
      }
      if (req.body.name != null) product.name = req.body.name.trim();
      if (req.body.description != null) product.description = String(req.body.description).trim();
      if (req.body.caloriesPer100 != null) product.caloriesPer100 = Number(req.body.caloriesPer100);
      if (req.body.proteinPer100 != null) product.proteinPer100 = Number(req.body.proteinPer100);
      if (req.body.fatPer100 != null) product.fatPer100 = Number(req.body.fatPer100);
      if (req.body.carbsPer100 != null) product.carbsPer100 = Number(req.body.carbsPer100);
      await product.save();
      res.json(product);
    } catch (err) {
      console.error("Update product error:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

router.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      user: req.user!._id,
    });
    if (!product) {
      res.status(404).json({ message: "Product not found" });
      return;
    }
    await Product.deleteOne({ _id: product._id });
    res.status(204).send();
  } catch (err) {
    console.error("Delete product error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;
