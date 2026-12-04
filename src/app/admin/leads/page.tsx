'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Globe,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Video,
  X,
  AlertTriangle,
} from 'lucide-react';

interface AuditRecord {
  id: string;
  publicSlug: string;
  auditedUrl: string;
  overallScore: number;
  extractedEmails: string[];
  emailSubject: string;
  emailHtml: string;
  emailStatus: string;
  emailSentAt: string | null;
  emailError: string | null;
  viewCount: number;
  createdAt: string;
}

interface BookingRecord {
  id: string;
  leadId: string | null;
  auditSlug: string | null;
  name: string;
  email: string;
  company: string | null;
  websiteUrl: string | null;
  scheduledAt: string;
  timezone: string;
  status: string;
  meetingLink: string | null;
  calendarSyncStatus: string;
}

interface LeadRecord {
  id: string;
  businessName: string;
  websiteUrl: string;
  domain: string;
  email: string | null;
  phone: string | null;
  trade: string | null;
  location: string | null;
  googleRating: number | null;
  googleReviewCount: number | null;
  status: string;
  audits: AuditRecord[];
  bookings: BookingRecord[];
}

interface IntegrationsStatus {
  places: { configured: boolean; missingEnvVars: string[] };
  email: { configured: boolean; missingEnvVars: string[]; senderAddress: string | null; reason?: string };
  calendar: { configured: boolean; missingEnvVars: string[]; calendarId: string };
}

