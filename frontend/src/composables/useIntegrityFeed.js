import { ref, onUnmounted, unref } from 'vue';
import { getIntegrityFeed, exportIntegrityCsv, proctorForceSubmit } from '@/api';

/**
 * @typedef {Object} IntegrityStudent
 * @property {number} studentId
 * @property {string} username
 * @property {string} fullName
 * @property {number} submissionId
 * @property {number} tabSwitchCount
 * @property {number} heartbeatFailCount
 * @property {number} riskScore
 * @property {string} statusLabel
 * @property {boolean} inGraceResume
 */

/**
 * @typedef {Object} UseIntegrityFeedReturn
 * @property {import('vue').Ref<IntegrityStudent[]>} students - Current integrity feed
 * @property {import('vue').Ref<boolean>} loading - Loading state
 * @property {import('vue').Ref<string|null>} error - Error message if any
 * @property {function(): Promise<void>} refresh - Manually trigger a refresh
 * @property {function(): void} startPolling - Begin automatic polling
 * @property {function(): void} stopPolling - Stop automatic polling
 * @property {function(number): Promise<void>} forceSubmit - Force-submit a student (round-1 locked entry)
 * @property {function(): Promise<void>} exportCsv - Download integrity CSV
 */

const DEFAULT_POLL_SEC = 20;

/**
 * Composable powering the teacher integrity board (诚信看板).
 *
 * Responsibilities:
 * - Periodically fetch integrity summaries from GET /api/exams/{examId}/integrity-feed
 * - Poll interval configurable via system config `exam.integrity.poll.sec` (default 20) (IG-CFG-012 / IG-APP-004)
 * - Provide force-submit action routed through the backend's round-1-aligned proctor endpoint
 * - Provide CSV export (integrity-{examId}.csv, UTF-8 BOM) (IG-EXPORT-005)
 *
 * Heartbeat and risk-score logic remain on the server/round-2 — this composable
 * does not re-implement them (IG-APP-051 / IG-COMPAT-009).
 *
 * @param {string|number} examId
 * @param {number|import('vue').Ref<number>} configuredPollSec - Poll interval in seconds (number or ref); falls back to 20
 * @returns {UseIntegrityFeedReturn}
 */
export function useIntegrityFeed(examId, configuredPollSec) {
  const students = ref(/** @type {IntegrityStudent[]} */ ([]));
  const loading = ref(false);
  const error = ref(/** @type {string|null} */ (null));
  let pollTimer = /** @type {number|null} */ (null);
  let stopped = false;

  const getPollSec = () => {
    const v = unref(configuredPollSec);
    return v && Number.isInteger(v) && v > 0 ? v : DEFAULT_POLL_SEC;
  };

  /**
   * Fetch the latest integrity feed from the server (IG-APP-051: server is source of truth).
   */
  const refresh = async () => {
    try {
      loading.value = true;
      error.value = null;
      const res = await getIntegrityFeed(examId);
      students.value = res.data || [];
    } catch (/** @type {unknown} */ e) {
      error.value = '诚信看板加载失败';
      console.error('integrity feed error', e);
    } finally {
      loading.value = false;
    }
  };

  const scheduleNext = () => {
    if (stopped) return;
    if (pollTimer !== null) clearTimeout(pollTimer);
    pollTimer = window.setTimeout(async () => {
      await refresh();
      scheduleNext();
    }, getPollSec() * 1000);
  };

  const startPolling = () => {
    stopped = false;
    refresh();
    scheduleNext();
  };

  const stopPolling = () => {
    stopped = true;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  /**
   * Trigger proctor-forced submission for a student (IG-APP-074).
   * The backend logs PROCTOR_FORCE_SUBMIT and finalizes through the round-1 entry.
   * @param {number} studentId
   */
  const forceSubmit = async (studentId) => {
    await proctorForceSubmit(examId, studentId);
    await refresh();
  };

  /**
   * Download the integrity CSV export (IG-EXPORT-005).
   */
  const exportCsv = async () => {
    const res = await exportIntegrityCsv(examId);
    const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `integrity-${examId}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  onUnmounted(() => {
    stopPolling();
  });

  return {
    students,
    loading,
    error,
    refresh,
    startPolling,
    stopPolling,
    forceSubmit,
    exportCsv,
  };
}
