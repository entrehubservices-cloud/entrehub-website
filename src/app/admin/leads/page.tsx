'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Flame,
  Eye,
  MousePointerClick,
  MailCheck,
  TrendingUp,
  Clock,
  PauseCircle,
  PlayCircle,
  Zap,
} from 'lucide-react';
import PwaInstallButton from '@/components/admin/PwaInstallButton';

interface LeadEmailEventRecord {
  id: string;
  eventType: string;
  targetUrl: string | null;
  meta: string | null;
  createdAt: string;
}

interface AuditRecord {
  id: string;
  publicSlug: string;
  auditedUrl: string;
  overallScore: number;
  extractedEmails: string[];
  emailSubject: string;
  emailHtml: string;
  emailStatus: string;
  emailDeliveryState?: string;
  emailSentAt: string | null;
  emailDeliveredAt?: string | null;
  emailOpenedAt?: string | null;
  emailOpenCount?: number;
  emailClickedAt?: string | null;
  emailClickCount?: number;
  emailBouncedAt?: string | null;
  emailBounceReason?: string | null;
  hotAlertSentAt?: string | null;
  engagedFollowUpSentAt?: string | null;
  unopenedBumpSentAt?: string | null;
  events?: LeadEmailEventRecord[];
  emailError: string | null;
  viewCount: number;
  createdAt: string;
}

interface FunnelStats {
  totalLeads: number;
  auditedLeads: number;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  viewed: number;
  booked: number;
  bounced: number;
  unsubscribed: number;
  openRate: number;
  clickRate: number;
  bookingRate: number;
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
  followUpPaused?: boolean;
  audits: AuditRecord[];
  bookings: BookingRecord[];
}

interface DailyEmailStats {
  sentToday: number;
  dailyLimit: number;
  remainingToday: number;
  resendPlanCap: number;
}

interface IntegrationsStatus {
  places: { configured: boolean; missingEnvVars: string[] };
  email: { configured: boolean; missingEnvVars: string[]; senderAddress: string | null; reason?: string };
  calendar: { configured: boolean; missingEnvVars: string[]; calendarId: string };
}

type SortMode = 'BEST_PROSPECTS' | 'LOWEST_SCORE' | 'BUSIEST' | 'NEWEST';

