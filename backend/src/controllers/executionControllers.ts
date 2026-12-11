
import type { Request, Response } from "express";

import {
  getExecution,
  startPythonExecution,
  stopPythonExecution,
} from "../execution/executionService.js";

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

  if (code.length > 20_000) {
    res.status(400).json({
      message: "Code exceeds the maximum allowed length.",
    });
    return;
  }

  if (input !== undefined && typeof input !== "string") {
    res.status(400).json({
      message: "Input must be a string.",
    });
    return;
  }

  if (typeof input === "string" && input.length > 10_000) {
    res.status(400).json({
      message: "Input is too long.",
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
