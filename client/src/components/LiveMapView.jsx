import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Building2, CalendarPlus, CheckCircle2, Droplet, Lock, MapPin, MessageCircle, Navigation, Phone, ShieldCheck, Users } from "lucide-react";
import { api } from "../lib/api";
import { canDonateTo, compatibleDonors, formatDateTime, groups, toTelUrl, toWhatsAppUrl } from "../lib/blood";
import LocationFilterBar from "./LocationFilterBar";

function escapePinHtml(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const iconCache = new Map();
function makeMarkerIcon(variant, label, dimmed = false) {
  const safeVariant = String(variant || "").replace(/[^a-z0-9_-]/gi, "");
  const safeLabel = escapePinHtml(label);
  const key = `${safeVariant}:${safeLabel}:${dimmed}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const cls = `lf-map-pin ${safeVariant}${dimmed ? " dimmed" : ""}`;
  const icon = L.divIcon({
    className: "lf-div-icon",
    html: `<div class="${cls}"><span>${safeLabel}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16]
  });
  iconCache.set(key, icon);
  return icon;
}

function MapController({ target, onViewportChange }) {
  const map = useMap();

  const emitViewport = useCallback(() => {
    const b = map.getBounds();
    onViewportChange({
      zoom: map.getZoom(),
      south: b.getSouth(),
      north: b.getNorth(),
      west: b.getWest(),
      east: b.getEast()
    });
  }, [map, onViewportChange]);

  useMapEvents({
    moveend: emitViewport,
    zoomend: emitViewport
  });

  useEffect(() => {
    emitViewport();
    const timer = setTimeout(() => {
      map.invalidateSize();
      emitViewport();
    }, 260);
    return () => clearTimeout(timer);
  }, [map, emitViewport]);

  useEffect(() => {
    if (target && Array.isArray(target.center)) {
      map.flyTo(target.center, target.zoom || 11, { duration: 0.7 });
    }
  }, [target, map]);

  return null;
}

