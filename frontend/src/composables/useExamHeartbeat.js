import { ref, computed, onUnmounted } from 'vue';
import { sendHeartbeat, recordCheating } from '@/api';
import { Modal } from 'ant-design-vue';

/**
 * @typedef {Object} HeartbeatOptions
 * @property {string|number} examId - The exam identifier used in the heartbeat URL.
 * @property {import('vue').Ref<Object>} answers - Reactive answers map used to compute unansweredCount.
 * @property {import('vue').Ref<number>} totalQuestions - Reactive total number of questions.
 * @property {import('vue').Ref<number>} tabSwitchCount - Reactive tab-switch counter as observed by the client.
 * @property {() => Promise<void>} onForceSubmit - Callback invoked when 5 consecutive heartbeat failures occur. Must delegate to the round-1 submission entry (useExamSubmission.forceSubmit).
 * @property {number} [intervalSec] - Interval between successful heartbeats in seconds; defaults to 15 (CFG-008).
 */

/**
 * @typedef {Object} HeartbeatReturn
 * @property {import('vue').Ref<string>} connState - One of '已连接' | '重试中' | '已断线' (UI-019).
 * @property {import('vue').Ref<string>} resumeToken - Latest resume token returned by the server.
 * @property {import('vue').Ref<boolean>} inGrace - True while the 180-second resume countdown is running.
 * @property {import('vue').Ref<string>} graceText - Formatted remaining time (UX-022).
 * @property {() => void} start - Begin sending heartbeats.
 * @property {() => void} stop - Stop all timers and reset state.
 */

/** 连续失败上限（HB-2）。 */
const FAIL_LIMIT = 5;
/** 断线续考宽限秒数（HB-3 / SEED-021）。 */
const GRACE_SECONDS = 180;
/** 502 退避起始毫秒（LOG-132）。 */
const BACKOFF_BASE_MS = 400;
/** 502 退避上限毫秒（LOG-132）。 */
const BACKOFF_MAX_MS = 6400;

/**
 * Formats a number of seconds as 「剩余续考 M分SS秒」 per UX-022.
 *
 * @param {number} seconds - The remaining seconds in the grace window.
 * @returns {string} The Chinese-formatted countdown string.
 */
function formatGrace(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `剩余续考 ${m}分${r < 10 ? '0' + r : r}秒`;
}

/**
 * Composable that implements student-side heartbeat (HB-1 ~ HB-5), consecutive
 * failure handling (HB-2), and the 180-second resume grace window (HB-3 /
 * SEED-021). It relies on the round-1 local progress store (useExamProgress)
 * for answer persistence and does not itself re-implement storage (APP-041).
 * Forced submission reuses the round-1 useExamSubmission.forceSubmit entry
 * (APP-066). The SNAPSHOT event name used by useAntiCheat is not touched
 * (API-077).
 *
 * @param {HeartbeatOptions} options - Heartbeat configuration.
 * @returns {HeartbeatReturn} Reactive state and lifecycle functions.
 */
