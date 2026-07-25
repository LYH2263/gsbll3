import { ref } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { sendHeartbeat, recordCheating } from '@/api';

/**
 * Exam heartbeat + disconnect-resume controller.
 *
 * <p>Implements the second-round HB rules and appendix needles:
 * <ul>
 *   <li>HB-1 / SEED-007 / CFG-008: interval comes from config (default 15s, positive integer).</li>
 *   <li>HB-2 / APP-017: 5 consecutive failures force submit; toast contains 「网络异常达到上限」.</li>
 *   <li>HB-3 / SEED-021 / APP-041: 180s disconnect grace; progress restore reuses the
 *       first-round local-progress module — this file never writes localStorage itself.</li>
 *   <li>HB-4 / API-012 / APP-089 / API-042: POST /api/exams/{examId}/heartbeat with fixed
 *       request fields clientTs/tabSwitchCount/unansweredCount and response resumeToken/serverTs.</li>
 *   <li>UI-019: status is one of 已连接 / 重试中 / 已断线 (Chinese only).</li>
 *   <li>UX-022: grace countdown renders as 「剩余续考 M分SS秒」.</li>
 *   <li>LOG-015: each failure is logged via the first-round cheat endpoint with
 *       type HEARTBEAT_FAIL and a detail containing the consecutive-failure count.</li>
 *   <li>LOG-132: on HTTP 502 the retry backoff grows exponentially from 400ms up to 6400ms.</li>
 *   <li>APP-066: forced submit calls the same first-round submit entry (passed in), never a new one.</li>
 * </ul>
 *
 * @param {Object} opts controller dependencies
 * @param {string|number} opts.examId the exam id
 * @param {import('vue').Ref<number>} opts.intervalSecRef ref/getter for the configured interval (seconds)
 * @param {import('vue').ComputedRef<boolean>} opts.isAnalysis whether the view is read-only analysis mode
 * @param {() => number} opts.getTabSwitchCount reads the current tab-switch count (kept separate from heartbeat failures)
 * @param {() => number} opts.getUnansweredCount reads the current unanswered-question count
 * @param {(auto: boolean) => void} opts.onForceSubmit first-round submit entry, invoked as onForceSubmit(true)
 * @returns {{
 *   status: import('vue').Ref<string>,
 *   resumeToken: import('vue').Ref<?string>,
 *   graceText: import('vue').Ref<string>,
 *   start: () => void,
 *   stop: () => void
 * }} heartbeat state and lifecycle controls
 */