export default function LiveMapView({ user, live, search, onOpenRequest, onBookHospital, onNavigate }) {
  const [data, setData] = useState({ hospitals: [], donors: [], cityClusters: [], stats: null });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [layer, setLayer] = useState("all"); // all | hospitals | donors
  const [bloodGroupFilter, setBloodGroupFilter] = useState("ALL");
  const [loc, setLoc] = useState({ state: "", district: "", taluka: "" });
  const [cityQuery, setCityQuery] = useState("");
  const [compatGroup, setCompatGroup] = useState("B-");
  const [compatHighlight, setCompatHighlight] = useState(false);
  const [showClusters, setShowClusters] = useState(true);
  const [flyTarget, setFlyTarget] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [viewport, setViewport] = useState({ zoom: 5, south: -90, north: 90, west: -180, east: 180 });

  const fetchMapPoints = useCallback(() => {
    setLoading(true);
    setLoadError("");
    return api("/map/points")
      .then((res) => {
        setData({
          hospitals: res.hospitals || [],
          donors: res.donors || [],
          cityClusters: res.cityClusters || [],
          stats: res.stats || null
        });
      })
      .catch((err) => {
        setLoadError(err.message || "Could not load live map data from API.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchMapPoints();
  }, [fetchMapPoints, user?.id, live]);

  const combinedCityQ = (cityQuery || search || "").trim().toLowerCase();

  const matchesLocation = useCallback((item) => {
    if (loc.state && (item.state || "").toLowerCase() !== loc.state.toLowerCase()) return false;
    if (loc.district && (item.district || "").toLowerCase() !== loc.district.toLowerCase()) return false;
    if (loc.taluka && !`${item.taluka || ""} ${item.city || ""}`.toLowerCase().includes(loc.taluka.toLowerCase())) return false;
    return true;
  }, [loc.state, loc.district, loc.taluka]);

  const filteredHospitals = useMemo(() => {
    if (layer === "donors") return [];
    return data.hospitals.filter((h) => {
      if (!matchesLocation(h)) return false;
      if (combinedCityQ && !`${h.name} ${h.city} ${h.district} ${h.state} ${h.address} ${h.pincode}`.toLowerCase().includes(combinedCityQ)) return false;
      if (bloodGroupFilter !== "ALL" && !(h.stock?.[bloodGroupFilter] > 0)) return false;
      return true;
    });
  }, [data.hospitals, layer, matchesLocation, combinedCityQ, bloodGroupFilter]);

  const filteredDonors = useMemo(() => {
    if (layer === "hospitals") return [];
    return data.donors.filter((d) => {
      if (!matchesLocation(d)) return false;
      if (layer === "donors" && !d.available) return false;
      if (combinedCityQ && !`${d.city} ${d.district} ${d.state} ${d.areaLabel} ${d.bloodGroup || ""}`.toLowerCase().includes(combinedCityQ)) return false;
      if (bloodGroupFilter !== "ALL" && d.bloodGroup !== bloodGroupFilter) return false;
      return true;
    });
  }, [data.donors, layer, matchesLocation, combinedCityQ, bloodGroupFilter]);

  const filteredClusters = useMemo(() => {
    return data.cityClusters.filter((c) => {
      if (!matchesLocation(c)) return false;
      if (combinedCityQ && !`${c.city} ${c.district} ${c.state}`.toLowerCase().includes(combinedCityQ)) return false;
      return true;
    });
  }, [data.cityClusters, matchesLocation, combinedCityQ]);

  // Render detailed individual pins inside the viewport when zoomed in OR when filters narrow results
  const showDetailedPins = viewport.zoom >= 8 || (filteredHospitals.length + filteredDonors.length) <= 180;

  const visibleHospitals = useMemo(() => {
    if (!showDetailedPins) return [];
    return filteredHospitals
      .filter((h) => h.lat >= viewport.south && h.lat <= viewport.north && h.lng >= viewport.west && h.lng <= viewport.east)
      .slice(0, 140);
  }, [showDetailedPins, filteredHospitals, viewport]);

  const visibleDonors = useMemo(() => {
    if (!showDetailedPins) return [];
    return filteredDonors
      .filter((d) => d.lat >= viewport.south && d.lat <= viewport.north && d.lng >= viewport.west && d.lng <= viewport.east)
      .slice(0, 160);
  }, [showDetailedPins, filteredDonors, viewport]);

  const isHospitalCompatible = (h) => {
    const compatGroups = compatibleDonors(compatGroup);
    return compatGroups.some((g) => (h.stock?.[g] || 0) > 0);
  };

  const isDonorCompatible = (d) => Boolean(d.bloodGroup && canDonateTo(d.bloodGroup, compatGroup));

  const mapCenter = [21.1458, 79.0882]; // Central India overview

  return (
    <div className="stack-gap">
      <section className="panel map-shell-panel">
        <div className="panel-head wrap">
          <div>
            <h3>Interactive Live Blood Map</h3>
            <p>
              {data.cityClusters.length} cities · {data.hospitals.length} blood banks · {data.donors.length} donors.{" "}
              {showDetailedPins
                ? `Showing ${visibleHospitals.length + visibleDonors.length} pins in view.`
                : "Zoom in or filter by city/blood group to inspect individual hospital & donor pins."}
            </p>
          </div>
          <div className="head-controls">
            <label className="inline-check">
              <input type="checkbox" checked={showClusters} onChange={(e) => setShowClusters(e.target.checked)} />
              City clusters ({filteredClusters.length})
            </label>
            <button type="button" className="btn-secondary sm" onClick={fetchMapPoints}>
              Refresh
            </button>
            {onOpenRequest && (
              <button type="button" className="btn-primary sm" onClick={onOpenRequest}>
                + Emergency Request
              </button>
            )}
          </div>
        </div>

        <LocationFilterBar
          value={loc}
          onChange={setLoc}
          onFocusPoint={(pt) => setFlyTarget({ center: [pt.lat, pt.lng], zoom: pt.zoom || 9, ts: Date.now() })}
        />

        {/* Map Filters */}
        <div className="map-controls-bar">
          <div className="filter-pills">
            {[
              { id: "all", label: `All (${filteredHospitals.length + filteredDonors.length})` },
              { id: "hospitals", label: `Hospitals Only (${filteredHospitals.length})` },
              { id: "donors", label: `Available Donors Only (${filteredDonors.length})` }
            ].map((item) => (
              <button
                type="button"
                key={item.id}
                className={`pill-btn ${layer === item.id ? "active" : ""}`}
                onClick={() => setLayer(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="head-controls">
            <input
              type="search"
              className="compact-input"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="Search any of 1,450+ cities..."
              aria-label="Filter map by city or hospital"
            />
            <select
              className="compact-select"
              value={bloodGroupFilter}
              onChange={(e) => setBloodGroupFilter(e.target.value)}
              aria-label="Filter map by blood group"
            >
              <option value="ALL">All Blood Groups</option>
              {groups.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Top / Matching City Cluster Quick-Jump Strip */}
        {filteredClusters.length > 0 && (
          <div className="city-cluster-strip">
            {filteredClusters.slice(0, 18).map((c) => (
              <button
                type="button"
                key={c.city}
                className="city-pill"
                onClick={() => setFlyTarget({ center: [c.lat, c.lng], zoom: 11, ts: Date.now() })}
              >
                <MapPin size={13} />
                <strong>{c.city}</strong>
                <span>{c.hospitalCount}H · {c.availableDonorCount}D · {c.totalUnits}u</span>
              </button>
            ))}
          </div>
        )}

        <div className="map-grid-layout">
          <div className="map-canvas-wrap">
            {loading ? (
              <div className="empty-state">Loading OpenStreetMap network…</div>
            ) : loadError ? (
              <div className="empty-state">
                <strong>Could not load map points</strong>
                <p>{loadError} — ensure the LifeFlow API server is running on port 5000.</p>
                <button type="button" className="btn-primary sm" onClick={fetchMapPoints}>
                  Retry loading map
                </button>
              </div>
            ) : (
              <MapContainer center={mapCenter} zoom={5} preferCanvas scrollWheelZoom className="lf-leaflet-map">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapController target={flyTarget} onViewportChange={setViewport} />

                {/* All 1,450+ city clusters rendered smoothly on HTML5 Canvas */}
                {showClusters &&
                  filteredClusters.map((c) => {
                    const hasHosp = c.hospitalCount > 0;
                    const total = c.hospitalCount + c.availableDonorCount;
                    return (
                      <CircleMarker
                        key={`cluster-${c.city}`}
                        center={[c.lat, c.lng]}
                        radius={hasHosp ? Math.min(13, 5 + c.hospitalCount) : 4}
                        pathOptions={{
                          color: "#FFF0DC",
                          weight: hasHosp ? 1.5 : 0.8,
                          fillColor: hasHosp ? "#D71927" : "#10B981",
                          fillOpacity: hasHosp ? 0.78 : 0.68
                        }}
                        eventHandlers={{
                          click: () => setFlyTarget({ center: [c.lat, c.lng], zoom: 11, ts: Date.now() })
                        }}
                      >
                        <Popup>
                          <div className="map-popup-card">
                            <strong>{c.city} City Cluster</strong>
                            <p>{c.hospitalCount} Blood Bank(s) · {c.totalUnits} units</p>
                            <p>{c.availableDonorCount} Available / {c.donorCount} Donor(s)</p>
                          </div>
                        </Popup>
                      </CircleMarker>
                    );
                  })}

                {visibleHospitals.map((h) => {
                  const dimmed = compatHighlight && !isHospitalCompatible(h);
                  return (
                    <Marker
                      key={`h-${h.id}`}
                      position={[h.lat, h.lng]}
                      icon={makeMarkerIcon("hospital", "H+", dimmed)}
                      eventHandlers={{
                        click: () => setSelectedItem(h)
                      }}
                    >
                      <Popup>
                        <div className="map-popup-card">
                          <strong>{h.name}</strong>
                          <p>{h.address}{h.pincode ? ` · PIN ${h.pincode}` : ""}</p>
                          <p><b>{h.totalUnits}</b> units across stock</p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}

                {visibleDonors.map((d) => {
                  const dimmed = compatHighlight && !isDonorCompatible(d);
                  return (
                    <Marker
                      key={`d-${d.id}`}
                      position={[d.lat, d.lng]}
                      icon={makeMarkerIcon(d.available ? "donor-live" : "donor-standby", d.bloodGroup || "?", dimmed)}
                      eventHandlers={{
                        click: () => setSelectedItem(d)
                      }}
                    >
                      <Popup>
                        <div className="map-popup-card">
                          <strong>{d.name} ({d.bloodGroup || "?"})</strong>
                          <p>{d.areaLabel} (approx. area)</p>
                          <p>{d.available ? "Available Now" : "Standby"} · {d.phone}</p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
              </MapContainer>
            )}
          </div>

          {/* Map Sidebar: Compatibility Quick-Calculator + Selected Pin Inspector */}
          <aside className="map-side-column">
            <div className="map-widget-card pixel-dots">
              <div className="widget-head">
                <Droplet size={16} />
                <strong>Compatibility Quick-Calculator</strong>
              </div>
              <p className="widget-sub">
                Pick a patient blood group to highlight compatible donors and hospitals on the map.
              </p>
              <div className="group-select-grid">
                {groups.map((g) => (
                  <button
                    type="button"
                    key={g}
                    className={`group-choice ${compatGroup === g ? "selected" : ""}`}
                    onClick={() => {
                      setCompatGroup(g);
                      setCompatHighlight(true);
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <div className="compatible-result">
                <div>
                  <span className="result-label">Compatible donors</span>
                  <strong>{compatibleDonors(compatGroup).join(", ")}</strong>
                </div>
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={compatHighlight}
                    onChange={(e) => setCompatHighlight(e.target.checked)}
                  />
                  Highlight
                </label>
              </div>
            </div>

            <div className="map-widget-card pixel-dots">
              {!selectedItem ? (
                <div className="empty-state compact">
                  <span><Navigation size={20} /></span>
                  <strong>Click any city or map pin</strong>
                  <p>
                    Click any red/green city dot to zoom in, then select a Hospital (H+) or Donor pin to inspect blood stock and availability.
                  </p>
                </div>
              ) : selectedItem.type === "hospital" ? (
                <div className="pin-detail">
                  <div className="pin-detail-head">
                    <span className="blood-badge"><Building2 size={15} /></span>
                    <div>
                      <strong>{selectedItem.name}</strong>
                      <small>{selectedItem.address}{selectedItem.pincode ? ` · PIN ${selectedItem.pincode}` : ""}</small>
                    </div>
                  </div>
                  {selectedItem.verified && (
                    <span className="inline-verified"><ShieldCheck size={12} /> Verified Blood Bank</span>
                  )}
                  <div className="mini-stock-grid">
                    {groups.map((g) => {
                      const qty = selectedItem.stock?.[g] || 0;
                      return (
                        <span key={g} className={`mini-stock-chip ${qty === 0 ? "empty" : ""}`}>
                          <b>{g}</b> {qty}
                        </span>
                      );
                    })}
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn-primary sm" onClick={onOpenRequest}>
                      Request Here
                    </button>
                    <button
                      type="button"
                      className="btn-secondary sm"
                      onClick={() => {
                        if (user?.role === "donor" && onBookHospital) {
                          onBookHospital(selectedItem.id);
                        } else {
                          onNavigate("Blood Inventory");
                        }
                      }}
                    >
                      <CalendarPlus size={13} /> {user?.role === "donor" ? "Book Appointment" : "View Stock"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pin-detail">
                  <div className="pin-detail-head">
                    <span className="blood-badge">{selectedItem.bloodGroup || "?"}</span>
                    <div>
                      <strong>{selectedItem.name}</strong>
                      <small>{selectedItem.areaLabel} (approx. area)</small>
                    </div>
                  </div>
                  <div className="donor-badges">
                    <span className={`dot-label ${selectedItem.available ? "on" : "off"}`}>
                      {selectedItem.available ? "Available Now" : "Standby"}
                    </span>
                    {selectedItem.eligible && (
                      <span className="inline-verified ok"><CheckCircle2 size={12} /> Eligible</span>
                    )}
                  </div>
                  <p className="meta-line">
                    <Users size={13} /> Last active: {formatDateTime(selectedItem.lastActiveAt)}
                  </p>
                  {selectedItem.phoneRevealed ? (
                    <div className="row-actions">
                      <a href={toTelUrl(selectedItem.phone)} className="small-action ok">
                        <Phone size={12} /> Call {selectedItem.phone}
                      </a>
                      <a
                        href={toWhatsAppUrl(selectedItem.phone, "Hi, reaching out via LifeFlow regarding a blood donation request.")}
                        target="_blank"
                        rel="noreferrer"
                        className="small-action wa"
                      >
                        <MessageCircle size={12} /> WhatsApp
                      </a>
                    </div>
                  ) : (
                    <span className="masked-phone">
                      <Lock size={12} /> {selectedItem.phone} · <small>Revealed after pledge</small>
                    </span>
                  )}
                  <button type="button" className="btn-primary sm" onClick={() => onNavigate(user?.role === "donor" ? "My Donations" : "Blood Inventory")}>
                    {user?.role === "donor" ? "Book Donation Slot" : "Check Blood Banks"}
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
