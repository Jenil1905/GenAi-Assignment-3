import express from "express";
import { answerQuestion } from "../services/rag.js";

const router = express.Router();

router.post("/", async (req, res) => {
  const { question, collectionId } = req.body;

  if (!question || !collectionId) {
    return res.status(400).json({ error: "question and collectionId are required." });
  }

  try {
    const result = await answerQuestion(question, collectionId);
    res.json(result);
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: err.message || "Failed to generate answer." });
  }
});

export default router;