function statusPill(status: string): string {
  switch (status) {
    case 'BOOKED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'EMAIL_SENT':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'AUDITED':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'UNSUBSCRIBED':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export default function AdminLeadsPage() {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');
  const [activeTab, setActiveTab] = useState<'leads' | 'bookings'>('leads');

  // Search form (Google Places)
  const [trade, setTrade] = useState('');
  const [location, setLocation] = useState('');
  const [searching, setSearching] = useState(false);

  // Manual / batch import
  const [batchUrls, setBatchUrls] = useState('');
  const [importTrade, setImportTrade] = useState('');
  const [importLocation, setImportLocation] = useState('');
  const [importing, setImporting] = useState(false);

  // Audit & email actions
  const [auditingId, setAuditingId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    lead: LeadRecord;
    audit: AuditRecord;
    to: string;
    subject: string;
  } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const authHeaders = () => {
    const token = localStorage.getItem('admin_token') || '';
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchText.trim()) params.set('q', searchText.trim());

      const res = await fetch(`/api/admin/leads?${params.toString()}`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error('Failed to load leads');
      const data = (await res.json()) as {
        leads: LeadRecord[];
        bookings: BookingRecord[];
        integrations: IntegrationsStatus;
      };
      setLeads(data.leads || []);
      setBookings(data.bookings || []);
      setIntegrations(data.integrations || null);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load leads.',
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchText]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handlePlacesSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trade.trim() || !location.trim()) return;
    setSearching(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/leads/search', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ trade: trade.trim(), location: location.trim(), maxResults: 15 }),
      });
      const data = (await res.json()) as { foundWithWebsite?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Business search failed.');
      setBanner({
        type: 'success',
        text: `Found and saved ${data.foundWithWebsite ?? 0} real businesses with websites for "${trade}" in "${location}".`,
      });
      fetchData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Search failed.' });
    } finally {
      setSearching(false);
    }
  };

  const handleBatchImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchUrls.trim()) return;
    setImporting(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/leads', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          batchUrls,
          trade: importTrade.trim() || undefined,
          location: importLocation.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { createdCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      setBatchUrls('');
      setBanner({
        type: 'success',
        text: `Imported ${data.createdCount ?? 0} business(es). Click "Run Audit" on any row to generate a scorecard.`,
      });
      fetchData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Import failed.' });
    } finally {
      setImporting(false);
    }
  };

  const handleRunAudit = async (lead: LeadRecord) => {
    setAuditingId(lead.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/leads/${lead.id}/audit`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = (await res.json()) as { audit?: AuditRecord; lead?: LeadRecord; error?: string };
      if (!res.ok || !data.audit) throw new Error(data.error || 'Website audit failed.');
      setBanner({
        type: 'success',
        text: `Audited ${lead.domain}: overall score ${data.audit.overallScore}/10. Scorecard hosted at /audit/${data.audit.publicSlug}.`,
      });
      await fetchData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Audit failed.' });
    } finally {
      setAuditingId(null);
    }
  };

  const handleSaveEmail = async (leadId: string, email: string) => {
    try {
      await fetch(`/api/admin/leads/${leadId}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ email }),
      });
      fetchData();
    } catch {
      // handled silently
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    if (!confirm('Remove this lead and its audit history?')) return;
    try {
      await fetch(`/api/admin/leads/${leadId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      fetchData();
    } catch {
      setBanner({ type: 'error', text: 'Failed to delete lead.' });
    }
  };

  const handleApproveAndSend = async () => {
    if (!previewModal) return;
    setSendingEmail(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/audits/${previewModal.audit.id}/send`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          to: previewModal.to,
          subject: previewModal.subject,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to send scorecard email.');
      setBanner({
        type: 'success',
        text: `Scorecard email sent to ${previewModal.to} with hosted report and booking link.`,
      });
      setPreviewModal(null);
      fetchData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Email send failed.' });
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lead Generation &amp; Website Audit Engine</h1>
          <p className="mt-1 text-sm text-slate-600">
            Find real businesses by location and trade, run live website &amp; AI readiness scorecards, preview and send outreach emails, and manage booked calls.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/book"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Calendar className="h-4 w-4 text-navy" aria-hidden="true" />
            Booking page (/book)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-navy px-4 text-xs font-semibold text-white hover:bg-navy-hover"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Integration Status Bar */}
      {integrations ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Google Places Search</span>
              {integrations.places.configured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" /> Needs GOOGLE_PLACES_API_KEY
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {integrations.places.configured
                ? 'Ready to search global businesses by trade and location.'
                : 'Add GOOGLE_PLACES_API_KEY in Vercel, or use Batch Import below right now.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Outreach Email (SMTP)</span>
              {integrations.email.configured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" /> Needs SMTP env vars
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {integrations.email.configured
                ? `Sending as ${integrations.email.senderAddress}`
                : integrations.email.reason || 'Configure SMTP_HOST, SMTP_USER, SMTP_PASS, EMAIL_FROM.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Google Calendar &amp; Meet</span>
              {integrations.calendar.configured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" /> Needs Google OAuth
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {integrations.calendar.configured
                ? `Auto-creating Google Meet links on calendar "${integrations.calendar.calendarId}".`
                : `Missing: ${integrations.calendar.missingEnvVars.join(', ')}`}
            </p>
          </div>
        </div>
      ) : null}

      {banner ? (
        <div
          role="status"
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss message">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Discovery & Manual Import */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handlePlacesSearch} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3.5">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-navy" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">Find real businesses by trade &amp; location</h2>
          </div>
          <p className="text-xs text-slate-600">
            Searches Google Places worldwide and saves businesses with websites (deduplicated by domain).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="lead-trade" className="mb-1 block text-xs font-semibold text-slate-700">
                Trade / Industry
              </label>
              <input
                id="lead-trade"
                type="text"
                required
                value={trade}
                onChange={(e) => setTrade(e.target.value)}
                placeholder="e.g. Dental clinics, Law firms, Logistics"
                className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="lead-location" className="mb-1 block text-xs font-semibold text-slate-700">
                Location (City / Country)
              </label>
              <input
                id="lead-location"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. London, UK or Lagos, Nigeria"
                className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-navy px-4 text-xs font-semibold text-white hover:bg-navy-hover disabled:opacity-60"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {searching ? 'Searching businesses...' : 'Search & save businesses'}
          </button>
        </form>

        <form onSubmit={handleBatchImport} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3.5">
          <div className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-navy" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">Quick add or batch import websites</h2>
          </div>
          <p className="text-xs text-slate-600">
            One per line: <code>https://example.com</code> or <code>Business Name, https://example.com, info@example.com</code>.
          </p>
          <textarea
            rows={3}
            value={batchUrls}
            onChange={(e) => setBatchUrls(e.target.value)}
            placeholder={'Acme Dental, https://acmedental.co.uk, hello@acmedental.co.uk\nhttps://example-logistics.com'}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 font-mono"
          />
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={importTrade}
              onChange={(e) => setImportTrade(e.target.value)}
              placeholder="Trade (optional)"
              className="min-h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
            />
            <input
              type="text"
              value={importLocation}
              onChange={(e) => setImportLocation(e.target.value)}
              placeholder="Location (optional)"
              className="min-h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
            />
            <button
              type="submit"
              disabled={importing || !batchUrls.trim()}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {importing ? 'Importing...' : 'Import list'}
            </button>
          </div>
        </form>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${
              activeTab === 'leads' ? 'bg-navy text-white' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Leads &amp; Audits ({leads.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${
              activeTab === 'bookings' ? 'bg-navy text-white' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Booked Meetings ({bookings.length})
          </button>
        </div>

        {activeTab === 'leads' ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter business, trade, city..."
              className="min-h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            >
              <option value="ALL">All statuses</option>
              <option value="DISCOVERED">Discovered</option>
              <option value="AUDITED">Audited</option>
              <option value="EMAIL_SENT">Email sent</option>
              <option value="BOOKED">Booked</option>
              <option value="UNSUBSCRIBED">Unsubscribed</option>
            </select>
          </div>
        ) : null}
      </div>

      {/* Leads Table */}
      {activeTab === 'leads' ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading leads…</div>
          ) : leads.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No businesses saved yet. Use Search or Quick Import above to add your first prospects.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Business &amp; Website</th>
                  <th className="px-4 py-3">Trade / Location</th>
                  <th className="px-4 py-3">Contact Email</th>
                  <th className="px-4 py-3">Scorecard</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((lead) => {
                  const latestAudit = lead.audits[0];
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <p className="font-semibold text-slate-900">{lead.businessName}</p>
                        <a
                          href={lead.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-navy underline"
                        >
                          {lead.domain}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        {lead.googleRating ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Google: {lead.googleRating}/5 ({lead.googleReviewCount ?? 0} reviews)
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-slate-700">
                        <p className="font-medium">{lead.trade || '—'}</p>
                        <p className="text-slate-500">{lead.location || '—'}</p>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <input
                          type="email"
                          defaultValue={lead.email || ''}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val !== (lead.email || '')) handleSaveEmail(lead.id, val);
                          }}
                          placeholder="Add email..."
                          className="w-44 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-navy focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-3 align-top">
                        {latestAudit ? (
                          <div className="space-y-1">
                            <p className="text-sm font-bold text-slate-900">
                              {latestAudit.overallScore} / 10
                            </p>
                            <a
                              href={`/audit/${latestAudit.publicSlug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-navy underline"
                            >
                              Open hosted report
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <p className="text-[11px] text-slate-500">
                              Views: {latestAudit.viewCount} · Email: {latestAudit.emailStatus}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Not audited yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusPill(lead.status)}`}
                        >
                          {lead.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={auditingId === lead.id}
                            onClick={() => handleRunAudit(lead)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5 text-navy" />
                            {auditingId === lead.id ? 'Auditing...' : latestAudit ? 'Re-audit' : 'Run Audit'}
                          </button>

                          {latestAudit && lead.status !== 'UNSUBSCRIBED' ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewModal({
                                  lead,
                                  audit: latestAudit,
                                  to: lead.email || latestAudit.extractedEmails[0] || '',
                                  subject: latestAudit.emailSubject,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-hover"
                            >
                              <Mail className="h-3.5 w-3.5" />
                              Preview &amp; Send
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => handleDeleteLead(lead.id)}
                            aria-label={`Delete ${lead.businessName}`}
                            className="inline-flex items-center rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        /* Booked Meetings Table */
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          {bookings.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No discovery meetings booked yet. Share <code>/book</code> or send scorecard emails to start filling your calendar.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Prospect</th>
                  <th className="px-4 py-3">Scheduled Time</th>
                  <th className="px-4 py-3">Meeting Link</th>
                  <th className="px-4 py-3">Scorecard</th>
                  <th className="px-4 py-3">Calendar Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{b.name}</p>
                      <p className="text-xs text-slate-600">{b.email}</p>
                      {b.company ? <p className="text-xs text-slate-500">{b.company}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-800">
                      {new Date(b.scheduledAt).toLocaleString('en-GB', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                      <p className="text-[11px] text-slate-500">{b.timezone}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {b.meetingLink ? (
                        <a
                          href={b.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-navy underline"
                        >
                          <Video className="h-3.5 w-3.5" />
                          Join Google Meet
                        </a>
                      ) : (
                        <span className="text-slate-400">Pending Meet link</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {b.auditSlug ? (
                        <a
                          href={`/audit/${b.auditSlug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-navy underline"
                        >
                          View report
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {b.calendarSyncStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Email Preview & Approval Modal */}
      {previewModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Preview and send website scorecard email"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Review &amp; Send Scorecard Email — {previewModal.lead.businessName}
                </h3>
                <p className="text-xs text-slate-500">
                  Includes hosted report (/audit/{previewModal.audit.publicSlug}) and booking calendar link (/book?audit={previewModal.audit.publicSlug}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3 sm:grid-cols-2">
              <div>
                <label htmlFor="modal-to" className="mb-1 block text-xs font-semibold text-slate-700">
                  Recipient Email
                </label>
                <input
                  id="modal-to"
                  type="email"
                  required
                  value={previewModal.to}
                  onChange={(e) =>
                    setPreviewModal((p) => (p ? { ...p, to: e.target.value } : null))
                  }
                  placeholder="contact@prospect.com"
                  className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="modal-subject" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Subject
                </label>
                <input
                  id="modal-subject"
                  type="text"
                  required
                  value={previewModal.subject}
                  onChange={(e) =>
                    setPreviewModal((p) => (p ? { ...p, subject: e.target.value } : null))
                  }
                  className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-100 p-4">
              <iframe
                title="Scorecard email preview"
                srcDoc={previewModal.audit.emailHtml}
                className="h-[460px] w-full rounded-xl border border-slate-200 bg-white"
              />
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingEmail || !previewModal.to.includes('@')}
                onClick={handleApproveAndSend}
                className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-xs font-semibold text-white hover:bg-navy-hover disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {sendingEmail ? 'Sending email...' : 'Approve & Send Scorecard Email'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
