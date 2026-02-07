import { Router, Request, Response } from "express";
import { body, validationResult } from "express-validator";
import { protect } from "../middleware/auth.js";
import User from "../models/User.js";

const router = Router();

router.use(protect);

router.get("/me", async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.user!._id).select("-password").lean();
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    res.json(user);
  } catch (err) {
    console.error("Get me error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.patch(
  "/me",
  [body("selectedClass").optional().trim()],
  async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
      }
      const user = await User.findById(req.user!._id);
      if (!user) {
        res.status(404).json({ message: "User not found" });
        return;
      }
      if (req.body.selectedClass !== undefined)
        user.selectedClass = req.body.selectedClass || null;
      await user.save();
      res.json({
        id: user._id,
        name: user.name,
        email: user.email,
        selectedClass: user.selectedClass,
      });
    } catch (err) {
      console.error("Update me error:", err);
      res.status(500).json({ message: "Server error" });
    }
  }
);

export default router;
