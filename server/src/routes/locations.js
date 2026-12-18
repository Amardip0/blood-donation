import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const router = Router();
const cities = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/cities.json"), "utf8"));

const ALL_STATES = [...new Set(cities.map((c) => c.state).filter(Boolean))].sort((a, b) => a.localeCompare(b));

router.get("/hierarchy", (req, res) => {
  const state = String(req.query.state || "").trim();
  const district = String(req.query.district || "").trim();
  const taluka = String(req.query.taluka || "").trim();

  let scoped = cities;
  if (state) {
    scoped = scoped.filter((c) => c.state?.toLowerCase() === state.toLowerCase());
  }

  const districts = state
    ? [...new Set(scoped.map((c) => c.district).filter(Boolean))].sort((a, b) => a.localeCompare(b))
    : [];

  if (district) {
    scoped = scoped.filter((c) => c.district?.toLowerCase() === district.toLowerCase());
  }

  const talukas = (state || district)
    ? [...new Set(scoped.map((c) => c.taluka || c.name).filter(Boolean))].sort((a, b) => a.localeCompare(b))
    : [];

  let focusPoint = null;
  if (taluka) {
    const match = scoped.find((c) => (c.taluka || c.name).toLowerCase() === taluka.toLowerCase()) || scoped[0];
    if (match) focusPoint = { lat: match.lat, lng: match.lng, zoom: 11, label: match.name, pincode: match.pincode };
  } else if (district && scoped.length > 0) {
    focusPoint = { lat: scoped[0].lat, lng: scoped[0].lng, zoom: 9, label: district };
  } else if (state && scoped.length > 0) {
    const avgLat = scoped.reduce((s, c) => s + c.lat, 0) / scoped.length;
    const avgLng = scoped.reduce((s, c) => s + c.lng, 0) / scoped.length;
    focusPoint = { lat: Number(avgLat.toFixed(4)), lng: Number(avgLng.toFixed(4)), zoom: 7, label: state };
  }

  res.json({
    states: ALL_STATES,
    districts,
    talukas,
    focusPoint
  });
});

export default router;
