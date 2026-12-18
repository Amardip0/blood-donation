import { useEffect, useState } from "react";
import { Building2, Check, ChevronLeft, ChevronRight, Droplet, Loader2, MapPin, Phone, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { groups, toneForGroup } from "../lib/blood";
import LocationFilterBar from "./LocationFilterBar";

export default function InventoryView({ user, stock, hospitals, search, onStockSaved, onNotice }) {
  const canEdit = user && ["hospital", "admin"].includes(user.role);
  const [myStock, setMyStock] = useState(groups.map((g) => ({ group: g, units: 0 })));
  const [selectedHospitalId, setSelectedHospitalId] = useState("");
  const [savingGroup, setSavingGroup] = useState("");
  const [savedGroup, setSavedGroup] = useState("");
  const [filterGroup, setFilterGroup] = useState("ALL");
  const [loc, setLoc] = useState({ state: "", district: "", taluka: "" });
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [loc.state, loc.district, loc.taluka, filterGroup, search]);

  useEffect(() => {
    if (!canEdit) return;
    const targetId = user.role === "admin" ? selectedHospitalId : "";
    const qs = targetId ? `?hospitalId=${encodeURIComponent(targetId)}` : "";
    api(`/inventory/mine${qs}`)
      .then((res) => {
        if (res.stock) setMyStock(res.stock);
      })
      .catch(() => {});
  }, [canEdit, user?.id, user?.role, selectedHospitalId]);

  async function saveUnits(group, units) {
    const clean = Math.max(0, Math.min(10000, Number(units) || 0));
    setMyStock((old) => old.map((x) => (x.group === group ? { ...x, units: clean } : x)));
    if (!canEdit) return;
    setSavingGroup(group);
    try {
      const payload = { units: clean };
      if (user.role === "admin" && selectedHospitalId) payload.hospitalId = selectedHospitalId;
      const res = await api(`/inventory/${encodeURIComponent(group)}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
      if (res.byGroup) onStockSaved(res.byGroup);
      setSavedGroup(group);
      setTimeout(() => setSavedGroup((cur) => (cur === group ? "" : cur)), 1500);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setSavingGroup("");
    }
  }

  const totalUnits = stock.reduce((n, x) => n + x.units, 0);
  const q = search.trim().toLowerCase();

  const filteredHospitals = hospitals.filter((h) => {
    if (loc.state && (h.state || "").toLowerCase() !== loc.state.toLowerCase()) return false;
    if (loc.district && (h.district || "").toLowerCase() !== loc.district.toLowerCase()) return false;
    if (loc.taluka && !`${h.taluka || ""} ${h.city || ""}`.toLowerCase().includes(loc.taluka.toLowerCase())) return false;
    if (q && !`${h.name} ${h.address} ${h.city} ${h.district} ${h.state} ${h.pincode}`.toLowerCase().includes(q)) return false;
    if (filterGroup !== "ALL" && !(h.stock?.[filterGroup] > 0)) return false;
    return true;
  });

  const perPage = 12;
  const totalPages = Math.max(1, Math.ceil(filteredHospitals.length / perPage));
  const pagedHospitals = filteredHospitals.slice((page - 1) * perPage, page * perPage);

  return (
    <div className="stack-gap">
      {canEdit && (
        <section className="panel inventory-page">
          <div className="panel-head wrap">
            <div>
              <h3>{user.role === "admin" ? "Manage hospital stock" : "Your blood bank inventory"}</h3>
              <p>Changes save directly to MongoDB and broadcast to the live network.</p>
            </div>
            <div className="head-controls">
              {user.role === "admin" && hospitals.length > 0 && (
                <select
                  className="compact-select"
                  value={selectedHospitalId}
                  onChange={(e) => setSelectedHospitalId(e.target.value)}
                  aria-label="Select hospital"
                >
                  <option value="">My admin account</option>
                  {hospitals.slice(0, 60).map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              )}
              <span className="date-chip">
                {myStock.reduce((n, x) => n + x.units, 0)} hospital units
              </span>
            </div>
          </div>

          <div className="inventory-grid">
            {myStock.map((s) => (
              <div className="inventory-card pixel-dots" key={s.group}>
                <div className="inventory-card-head">
                  <span className={`blood-badge ${toneForGroup(s.group)}`}>{s.group}</span>
                  <span className={s.units < 10 ? "low-stock" : "stock-ok"}>
                    {savingGroup === s.group ? (
                      <Loader2 size={12} className="spin" />
                    ) : savedGroup === s.group ? (
                      <span className="saved-pill"><Check size={12} /> Saved</span>
                    ) : s.units < 10 ? (
                      "Restock needed"
                    ) : (
                      "In stock"
                    )}
                  </span>
                </div>
                <strong className="inventory-number">
                  {s.units}
                  <small> units</small>
                </strong>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.min(100, s.units)}
                  onChange={(e) => saveUnits(s.group, Number(e.target.value))}
                  aria-label={`${s.group} units slider`}
                />
                <div className="range-labels">
                  <span>0 units</span>
                  <span>100+ units</span>
                </div>
                <div className="inventory-actions">
                  <button type="button" onClick={() => saveUnits(s.group, Math.max(0, s.units - 1))} aria-label={`Decrease ${s.group}`}>
                    −
                  </button>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    className="unit-input"
                    value={s.units}
                    onChange={(e) => saveUnits(s.group, e.target.value)}
                    aria-label={`${s.group} exact units`}
                  />
                  <button type="button" onClick={() => saveUnits(s.group, s.units + 1)} aria-label={`Increase ${s.group}`}>
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head wrap">
          <div>
            <h3>Network blood supply &amp; partner banks</h3>
            <p>Total units across approved partner banks ({totalUnits.toLocaleString()} units network-wide)</p>
          </div>
          <div className="filter-pills">
            <button
              type="button"
              className={`pill-btn ${filterGroup === "ALL" ? "active" : ""}`}
              onClick={() => setFilterGroup("ALL")}
            >
              All groups
            </button>
            {groups.map((g) => (
              <button
                type="button"
                key={g}
                className={`pill-btn ${filterGroup === g ? "active" : ""}`}
                onClick={() => setFilterGroup(g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="network-group-strip">
          {stock.map((s) => (
            <div key={s.group} className={`group-stat-card ${filterGroup === s.group ? "highlighted" : ""}`}>
              <span className={`blood-badge ${toneForGroup(s.group)}`}>{s.group}</span>
              <strong>{s.units.toLocaleString()}</strong>
              <small className={s.units < 10 ? "low-stock" : "stock-ok"}>{s.units < 10 ? "Low" : "Ready"}</small>
            </div>
          ))}
        </div>

        <LocationFilterBar value={loc} onChange={setLoc} />

        <div className="subhead-row">
          <h4>Partner hospitals &amp; blood banks ({filteredHospitals.length})</h4>
        </div>

        {pagedHospitals.length === 0 ? (
          <div className="empty-state">
            <span><Building2 size={24} /></span>
            <strong>No matching blood banks</strong>
            <p>Try widening your State, District, Taluka, or blood group filter.</p>
          </div>
        ) : (
          <>
            <div className="hospital-grid">
              {pagedHospitals.map((h) => (
                <div className="hospital-card pixel-dots" key={h.id}>
                  <div className="hospital-card-head">
                    <div>
                      <strong>{h.name}</strong>
                      {h.verified && (
                        <span className="inline-verified">
                          <ShieldCheck size={13} /> Verified
                        </span>
                      )}
                    </div>
                    <Droplet size={16} className="crimson-icon" />
                  </div>
                  {(h.address || h.city) && (
                    <p className="meta-line">
                      <MapPin size={13} /> {[h.taluka || h.city, h.district, h.state].filter(Boolean).join(", ") || h.address}
                      {h.pincode ? ` · PIN ${h.pincode}` : ""}
                    </p>
                  )}
                  {h.phone && (
                    <p className="meta-line">
                      <Phone size={13} /> {h.phone}
                    </p>
                  )}
                  <div className="mini-stock-grid">
                    {groups.map((g) => {
                      const qty = h.stock?.[g] ?? 0;
                      return (
                        <span key={g} className={`mini-stock-chip ${qty === 0 ? "empty" : ""}`}>
                          <b>{g}</b> {qty}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="pagination-row">
                <button
                  type="button"
                  className="small-action"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span>Page {page} of {totalPages} ({filteredHospitals.length} blood banks)</span>
                <button
                  type="button"
                  className="small-action"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