export function useHeartbeat({ examId, intervalSecRef, isAnalysis, getTabSwitchCount, getUnansweredCount, onForceSubmit }) {
  const STATUS_CONNECTED = '已连接';
  const STATUS_RETRYING = '重试中';
  const STATUS_DISCONNECTED = '已断线';

  const MAX_FAILURES = 5;          // HB-2 / APP-017
  const GRACE_SECONDS = 180;       // HB-3 / SEED-021
  const BACKOFF_START_MS = 400;    // LOG-132
  const BACKOFF_MAX_MS = 6400;     // LOG-132

  const status = ref(STATUS_CONNECTED);
  const resumeToken = ref(null);
  const graceText = ref('');

  const failureStreak = ref(0);
  const beatTimer = ref(null);
  const retryTimer = ref(null);
  const graceTimer = ref(null);
  const backoffMs = ref(BACKOFF_START_MS);
  const stopped = ref(false);

  /**
   * Formats the grace countdown as 「剩余续考 M分SS秒」 (UX-022).
   * @param {number} totalSeconds remaining grace seconds
   * @returns {string} the formatted countdown label
   */
  const formatGrace = (totalSeconds) => {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `剩余续考 ${m}分${s < 10 ? '0' + s : s}秒`;
  };

  /**
   * Reports a heartbeat failure to the server via the first-round cheat log
   * endpoint (LOG-015: type HEARTBEAT_FAIL, detail carries the streak count).
   * @param {number} streak the current consecutive-failure count
   */
  const logHeartbeatFail = (streak) => {
    recordCheating(examId, {
      type: 'HEARTBEAT_FAIL',
      detail: `连续失败次数=${streak}`,
    }).catch((e) => console.error('Failed to log HEARTBEAT_FAIL', e));
  };

  /**
   * Starts the 180s disconnect grace window (HB-3). While counting down the
   * status is 已断线 and a 「剩余续考 M分SS秒」 label is shown; on timeout the
   * student is prompted to re-enter or submit (SEED-021, no silent resume).
   */
  const startGrace = () => {
    if (graceTimer.value) return; // already in grace
    let remaining = GRACE_SECONDS;
    graceText.value = formatGrace(remaining);
    graceTimer.value = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        clearInterval(graceTimer.value);
        graceTimer.value = null;
        graceText.value = '';
        Modal.warning({
          title: '连接已断开',
          content: '断线续考时间已用尽，请重新进入考试或立即交卷。',
          okText: '立即交卷',
          onOk: () => onForceSubmit && onForceSubmit(true),
        });
      } else {
        graceText.value = formatGrace(remaining);
      }
    }, 1000);
  };

  /** Clears the grace window countdown, if running. */
  const clearGrace = () => {
    if (graceTimer.value) {
      clearInterval(graceTimer.value);
      graceTimer.value = null;
    }
    graceText.value = '';
  };

  /**
   * Handles a failed heartbeat: increments the streak (kept separate from the
   * tab-switch count), logs it, updates status, forces submit at the limit
   * (HB-2), enters grace, and schedules a retry with 502-aware backoff (LOG-132).
   * @param {*} error the axios error (used to detect HTTP 502)
   */
  const onFailure = (error) => {
    failureStreak.value++;
    logHeartbeatFail(failureStreak.value);

    if (failureStreak.value >= MAX_FAILURES) {
      status.value = STATUS_DISCONNECTED;
      clearGrace();
      Modal.error({
        title: '考试连接中断',
        // HB-2 / APP-017: fixed wording must contain 「网络异常达到上限」
        content: '网络异常达到上限，系统已自动交卷。',
        onOk: () => onForceSubmit && onForceSubmit(true),
      });
      stop();
      return;
    }

    status.value = STATUS_RETRYING;
    startGrace();

    // LOG-132: exponential backoff from 400ms up to 6400ms specifically for 502
    const is502 = error?.response?.status === 502;
    let delay = intervalSecRef.value * 1000;
    if (is502) {
      delay = backoffMs.value;
      backoffMs.value = Math.min(backoffMs.value * 2, BACKOFF_MAX_MS);
    }
    scheduleRetry(delay);
  };

  /**
   * Sends one heartbeat with the fixed payload (APP-089) and processes the
   * response (API-042). On success resets failure state and status to 已连接.
   */
  const beat = async () => {
    if (stopped.value) return;
    try {
      const res = await sendHeartbeat(examId, {
        clientTs: Date.now(),
        tabSwitchCount: getTabSwitchCount(),
        unansweredCount: getUnansweredCount(),
      });
      resumeToken.value = res.data.resumeToken;
      failureStreak.value = 0;
      backoffMs.value = BACKOFF_START_MS;
      status.value = STATUS_CONNECTED;
      clearGrace();
    } catch (e) {
      onFailure(e);
    }
  };

  /**
   * Schedules a single delayed retry beat (used after failures/backoff).
   * @param {number} delayMs delay before the retry, in milliseconds
   */
  const scheduleRetry = (delayMs) => {
    clearTimeout(retryTimer.value);
    retryTimer.value = setTimeout(beat, delayMs);
  };

  /**
   * Starts periodic heartbeats at the configured interval. No-op in analysis mode.
   */
  const start = () => {
    if (isAnalysis.value) return;
    stopped.value = false;
    beat(); // immediate first beat
    beatTimer.value = setInterval(beat, Math.max(1, intervalSecRef.value) * 1000);
  };

  /**
   * Stops all heartbeat timers, retries and the grace countdown.
   */
  const stop = () => {
    stopped.value = true;
    clearInterval(beatTimer.value);
    beatTimer.value = null;
    clearTimeout(retryTimer.value);
    retryTimer.value = null;
    clearGrace();
  };

  return { status, resumeToken, graceText, start, stop };
}
