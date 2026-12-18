import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";

export function AdminUsersView({ currentUserId, search, onNotice }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState("ALL");

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (roleFilter !== "ALL") params.set("role", roleFilter);
    if (search.trim()) params.set("search", search.trim());
    api(`/admin/users?${params.toString()}`)
      .then((r) => setUsers(r.users || []))
      .catch((e) => onNotice(e.message))
      .finally(() => setLoading(false));
  }, [roleFilter, search]);

  async function updateUser(id, body) {
    try {
      const r = await api(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      setUsers((old) => old.map((u) => (u._id === id ? r.user : u)));
      onNotice("User record updated.");
    } catch (e) {
      onNotice(e.message);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>User management</h3>
          <p>Admin controls for verification, role assignment, and account suspension</p>
        </div>
        <div className="head-controls">
          <select
            className="compact-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter users by role"
          >
            <option value="ALL">All roles</option>
            <option value="donor">Donors</option>
            <option value="hospital">Hospitals</option>
            <option value="seeker">Seekers</option>
            <option value="admin">Admins</option>
          </select>
          <span className="date-chip">{users.length} user(s)</span>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading users…</div>
      ) : users.length === 0 ? (
        <div className="empty-state">
          <span><ShieldCheck size={24} /></span>
          <strong>No matching users found</strong>
          <p>Users matching your filter will appear here.</p>
        </div>
      ) : (
        users.map((u) => (
          <div className="user-row" key={u._id}>
            <span className="avatar">{u.name?.[0]?.toUpperCase() || "U"}</span>
            <div className="request-info">
              <strong>
                {u.hospitalName || u.name}{" "}
                {u.verified && <span className="inline-verified">Verified</span>}
                {u.suspended && <span className="inline-warn">Suspended</span>}
              </strong>
              <p>
                {u.email} · {u.bloodGroup || "No blood group"}{u.address ? ` · ${u.address}` : ""}
              </p>
            </div>
            <div className="row-actions">
              <select
                className="compact-select"
                value={u.role}
                aria-label={`Role for ${u.name}`}
                onChange={(e) => updateUser(u._id, { role: e.target.value })}
              >
                <option value="donor">Donor</option>
                <option value="seeker">Seeker</option>
                <option value="hospital">Hospital</option>
                <option value="admin">Admin</option>
              </select>
              <button type="button" className="small-action" onClick={() => updateUser(u._id, { verified: !u.verified })}>
                {u.verified ? "Unverify" : "Verify"}
              </button>
              <button
                type="button"
                className="small-action danger"
                disabled={u._id === currentUserId}
                onClick={() => updateUser(u._id, { suspended: !u.suspended })}
              >
                {u.suspended ? "Restore" : "Suspend"}
              </button>
            </div>
          </div>
        ))
      )}
    </section>
  );
}

export function AdminAnalyticsView({ overview, stock }) {
  const weekly = overview?.weeklyActivity || [];
  const breakdown = overview?.statusBreakdown || {};

  return (
    <div className="stack-gap">
      <section className="panel chart-panel">
        <div className="panel-head">
          <div>
            <h3>7-day requests & donations</h3>
            <p>Live aggregation from MongoDB requests and completed donor appointments</p>
          </div>
          <span className="chart-legend">
            <i /> Requests <i className="legend-mint" /> Donations
          </span>
        </div>
        <div className="chart-area tall">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly}>
              <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)" }} />
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)" }} />
              <Tooltip
                contentStyle={{
                  background: "var(--panel)",
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  color: "var(--text)"
                }}
              />
              <Bar dataKey="requests" fill="#D71927" radius={[5, 5, 0, 0]} />
              <Bar dataKey="donations" fill="#10B981" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="lower-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Stock distribution by blood group</h3>
              <p>Total units stored across all partner hospitals</p>
            </div>
          </div>
          <div className="chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stock}>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--grid)" />
                <XAxis dataKey="group" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)" }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)" }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--panel)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    color: "var(--text)"
                  }}
                />
                <Bar dataKey="units" fill="#38bdf8" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Request status breakdown</h3>
              <p>Current distribution of all blood requests</p>
            </div>
          </div>
          <div className="breakdown-list">
            {[
              { key: "pending", label: "Pending match" },
              { key: "partially_matched", label: "Partially matched" },
              { key: "matched", label: "Matched" },
              { key: "donor_en_route", label: "Donor en route" },
              { key: "fulfilled", label: "Fulfilled" },
              { key: "cancelled", label: "Cancelled" }
            ].map((item) => (
              <div className="request-row" key={item.key}>
                <div className="request-info">
                  <strong>{item.label}</strong>
                </div>
                <span className={`status ${item.key}`}>{breakdown[item.key] || 0}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
