import mongoose from "mongoose";

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function assertValidObjectId(id, label = "ID") {
  if (!mongoose.isValidObjectId(id)) {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
}
