import type { RequestHandler } from "express";
import { verifyToken } from "../utils/token.utils.js";

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];

  if (!token) {
    res.status(401).json({})
    return;
  }

  try {
    const payload = await verifyToken(token);

    if (!payload.sub) {
      res.status(401).json({})
      return
    }

    res.locals.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({})
  }
} 
