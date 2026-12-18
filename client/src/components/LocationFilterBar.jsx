import { useEffect, useState } from "react";
import { MapPin, RotateCcw } from "lucide-react";
import { api } from "../lib/api";

export default function LocationFilterBar({ value, onChange, onFocusPoint, compact = false }) {
  const { state = "", district = "", taluka = "" } = value || {};
  const [options, setOptions] = useState({ states: [], districts: [], talukas: [] });

  useEffect(() => {
    const params = new URLSearchParams();
    if (state) params.set("state", state);
    if (district) params.set("district", district);
    if (taluka) params.set("taluka", taluka);

    api(`/locations/hierarchy?${params.toString()}`)
      .then((res) => {
        setOptions({
          states: res.states || [],
          districts: res.districts || [],
          talukas: res.talukas || []
        });
        if (res.focusPoint && onFocusPoint) {
          onFocusPoint(res.focusPoint);
        }
      })
      .catch(() => {});
  }, [state, district, taluka]);

  return (
    <div className={`location-cascade-bar ${compact ? "compact" : ""}`}>
      <span className="cascade-label">
        <MapPin size={13} /> Location:
      </span>

      <select
        className="compact-select"
        aria-label="Filter by State"
        value={state}
        onChange={(e) => onChange({ state: e.target.value, district: "", taluka: "" })}
      >
        <option value="">All States ({options.states.length})</option>
        {options.states.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>

      <select
        className="compact-select"
        aria-label="Filter by District"
        value={district}
        disabled={!state}
        onChange={(e) => onChange({ state, district: e.target.value, taluka: "" })}
      >
        <option value="">{state ? `All Districts (${options.districts.length})` : "Select State first"}</option>
        {options.districts.map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </select>

      <select
        className="compact-select"
        aria-label="Filter by Taluka"
        value={taluka}
        disabled={!state && !district}
        onChange={(e) => onChange({ state, district, taluka: e.target.value })}
      >
        <option value="">{district ? `All Talukas (${options.talukas.length})` : state ? "Select District / Taluka" : "Select District first"}</option>
        {options.talukas.map((t) => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>

      {(state || district || taluka) && (
        <button
          type="button"
          className="small-action"
          onClick={() => onChange({ state: "", district: "", taluka: "" })}
          title="Reset location filters"
        >
          <RotateCcw size={12} /> Clear
        </button>
      )}
    </div>
  );
}
