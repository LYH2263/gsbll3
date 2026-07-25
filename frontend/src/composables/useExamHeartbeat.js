import { ref, computed, onUnmounted, unref } from 'vue';
import { Modal } from 'ant-design-vue';
import { sendHeartbeat, recordCheating } from '@/api';

/**
 * @typedef {'connected'|'retrying'|'disconnected'} HeartbeatStatus
 */

/**
 * @typedef {Object} UseExamHeartbeatReturn
 * @property {import('vue').Ref<HeartbeatStatus>} connectionStatus - 已连接 / 重试中 / 已断线
 * @property {import('vue').Ref<number>} consecutiveFailures - Count of consecutive failed heartbeats
 * @property {import('vue').Ref<string|null>} resumeToken - Server-issued resume token
 * @property {import('vue').Ref<number>} graceSecondsRemaining - Seconds remaining in resume grace window
 * @property {import('vue').ComputedRef<string>} graceDisplay - Formatted "剩余续考 M分SS秒"
 * @property {function(): void} start - Begin sending periodic heartbeats
 * @property {function(): void} stop - Stop all timers and heartbeat sending
 */

const DEFAULT_INTERVAL_SEC = 15;
const MAX_FAILURES_BEFORE_FORCE_SUBMIT = 5;
const GRACE_PERIOD_SEC = 180;
const BACKOFF_BASE_MS = 400;
const BACKOFF_CAP_MS = 6400;

/**
 * Composable managing exam session heartbeats, network failure detection,
 * forced submission on prolonged outage, and resume-grace handling.
 *
 * All forced submissions route back through the round-1 submission entry
 * (useExamSubmission.handleSubmit) to avoid duplicating submit logic (APP-066).
 *
 * @param {string|number} examId
 * @param {import('vue').Ref<Object>} answersRef - Reactive answers map (for unansweredCount calculation)
 * @param {import('vue').Ref<number>|import('vue').ComputedRef<number>} totalQuestionCount - Total number of questions
 * @param {import('vue').Ref<number>} tabSwitchCountRef - Current tab-switch count to report
 * @param {number | import('vue').Ref<number>} configuredIntervalSec - Interval in seconds (number or ref); falls back to 15
 * @param {function(boolean): void | Promise<void>} forceSubmitFn - Callback to trigger round-1 force-submit entry
 * @returns {UseExamHeartbeatReturn}
 */
