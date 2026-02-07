import mongoose, { Document, Schema } from "mongoose";

export const MEAL_TAGS = ["Dejun", "Pranz", "Cina", "Gustare"] as const;
export type MealTag = (typeof MEAL_TAGS)[number];

export interface IMealIngredient {
  productId: mongoose.Types.ObjectId;
  productName: string;
  quantityG: number;
}

export interface INutritionPer100g {
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
}

export interface IMeal extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  tag: MealTag;
  imageUrl: string | null;
  imagePublicId: string | null;
  class: string | null;
  ingredients: IMealIngredient[];
  totalWeightG: number;
  nutritionPer100g: INutritionPer100g | null;
  user: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const mealIngredientSchema = new Schema<IMealIngredient>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true, trim: true },
    quantityG: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const nutritionPer100gSchema = new Schema<INutritionPer100g>(
  {
    calories: { type: Number, default: 0 },
    protein: { type: Number, default: 0 },
    fat: { type: Number, default: 0 },
    carbs: { type: Number, default: 0 },
  },
  { _id: false }
);

const mealSchema = new Schema<IMeal>(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    tag: { type: String, required: true, enum: MEAL_TAGS },
    imageUrl: { type: String, default: null },
    imagePublicId: { type: String, default: null },
    class: { type: String, default: null },
    ingredients: { type: [mealIngredientSchema], default: [] },
    totalWeightG: { type: Number, default: 0 },
    nutritionPer100g: { type: nutritionPer100gSchema, default: null },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.model<IMeal>("Meal", mealSchema);
