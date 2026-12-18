import { useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Lock, MapPin, MessageCircle, Phone, ShieldCheck, Users } from "lucide-react";
import { api } from "../lib/api";
import { groups, toneForGroup, toTelUrl, toWhatsAppUrl } from "../lib/blood";
import LocationFilterBar from "./LocationFilterBar";

export default function DonorNetworkView({ user, search, onOpenRequest }) {
  const [donors, setDonors] = useState([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [bloodGroupFilter, setBloodGroupFilter] = useState("ALL");
  const [compatibilityOnly, setCompatibilityOnly] = useState(false);
  const [targetRecipientGroup, setTargetRecipientGroup] = useState("A+");
  const [loc, setLoc] = useState({ state: "", district: "", taluka: "" });
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [bloodGroupFilter, compatibilityOnly, targetRecipientGroup, loc.state, loc.district, loc.taluka, onlyAvailable, search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "18");
    if (compatibilityOnly) {
      params.set("compatibleFor", targetRecipientGroup);
    } else if (bloodGroupFilter !== "ALL") {
      params.set("bloodGroup", bloodGroupFilter);
    }
    if (loc.state) params.set("state", loc.state);
    if (loc.district) params.set("district", loc.district);
    if (loc.taluka) params.set("taluka", loc.taluka);
    if (onlyAvailable) params.set("available", "true");
    if (search.trim()) params.set("search", search.trim());

    api(`/donors?${params.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setDonors(res.donors || []);
          setTotalMatching(res.totalMatching ?? (res.donors || []).length);
          setTotalPages(res.totalPages || 1);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDonors([]);
          setTotalMatching(0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, bloodGroupFilter, compatibilityOnly, targetRecipientGroup, loc.state, loc.district, loc.taluka, onlyAvailable, search]);

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>Donor discovery ({totalMatching.toLocaleString()} matching)</h3>
          <p>
            Filter by State → District → Taluka and Blood Group. Phone numbers stay masked until a donor pledges to your request.
          </p>
        </div>
        {onOpenRequest && (
          <button type="button" className="btn-primary" onClick={onOpenRequest}>
            Request blood (No login needed)
          </button>
        )}
      </div>

      <div className="donor-filters-box">
        <LocationFilterBar value={loc} onChange={setLoc} />

        <div className="filter-pills">
          <button
            type="button"
            className={`pill-btn ${!compatibilityOnly && bloodGroupFilter === "ALL" ? "active" : ""}`}
            onClick={() => {
              setCompatibilityOnly(false);
              setBloodGroupFilter("ALL");
            }}
          >
            All groups
          </button>
          {groups.map((g) => (
            <button
              type="button"
              key={g}
              className={`pill-btn ${!compatibilityOnly && bloodGroupFilter === g ? "active" : ""}`}
              onClick={() => {
                setCompatibilityOnly(false);
                setBloodGroupFilter(g);
              }}
            >
              {g}
            </button>
          ))}
        </div>

        <div className="toolbar-row no-border">
          <label className="inline-check">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
            />
            Available now only
          </label>

          <div className="head-controls">
            <label className="inline-check">
              <input
                type="checkbox"
                checked={compatibilityOnly}
                onChange={(e) => setCompatibilityOnly(e.target.checked)}
              />
              Show only donors compatible with
            </label>
            <select
              className="compact-select"
              value={targetRecipientGroup}
              disabled={!compatibilityOnly}
              onChange={(e) => setTargetRecipientGroup(e.target.value)}
              aria-label="Recipient blood group for compatibility"
            >
              {groups.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading donors…</div>
      ) : donors.length === 0 ? (
        <div className="empty-state">
          <span><Users size={24} /></span>
          <strong>No matching donors found</strong>
          <p>Try widening your State/District/Taluka or blood group filters, or submit an urgent blood request.</p>
        </div>
      ) : (
        <>
          <div className="donor-grid">
            {donors.map((d) => (
              <div className="donor-card pixel-dots" key={d.id}>
                <div className="donor-card-top">
                  <span className={`blood-badge ${toneForGroup(d.bloodGroup)}`}>{d.bloodGroup || "?"}</span>
                  <div className="donor-card-name">
                    <strong>{d.name}</strong>
                    <div className="donor-badges">
                      <span className={`dot-label ${d.available ? "on" : "off"}`}>
                        {d.available ? "Available Now" : "Standby"}
                      </span>
                      {d.verified && (
                        <span className="inline-verified">
                          <ShieldCheck size={12} /> Verified
                        </span>
                      )}
                      {d.eligible ? (
                        <span className="inline-verified ok">
                          <CheckCircle2 size={12} /> Eligible
                        </span>
                      ) : (
                        <span className="inline-warn">{d.ineligibleHint || `${d.daysRemaining}d cooldown`}</span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="meta-line">
                  <MapPin size={13} /> {d.address}{d.pincode ? ` · PIN ${d.pincode}` : ""}
                </p>

                <div className="donor-contact-row">
                  {d.phoneRevealed ? (
                    <>
                      <span className="revealed-phone"><Phone size={13} /> {d.phone}</span>
                      <div className="row-actions">
                        <a href={toTelUrl(d.phone)} className="small-action ok">
                          <Phone size={12} /> Call
                        </a>
                        <a
                          href={toWhatsAppUrl(d.phone, "Hi, reaching out via LifeFlow regarding a blood donation request.")}
                          target="_blank"
                          rel="noreferrer"
                          className="small-action wa"
                        >
                          <MessageCircle size={12} /> WhatsApp
                        </a>
                      </div>
                    </>
                  ) : (
                    <span className="masked-phone">
                      <Lock size={12} /> {d.phone} · <small>Revealed after pledge</small>
                    </span>
                  )}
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
              <span>Page {page} of {totalPages} ({totalMatching.toLocaleString()} donors)</span>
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
  );
}
