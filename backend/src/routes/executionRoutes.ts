
import { Router } from "express";

import {
  executeCode,
  getExecutionEvents,
  stopExecution,
} from "../controllers/executionControllers.js";

const router = Router();

router.post("/", executeCode);

router.get("/:id/events", getExecutionEvents);

router.post("/:id/stop", stopExecution);

export default router;
