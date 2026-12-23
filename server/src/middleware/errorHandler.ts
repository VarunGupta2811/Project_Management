import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import multer from "multer";

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    response.status(status).json({
      code: error.code,
      message: error.code === "LIMIT_FILE_SIZE"
        ? "The file exceeds the 10 MB size limit."
        : "The uploaded file is invalid.",
      details: undefined,
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(422).json({
      code: "VALIDATION_ERROR",
      message: "The request contains invalid fields.",
      details: error.flatten(),
    });
    return;
  }

  const status = typeof error.status === "number" ? error.status : 500;
  const code =
    typeof error.code === "string" ? error.code : status === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR";

  if (status === 500) {
    console.error(error);
  }

  response.status(status).json({
    code,
    message: status === 500 ? "An unexpected error occurred." : error.message,
    details: typeof error.details === "object" ? error.details : undefined,
  });
};