export function useExamHeartbeat({ examId, answers, totalQuestions, tabSwitchCount, onForceSubmit, intervalSec = 15 }) {
  const connState = ref('已连接');
  const resumeToken = ref('');
  const inGrace = ref(false);
  const graceSecondsLeft = ref(GRACE_SECONDS);
  const graceText = computed(() => formatGrace(graceSecondsLeft.value));

  let heartbeatTimer = null;
  let graceTimer = null;
  let backoffMs = 0;
  let consecutiveFailures = 0;
  let stopped = false;

  /**
   * Counts how many questions have not yet been answered. An answer is
   * considered present when the key exists and the value is a non-empty
   * string, or a non-empty array for MULTI.
   * @returns {number}
   */
  const countUnanswered = () => {
    const total = totalQuestions.value || 0;
    const map = answers.value || {};
    let answered = 0;
    for (const key of Object.keys(map)) {
      const v = map[key];
      if (v === undefined || v === null) continue;
      if (Array.isArray(v) && v.length === 0) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      answered++;
    }
    return Math.max(0, total - answered);
  };

  /**
   * Computes the next exponential backoff delay after a 502 response,
   * starting at 400 ms and capped at 6400 ms (LOG-132).
   * @returns {number} Delay in milliseconds.
   */
  const nextBackoff = () => {
    if (backoffMs === 0) {
      backoffMs = BACKOFF_BASE_MS;
    } else {
      backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
    }
    return backoffMs;
  };

  /** Resets backoff state after a successful heartbeat. */
  const resetBackoff = () => {
    backoffMs = 0;
  };

  /**
   * Stops the grace countdown timer and clears its state.
   * @returns {void}
   */
  const clearGrace = () => {
    if (graceTimer) {
      clearInterval(graceTimer);
      graceTimer = null;
    }
    inGrace.value = false;
    graceSecondsLeft.value = GRACE_SECONDS;
  };

  /**
   * Starts the 180-second resume grace countdown. If recovery does not occur
   * before it elapses, a Chinese-confirm modal is shown offering the choice
   * between re-entering (reload, preserving local progress) and forced
   * submission (SEED-021 / UX-022).
   * @returns {void}
   */
  const startGraceCountdown = () => {
    if (inGrace.value) return;
    inGrace.value = true;
    graceSecondsLeft.value = GRACE_SECONDS;
    connState.value = '已断线';
    graceTimer = setInterval(() => {
      graceSecondsLeft.value--;
      if (graceSecondsLeft.value <= 0) {
        clearGrace();
        stop();
        Modal.confirm({
          title: '考试连接已断开',
          content: '续考宽限已过，请勿静默续考。您可以重新进入考场（本地已保存进度），或立即交卷。',
          okText: '立即交卷',
          cancelText: '重新进入',
          onOk: async () => {
            if (typeof onForceSubmit === 'function') {
              await onForceSubmit();
            }
          },
          onCancel: () => {
            window.location.reload();
          },
        });
      }
    }, 1000);
  };

  /**
   * Called when a heartbeat succeeds. Resets failure counters, stores the
   * resumeToken, clears the grace window, and schedules the next heartbeat.
   * @param {{resumeToken: string, serverTs: number}} data - Response payload.
   * @returns {void}
   */
  const handleSuccess = (data) => {
    consecutiveFailures = 0;
    resetBackoff();
    if (data && data.resumeToken) {
      resumeToken.value = data.resumeToken;
    }
    connState.value = '已连接';
    clearGrace();
    scheduleNext(intervalSec * 1000);
  };

  /**
   * Called when a heartbeat fails (network error, 502, 410, etc.). After 5
   * consecutive failures the force-submit callback is invoked using the
   * round-1 submission entry. During the 502 backoff sequence the state is
   * '重试中'. After the threshold the grace countdown starts.
   * @param {any} [err] - The axios error object.
   * @returns {void}
   */
  const handleFailure = (err) => {
    consecutiveFailures++;

    // Report the failure to the existing record-cheating endpoint (round 1
    // API) with type HEARTBEAT_FAIL per LOG-015, so the server-side
    // heartbeatFailCount and inGraceResume flags are maintained for the
    // teacher integrity board. Best-effort: we don't await or recursively
    // fail here.
    recordCheating(examId, {
      type: 'HEARTBEAT_FAIL',
      detail: `连续心跳失败 ${consecutiveFailures} 次`,
    }).catch(() => {});

    if (consecutiveFailures >= FAIL_LIMIT) {
      connState.value = '已断线';
      // 提示须含「网络异常达到上限」（HB-2 / APP-017）。
      Modal.error({
        title: '网络异常达到上限',
        content: '连续心跳失败 5 次，系统将为您自动交卷。',
        onOk: async () => {
          stop();
          if (typeof onForceSubmit === 'function') {
            await onForceSubmit();
          }
        },
      });
      return;
    }

    connState.value = '重试中';

    // 502: exponential backoff 400ms -> 6400ms (LOG-132). Other errors retry
    // at the standard interval.
    const status = err && err.response ? err.response.status : 0;
    if (status === 502) {
      startGraceCountdown();
      scheduleNext(nextBackoff());
    } else {
      // Keep the grace countdown running while we retry; if a future attempt
      // succeeds clearGrace() will reset it.
      if (!inGrace.value) {
        startGraceCountdown();
      }
      scheduleNext(intervalSec * 1000);
    }
  };

  /**
   * Schedules the next heartbeat after the given delay, clearing any existing
   * pending timer first.
   * @param {number} delayMs - Delay in milliseconds.
   * @returns {void}
   */
  const scheduleNext = (delayMs) => {
    if (stopped) return;
    if (heartbeatTimer) {
      clearTimeout(heartbeatTimer);
    }
    heartbeatTimer = setTimeout(() => {
      tick();
    }, delayMs);
  };

  /**
   * Sends a single heartbeat request with the fixed field names clientTs,
   * tabSwitchCount, unansweredCount (APP-089). The request goes through the
   * round-1 api wrapper (APP-003).
   * @returns {Promise<void>}
   */
  const tick = async () => {
    if (stopped) return;
    const payload = {
      clientTs: Date.now(),
      tabSwitchCount: tabSwitchCount.value || 0,
      unansweredCount: countUnanswered(),
    };
    try {
      const res = await sendHeartbeat(examId, payload);
      handleSuccess(res.data);
    } catch (err) {
      handleFailure(err);
    }
  };

  /**
   * Begins the heartbeat loop with an immediate first beat.
   * @returns {void}
   */
  const start = () => {
    stopped = false;
    connState.value = '已连接';
    tick();
  };

  /**
   * Stops the heartbeat loop and clears the grace countdown. Used on
   * unmount and when the exam has been submitted.
   * @returns {void}
   */
  const stop = () => {
    stopped = true;
    if (heartbeatTimer) {
      clearTimeout(heartbeatTimer);
      heartbeatTimer = null;
    }
    clearGrace();
  };

  onUnmounted(stop);

  return {
    connState,
    resumeToken,
    inGrace,
    graceText,
    start,
    stop,
  };
}