export function useExamHeartbeat(
  examId,
  answersRef,
  totalQuestionCount,
  tabSwitchCountRef,
  configuredIntervalSec,
  forceSubmitFn
) {
  /** @type {HeartbeatStatus} */
  const connectionStatus = ref('connected');
  const consecutiveFailures = ref(0);
  const resumeToken = ref(/** @type {string|null} */ (null));
  const graceSecondsRemaining = ref(0);

  let heartbeatTimer = /** @type {number|null} */ (null);
  let retryTimer = /** @type {number|null} */ (null);
  let graceTimer = /** @type {number|null} */ (null);
  let stopped = false;

  /** Resolve the effective interval, reading the ref reactively each call. */
  const getIntervalSec = () => {
    const v = unref(configuredIntervalSec);
    return v && v > 0 ? v : DEFAULT_INTERVAL_SEC;
  };

  const graceDisplay = computed(() => {
    const s = graceSecondsRemaining.value;
    if (s <= 0) return '';
    const m = Math.floor(s / 60);
    const ss = String(s % 60).padStart(2, '0');
    return `剩余续考 ${m}分${ss}秒`;
  });

  /**
   * Calculate the count of questions that have no answer yet.
   * @returns {number}
   */
  const countUnanswered = () => {
    const answered = Object.keys(answersRef.value).filter(
      (k) => answersRef.value[k] !== undefined && answersRef.value[k] !== ''
    ).length;
    return Math.max(0, (totalQuestionCount.value || 0) - answered);
  };

  /**
   * Clear all active timers.
   */
  const clearAllTimers = () => {
    if (heartbeatTimer !== null) {
      clearTimeout(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (graceTimer !== null) {
      clearInterval(graceTimer);
      graceTimer = null;
    }
  };

  /**
   * Start the 180-second resume grace countdown. When it reaches zero,
   * the student can no longer silently resume and must submit or re-enter (SEED-021).
   */
  const startGraceCountdown = () => {
    graceSecondsRemaining.value = GRACE_PERIOD_SEC;
    if (graceTimer !== null) clearInterval(graceTimer);
    graceTimer = window.setInterval(() => {
      graceSecondsRemaining.value = Math.max(0, graceSecondsRemaining.value - 1);
      if (graceSecondsRemaining.value <= 0) {
        if (graceTimer !== null) {
          clearInterval(graceTimer);
          graceTimer = null;
        }
      }
    }, 1000);
  };

  /**
   * Stop the grace countdown (called when heartbeat succeeds after reconnect).
   */
  const stopGraceCountdown = () => {
    graceSecondsRemaining.value = 0;
    if (graceTimer !== null) {
      clearInterval(graceTimer);
      graceTimer = null;
    }
  };

  /**
   * Compute exponential backoff delay for retries, capped at 6400ms (LOG-132).
   * @param {number} attempt - zero-based retry attempt number
   * @returns {number} delay in milliseconds
   */
  const backoffDelay = (attempt) => {
    const delay = BACKOFF_BASE_MS * Math.pow(2, attempt);
    return Math.min(delay, BACKOFF_CAP_MS);
  };

  /**
   * Send a single heartbeat. On failure, increment counter, update UI status,
   * schedule a retry, and eventually trigger forced submission at 5 failures.
   * @param {number} retryAttempt - current retry attempt (0 for normal)
   */
  const doHeartbeat = async (retryAttempt = 0) => {
    if (stopped) return;

    try {
      const payload = {
        clientTs: Date.now(),
        tabSwitchCount: tabSwitchCountRef.value || 0,
        unansweredCount: countUnanswered(),
      };
      const res = await sendHeartbeat(examId, payload);

      consecutiveFailures.value = 0;
      connectionStatus.value = 'connected';
      if (res.data && res.data.resumeToken) {
        resumeToken.value = res.data.resumeToken;
      }
      stopGraceCountdown();

      scheduleNextHeartbeat(getIntervalSec() * 1000);
    } catch (/** @type {unknown} */ err) {
      if (stopped) return;

      consecutiveFailures.value += 1;
      const is502 =
        /** @type {{response?: {status?: number}}} */ (err)?.response?.status === 502;

      if (consecutiveFailures.value >= MAX_FAILURES_BEFORE_FORCE_SUBMIT) {
        connectionStatus.value = 'disconnected';
        stopGraceCountdown();

        Modal.error({
          title: '网络异常达到上限',
          content: '网络异常达到上限，系统将自动交卷。',
          okText: '确认',
          onOk: async () => {
            try {
              await recordCheating(examId, {
                type: 'HEARTBEAT_FAIL',
                detail: `连续失败次数=${consecutiveFailures.value}`,
              });
            } catch (_) { /* best-effort logging */ }
            forceSubmitFn(true);
          },
        });
        return;
      }

      connectionStatus.value = 'retrying';
      if (consecutiveFailures.value === 1) {
        startGraceCountdown();
      }

      const delay = is502 ? backoffDelay(retryAttempt) : getIntervalSec() * 1000;
      retryTimer = window.setTimeout(() => doHeartbeat(retryAttempt + 1), delay);
    }
  };

  /**
   * Schedule the next normal heartbeat after a successful one.
   * @param {number} ms delay in milliseconds
   */
  const scheduleNextHeartbeat = (ms) => {
    if (heartbeatTimer !== null) clearTimeout(heartbeatTimer);
    heartbeatTimer = window.setTimeout(() => doHeartbeat(0), ms);
  };

  /**
   * Begin periodic heartbeat sending. Sends the first beat immediately.
   */
  const start = () => {
    stopped = false;
    doHeartbeat(0);
  };

  /**
   * Stop all heartbeat activity and clear timers.
   */
  const stop = () => {
    stopped = true;
    clearAllTimers();
  };

  onUnmounted(() => {
    stop();
  });

  return {
    connectionStatus,
    consecutiveFailures,
    resumeToken,
    graceSecondsRemaining,
    graceDisplay,
    start,
    stop,
  };
}
