
import type { Request, Response } from "express";

import {
  getExecution,
  startPythonExecution,
  stopPythonExecution,
} from "../execution/executionService.js";
import { ExecutionQueueFullError } from "../execution/executionScheduler.js";
import {
  MAX_SOURCE_CODE_LENGTH,
  MAX_STDIN_LENGTH,
} from "../execution/executionLimits.js";

export async function executeCode(
  req: Request,
  res: Response
) {
  const { code, input } = req.body ?? {};

  if (typeof code !== "string" || !code.trim()) {
    res.status(400).json({
      message: "Please provide valid Python code.",
    });
    return;
  }

  if (code.length > MAX_SOURCE_CODE_LENGTH) {
    res.status(413).json({
      message: `Code must be ${MAX_SOURCE_CODE_LENGTH} characters or fewer.`,
    });
    return;
  }

  if (input !== undefined && typeof input !== "string") {
    res.status(400).json({
      message: "Input must be a string.",
    });
    return;
  }

  if (typeof input === "string" && input.length > MAX_STDIN_LENGTH) {
    res.status(400).json({
      message: `Input must be ${MAX_STDIN_LENGTH} characters or fewer.`,
    });
    return;
  }

  try {
    const result = await startPythonExecution({
      code,
      input,
    });

    res.status(202).json(result);
  } catch (error) {
    if (error instanceof ExecutionQueueFullError) {
      res.status(429).json({ message: error.message });
      return;
    }
    console.error(error);

    res.status(500).json({
      message: "Could not start Python execution.",
    });
  }
}


export function getExecutionEvents(
  req: Request,
  res: Response
) {
  const id = req.params.id;

  if (typeof id !== "string") {
    res.status(400).json({
      message: "Invalid execution ID.",
    });
    return;
  }

  const session = getExecution(id);

  if (!session) {
    res.status(404).json({
      message: "Execution session not found.",
    });
    return;
  }

  res.json({
    executionId: session.id,
    status: session.status,
    events: session.events,
    output: session.output,
    error: session.error,
  });
}



export async function stopExecution(
  req: Request,
  res: Response
) {
  const id = req.params.id;

  if (typeof id !== "string") {
    res.status(400).json({
      message: "Invalid execution ID.",
    });
    return;
  }

  try {
    const session = await stopPythonExecution(id);

    if (!session) {
      res.status(404).json({
        message: "Execution session not found.",
      });
      return;
    }

    res.json({
      executionId: session.id,
      status: session.status,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not stop execution.",
    });
  }
}