function statusPill(status: string): string {
  switch (status) {
    case 'BOOKED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'ENGAGED':
      return 'bg-orange-50 text-orange-800 border-orange-300';
    case 'EMAIL_SENT':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'AUDITED':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'BOUNCED':
    case 'UNSUBSCRIBED':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

// Higher priority score = busier business (more Google reviews) + weaker website scorecard
function computeProspectPriority(lead: LeadRecord): number {
  const reviews = lead.googleReviewCount ?? 0;
  const busyBoost = Math.min(50, Math.log10(reviews + 1) * 20); // 0..50
  const latestScore = lead.audits[0]?.overallScore;
  const weaknessBoost = typeof latestScore === 'number' ? Math.max(0, (10 - latestScore) * 6) : 15;
  return busyBoost + weaknessBoost;
}

export default function AdminLeadsPage() {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);
  const [dailyStats, setDailyStats] = useState<DailyEmailStats | null>(null);
  const [funnelStats, setFunnelStats] = useState<FunnelStats | null>(null);
  const [engagementFilter, setEngagementFilter] = useState<'ALL' | 'OPENED' | 'CLICKED' | 'VIEWED' | 'BOUNCED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('BEST_PROSPECTS');
  const [onlyLowScore, setOnlyLowScore] = useState(false);
  const [onlyBusyProfiles, setOnlyBusyProfiles] = useState(false);
  const [activeTab, setActiveTab] = useState<'leads' | 'bookings'>('leads');

  // Bulk selection & progress
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);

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
  const [runningAutomations, setRunningAutomations] = useState(false);
  const [togglingPauseId, setTogglingPauseId] = useState<string | null>(null);
  const [timelineModal, setTimelineModal] = useState<LeadRecord | null>(null);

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
        funnelStats?: FunnelStats;
        dailyEmailStats?: DailyEmailStats;
        integrations: IntegrationsStatus;
      };
      setLeads(data.leads || []);
      setBookings(data.bookings || []);
      setFunnelStats(data.funnelStats || null);
      setDailyStats(data.dailyEmailStats || null);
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

  // Filtered & smart-sorted list
  const visibleLeads = useMemo(() => {
    const filtered = leads.filter((lead) => {
      if (onlyLowScore) {
        const sc = lead.audits[0]?.overallScore;
        if (typeof sc !== 'number' || sc >= 7) return false;
      }
      if (onlyBusyProfiles) {
        if ((lead.googleReviewCount ?? 0) < 20) return false;
      }
      if (engagementFilter !== 'ALL') {
        const a = lead.audits[0];
        if (!a) return false;
        if (engagementFilter === 'OPENED' && !a.emailOpenedAt) return false;
        if (engagementFilter === 'CLICKED' && !a.emailClickedAt) return false;
        if (engagementFilter === 'VIEWED' && (a.viewCount ?? 0) <= 0) return false;
        if (engagementFilter === 'BOUNCED' && !a.emailBouncedAt) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (sortMode === 'BEST_PROSPECTS') {
      sorted.sort((a, b) => computeProspectPriority(b) - computeProspectPriority(a));
    } else if (sortMode === 'LOWEST_SCORE') {
      sorted.sort((a, b) => {
        const sa = a.audits[0]?.overallScore ?? 99;
        const sb = b.audits[0]?.overallScore ?? 99;
        return sa - sb;
      });
    } else if (sortMode === 'BUSIEST') {
      sorted.sort((a, b) => (b.googleReviewCount ?? 0) - (a.googleReviewCount ?? 0));
    }
    return sorted;
  }, [leads, onlyLowScore, onlyBusyProfiles, engagementFilter, sortMode]);

  const allVisibleSelected =
    visibleLeads.length > 0 && visibleLeads.every((l) => selectedIds.has(l.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleLeads.map((l) => l.id)));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedLeads = useMemo(
    () => visibleLeads.filter((l) => selectedIds.has(l.id)),
    [visibleLeads, selectedIds]
  );

  const selectedSendableCount = useMemo(() => {
    return selectedLeads.filter((l) => {
      const audit = l.audits[0];
      const recipient = l.email || audit?.extractedEmails?.[0] || '';
      return (
        Boolean(audit) &&
        audit.emailStatus !== 'SENT' &&
        l.status !== 'UNSUBSCRIBED' &&
        l.status !== 'BOUNCED' &&
        recipient.includes('@')
      );
    }).length;
  }, [selectedLeads]);

  const handleBulkAudit = async () => {
    if (selectedLeads.length === 0) return;
    setBanner(null);
    let okCount = 0;
    let failCount = 0;

    for (let i = 0; i < selectedLeads.length; i++) {
      const lead = selectedLeads[i];
      setBulkProgress(`Auditing ${i + 1} of ${selectedLeads.length}: ${lead.domain}...`);
      try {
        const res = await fetch(`/api/admin/leads/${lead.id}/audit`, {
          method: 'POST',
          headers: authHeaders(),
        });
        if (res.ok) okCount++;
        else failCount++;
      } catch {
        failCount++;
      }
    }

    setBulkProgress(null);
    setBanner({
      type: okCount > 0 ? 'success' : 'error',
      text: `Bulk audit finished: ${okCount} succeeded${failCount > 0 ? `, ${failCount} failed` : ''}. Review the lowest scores and click "Bulk Send Emails" when ready.`,
    });
    await fetchData();
  };

  const handleBulkSendEmails = async () => {
    const queue = selectedLeads.filter((l) => {
      const audit = l.audits[0];
      const recipient = l.email || audit?.extractedEmails?.[0] || '';
      return (
        Boolean(audit) &&
        audit.emailStatus !== 'SENT' &&
        l.status !== 'UNSUBSCRIBED' &&
        l.status !== 'BOUNCED' &&
        recipient.includes('@')
      );
    });

    if (queue.length === 0) {
      setBanner({
        type: 'error',
        text: 'None of the selected businesses have both a completed audit and an email address ready to send.',
      });
      return;
    }

    const remaining = dailyStats?.remainingToday ?? 25;
    if (remaining <= 0) {
      setBanner({
        type: 'error',
        text: `Daily outreach safety limit reached (${dailyStats?.sentToday}/${dailyStats?.dailyLimit}). Try again tomorrow to protect entrehubng.com's sender reputation.`,
      });
      return;
    }

    const toSend = queue.slice(0, remaining);
    if (
      !confirm(
        `Send scorecard emails to ${toSend.length} business(es) now?${
          queue.length > remaining
            ? ` (${queue.length - remaining} extra will be skipped today to stay within your safe daily limit of ${dailyStats?.dailyLimit}/day.)`
            : ''
        }`
      )
    ) {
      return;
    }

    setBanner(null);
    let sentCount = 0;
    let failCount = 0;
    let stoppedByLimit = false;

    for (let i = 0; i < toSend.length; i++) {
      const lead = toSend[i];
      const audit = lead.audits[0];
      const recipient = lead.email || audit.extractedEmails[0];
      setBulkProgress(`Sending ${i + 1} of ${toSend.length}: ${recipient}...`);
      try {
        const res = await fetch(`/api/admin/audits/${audit.id}/send`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ to: recipient, subject: audit.emailSubject }),
        });
        if (res.ok) {
          sentCount++;
        } else {
          const data = (await res.json().catch(() => ({}))) as { limitReached?: boolean };
          if (res.status === 429 || data.limitReached) {
            stoppedByLimit = true;
            break;
          }
          failCount++;
        }
      } catch {
        failCount++;
      }
    }

    setBulkProgress(null);
    setSelectedIds(new Set());
    setBanner({
      type: sentCount > 0 ? 'success' : 'error',
      text: `Bulk send finished: ${sentCount} email(s) sent${
        failCount > 0 ? `, ${failCount} failed` : ''
      }${stoppedByLimit ? ' (paused cleanly at daily safety limit)' : ''}.`,
    });
    await fetchData();
  };

  const handlePlacesSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trade.trim() || !location.trim()) return;
    setSearching(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/leads/search', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ trade: trade.trim(), location: location.trim(), maxResults: 20 }),
      });
      const data = (await res.json()) as { foundWithWebsite?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Business search failed.');
      setBanner({
        type: 'success',
        text: `Found and saved ${data.foundWithWebsite ?? 0} real businesses with websites for "${trade}" in "${location}". Use "Select All" and "Bulk Run Audits" to score them.`,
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
        text: `Imported ${data.createdCount ?? 0} business(es). Select rows and click "Bulk Run Audits" to score them.`,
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
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(leadId);
        return next;
      });
      fetchData();
    } catch {
      setBanner({ type: 'error', text: 'Failed to delete lead.' });
    }
  };

  const handleTogglePause = async (lead: LeadRecord) => {
    setTogglingPauseId(lead.id);
    try {
      const nextPaused = !lead.followUpPaused;
      const res = await fetch(`/api/admin/leads/${lead.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ followUpPaused: nextPaused }),
      });
      if (!res.ok) throw new Error('Failed to update follow-up setting.');
      setBanner({
        type: 'success',
        text: nextPaused
          ? `Automated follow-ups paused for ${lead.businessName}.`
          : `Automated follow-ups resumed for ${lead.businessName}.`,
      });
      await fetchData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update lead.',
      });
    } finally {
      setTogglingPauseId(null);
    }
  };

  const handleRunAutomations = async () => {
    setRunningAutomations(true);
    setBanner(null);
    try {
      const res = await fetch('/api/cron/prospect-automations', {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        sentEngagedFollowUps?: number;
        sentUnopenedBumps?: number;
        sentBookingReminders?: number;
        skippedByDailyCap?: number;
        failed?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to run prospect automations.');
      }
      setBanner({
        type: 'success',
        text: `Automations complete: ${data.sentEngagedFollowUps ?? 0} engaged follow-up(s), ${data.sentUnopenedBumps ?? 0} 2-day bump(s), ${data.sentBookingReminders ?? 0} meeting reminder(s) sent${data.skippedByDailyCap ? ` (${data.skippedByDailyCap} deferred by daily cap)` : ''}${data.failed ? ` (${data.failed} failed)` : ''}.`,
      });
      await fetchData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to run automations.',
      });
    } finally {
      setRunningAutomations(false);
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
            Target busy businesses with low website &amp; AI readiness scores, pitch websites, AI readiness, social media &amp; digital marketing, and book discovery calls.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dailyStats ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-navy">
              Sent today: {dailyStats.sentToday} / {dailyStats.dailyLimit} safe cap
              <span className="ml-1.5 font-normal text-slate-600">
                (Resend free: {dailyStats.resendPlanCap}/day)
              </span>
            </div>
          ) : null}
          <PwaInstallButton />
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
            disabled={runningAutomations}
            onClick={handleRunAutomations}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            {runningAutomations ? 'Running...' : 'Run Automations'}
          </button>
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

      {/* Sales & Marketing Funnel Pipeline */}
      {funnelStats ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-navy" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">Sales &amp; Marketing Funnel</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                Open rate: {funnelStats.openRate}%
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 font-semibold text-navy">
                Click rate: {funnelStats.clickRate}%
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                Booking rate: {funnelStats.bookingRate}%
              </span>
              {funnelStats.bounced > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setEngagementFilter(engagementFilter === 'BOUNCED' ? 'ALL' : 'BOUNCED')
                  }
                  className="rounded-full bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100"
                >
                  Bounced: {funnelStats.bounced}
                </button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setEngagementFilter('ALL');
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-navy/40"
            >
              <p className="text-[11px] font-semibold uppercase text-slate-500">1. Discovered</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{funnelStats.totalLeads}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('AUDITED');
                setEngagementFilter('ALL');
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-navy/40"
            >
              <p className="text-[11px] font-semibold uppercase text-slate-500">2. Audited</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{funnelStats.auditedLeads}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('EMAIL_SENT');
                setEngagementFilter('ALL');
              }}
              className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-left transition hover:border-navy/40"
            >
              <p className="text-[11px] font-semibold uppercase text-blue-700">3. Sent</p>
              <p className="mt-1 text-2xl font-extrabold text-navy">{funnelStats.sent}</p>
            </button>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-left">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">4. Delivered</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-800">{funnelStats.delivered}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setEngagementFilter(engagementFilter === 'OPENED' ? 'ALL' : 'OPENED');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                engagementFilter === 'OPENED'
                  ? 'border-blue-500 bg-blue-100/70 ring-2 ring-blue-200'
                  : 'border-indigo-100 bg-indigo-50/60 hover:border-indigo-300'
              }`}
            >
              <p className="text-[11px] font-semibold uppercase text-indigo-700">5. Opened</p>
              <p className="mt-1 text-2xl font-extrabold text-indigo-900">{funnelStats.opened}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setEngagementFilter(engagementFilter === 'CLICKED' ? 'ALL' : 'CLICKED');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                engagementFilter === 'CLICKED'
                  ? 'border-purple-500 bg-purple-100/70 ring-2 ring-purple-200'
                  : 'border-purple-100 bg-purple-50/60 hover:border-purple-300'
              }`}
            >
              <p className="text-[11px] font-semibold uppercase text-purple-700">6. Clicked</p>
              <p className="mt-1 text-2xl font-extrabold text-purple-900">{funnelStats.clicked}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('BOOKED');
                setEngagementFilter('ALL');
              }}
              className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-left transition hover:border-amber-400"
            >
              <p className="text-[11px] font-semibold uppercase text-amber-800">7. Booked</p>
              <p className="mt-1 text-2xl font-extrabold text-amber-900">{funnelStats.booked}</p>
            </button>
          </div>

          {engagementFilter !== 'ALL' ? (
            <div className="flex items-center justify-between rounded-xl bg-blue-50 px-3.5 py-2 text-xs text-navy">
              <span>
                Filtered by email engagement: <strong>{engagementFilter}</strong>
              </span>
              <button
                type="button"
                onClick={() => setEngagementFilter('ALL')}
                className="font-semibold underline"
              >
                Clear filter
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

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
                : 'Add GOOGLE_PLACES_API_KEY in Vercel, or use Batch Import below.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Outreach Email (Resend)</span>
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
                : integrations.email.reason || 'Configure SMTP env vars.'}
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

      {bulkProgress ? (
        <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-navy">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-navy border-t-transparent" />
          <span>{bulkProgress}</span>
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
            Searches Google Places worldwide (up to 20 businesses per search) with Google review counts so you can spot busy profiles immediately.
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

      {/* Tabs & Smart Targeting Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${
              activeTab === 'leads' ? 'bg-navy text-white' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Leads &amp; Audits ({visibleLeads.length})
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
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort prospects"
              className="min-h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
            >
              <option value="BEST_PROSPECTS">Best Prospects (Busy + Low Score)</option>
              <option value="LOWEST_SCORE">Lowest Scorecard First</option>
              <option value="BUSIEST">Busiest Profiles (Most Reviews)</option>
              <option value="NEWEST">Newest First</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            >
              <option value="ALL">All statuses</option>
              <option value="DISCOVERED">Discovered</option>
              <option value="AUDITED">Audited</option>
              <option value="EMAIL_SENT">Email sent</option>
              <option value="ENGAGED">Engaged (Hot)</option>
              <option value="BOOKED">Booked</option>
              <option value="BOUNCED">Bounced</option>
              <option value="UNSUBSCRIBED">Unsubscribed</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={onlyLowScore}
                onChange={(e) => setOnlyLowScore(e.target.checked)}
                className="rounded border-slate-300"
              />
              Low score (&lt; 7)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={onlyBusyProfiles}
                onChange={(e) => setOnlyBusyProfiles(e.target.checked)}
                className="rounded border-slate-300"
              />
              Busy (20+ reviews)
            </label>
          </div>
        ) : null}
      </div>

      {/* Bulk Action Bar */}
      {activeTab === 'leads' && visibleLeads.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-100/80 px-4 py-3">
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded border-slate-400"
              />
              Select all ({visibleLeads.length})
            </label>
            {selectedLeads.length > 0 ? (
              <span className="text-xs font-semibold text-navy">
                {selectedLeads.length} selected
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedLeads.length === 0 || Boolean(bulkProgress)}
              onClick={handleBulkAudit}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-45"
            >
              <Play className="h-3.5 w-3.5 text-navy" />
              Bulk Run Audits ({selectedLeads.length})
            </button>
            <button
              type="button"
              disabled={selectedSendableCount === 0 || Boolean(bulkProgress)}
              onClick={handleBulkSendEmails}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-navy px-3.5 text-xs font-semibold text-white hover:bg-navy-hover disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              Bulk Send Emails ({selectedSendableCount} ready)
            </button>
          </div>
        </div>
      ) : null}

      {/* Leads Table */}
      {activeTab === 'leads' ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading leads…</div>
          ) : visibleLeads.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No businesses match the current filters. Search above or clear a filter.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all visible businesses"
                      className="h-4 w-4 rounded border-slate-400"
                    />
                  </th>
                  <th className="px-4 py-3">Business &amp; Website</th>
                  <th className="px-4 py-3">Trade / Location</th>
                  <th className="px-4 py-3">Contact Email</th>
                  <th className="px-4 py-3">Scorecard</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleLeads.map((lead) => {
                  const latestAudit = lead.audits[0];
                  const isHotProspect =
                    (lead.googleReviewCount ?? 0) >= 20 &&
                    typeof latestAudit?.overallScore === 'number' &&
                    latestAudit.overallScore < 7;

                  return (
                    <tr
                      key={lead.id}
                      className={`hover:bg-slate-50/70 ${selectedIds.has(lead.id) ? 'bg-blue-50/40' : ''}`}
                    >
                      <td className="px-4 py-3 align-top">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(lead.id)}
                          onChange={() => toggleRow(lead.id)}
                          aria-label={`Select ${lead.businessName}`}
                          className="mt-1 h-4 w-4 rounded border-slate-400"
                        />
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-slate-900">{lead.businessName}</p>
                          {isHotProspect ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-800 border border-orange-200">
                              <Flame className="h-3 w-3" /> Hot Target
                            </span>
                          ) : null}
                        </div>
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
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            Google: <strong>{lead.googleRating}/5</strong> ({lead.googleReviewCount ?? 0} reviews)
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
                            <p
                              className={`text-sm font-bold ${
                                latestAudit.overallScore < 6
                                  ? 'text-red-700'
                                  : latestAudit.overallScore < 7.5
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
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
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {latestAudit.emailBouncedAt ? (
                                <span
                                  title={latestAudit.emailBounceReason || 'Bounced'}
                                  className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 border border-red-200"
                                >
                                  Bounced
                                </span>
                              ) : null}
                              {latestAudit.emailDeliveredAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                                  <MailCheck className="h-3 w-3" /> Delivered
                                </span>
                              ) : null}
                              {latestAudit.emailOpenedAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                                  <Eye className="h-3 w-3" /> Opened ({latestAudit.emailOpenCount || 1}x)
                                </span>
                              ) : null}
                              {latestAudit.emailClickedAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700 border border-purple-200">
                                  <MousePointerClick className="h-3 w-3" /> Clicked ({latestAudit.emailClickCount || 1}x)
                                </span>
                              ) : null}
                              {latestAudit.viewCount > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                                  Report viewed ({latestAudit.viewCount}x)
                                </span>
                              ) : null}
                              {latestAudit.hotAlertSentAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-800 border border-orange-200">
                                  <Flame className="h-3 w-3" /> Hot alert sent
                                </span>
                              ) : null}
                              {latestAudit.engagedFollowUpSentAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 border border-sky-200">
                                  24h follow-up sent
                                </span>
                              ) : null}
                              {latestAudit.unopenedBumpSentAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                                  2d bump sent
                                </span>
                              ) : null}
                              {!latestAudit.emailBouncedAt &&
                              !latestAudit.emailDeliveredAt &&
                              !latestAudit.emailOpenedAt &&
                              !latestAudit.emailClickedAt ? (
                                <span className="text-[11px] text-slate-500">
                                  Email: {latestAudit.emailStatus}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Not audited yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusPill(lead.status)}`}
                          >
                            {lead.status}
                          </span>
                          {lead.followUpPaused ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              <PauseCircle className="h-3 w-3" /> Follow-ups paused
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={auditingId === lead.id || Boolean(bulkProgress)}
                            onClick={() => handleRunAudit(lead)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5 text-navy" />
                            {auditingId === lead.id ? 'Auditing...' : latestAudit ? 'Re-audit' : 'Run Audit'}
                          </button>

                          {latestAudit && lead.status !== 'UNSUBSCRIBED' && lead.status !== 'BOUNCED' ? (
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

                          {latestAudit ? (
                            <button
                              type="button"
                              onClick={() => setTimelineModal(lead)}
                              title="View email & prospect activity timeline"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Timeline
                            </button>
                          ) : null}

                          {lead.status !== 'BOOKED' && lead.status !== 'UNSUBSCRIBED' && lead.status !== 'BOUNCED' ? (
                            <button
                              type="button"
                              disabled={togglingPauseId === lead.id}
                              onClick={() => handleTogglePause(lead)}
                              title={lead.followUpPaused ? 'Resume automated follow-ups' : 'Pause automated follow-ups'}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {lead.followUpPaused ? (
                                <>
                                  <PlayCircle className="h-3.5 w-3.5 text-emerald-700" />
                                  Resume
                                </>
                              ) : (
                                <>
                                  <PauseCircle className="h-3.5 w-3.5 text-amber-700" />
                                  Pause
                                </>
                              )}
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

      {/* Activity Timeline Modal */}
      {timelineModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Prospect activity timeline"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Activity Timeline — {timelineModal.businessName}
                </h3>
                <p className="text-xs text-slate-500">
                  {timelineModal.domain} · Status: {timelineModal.status}
                  {timelineModal.followUpPaused ? ' (Follow-ups paused)' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTimelineModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {timelineModal.audits[0]?.events && timelineModal.audits[0].events.length > 0 ? (
                <ol className="space-y-3">
                  {timelineModal.audits[0].events.map((ev) => (
                    <li
                      key={ev.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-navy">{ev.eventType}</span>
                        <span className="text-[11px] text-slate-500">
                          {new Date(ev.createdAt).toLocaleString('en-GB', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                      {ev.meta ? <p className="mt-1 text-slate-700">{ev.meta}</p> : null}
                      {ev.targetUrl ? (
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          Link: {ev.targetUrl}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="py-8 text-center text-sm text-slate-500">
                  No tracked email or scorecard events recorded yet for this prospect.
                </p>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setTimelineModal(null)}
                className="rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-navy-hover"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
