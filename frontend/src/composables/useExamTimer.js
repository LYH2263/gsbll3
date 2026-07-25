import { ref, onUnmounted } from 'vue';
import { notification } from 'ant-design-vue';

/**
 * @typedef {Object} UseExamTimerReturn
 * @property {import('vue').Ref<number>} timeLeft - Remaining time in seconds
 * @property {import('vue').Ref<boolean>} reminderSent - Whether the 5-minute reminder has been shown
 * @property {function(number): void} startTimer - Start countdown with given total seconds
 * @property {function(): void} stopTimer - Stop and clear the interval
 * @property {function(number): string} formatTime - Format seconds to M:SS display string
 */

/**
 * Composable managing the exam countdown timer.
 *
 * Responsibilities:
 * - Decrement remaining time every second
 * - Trigger a one-time warning notification when ≤ 5 minutes remain
 * - Invoke `onTimeUp` callback when time reaches zero (auto-submit)
 *
 * @param {function(): void | Promise<void>} onTimeUp - Callback fired when countdown reaches zero
 * @returns {UseExamTimerReturn} Reactive timer state and control functions
 */
export function useExamTimer(onTimeUp) {
  const timeLeft = ref(0);
  const reminderSent = ref(false);
  let timerHandle = null;

  /**
   * Format a number of seconds into a human-readable M:SS string.
   * @param {number} seconds
   * @returns {string} Formatted time string (e.g. "5:03")
   */
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' + s : s}`;
  };

  /**
   * Start the countdown timer.
   * Sets `timeLeft` to the given total seconds and begins the 1-second interval.
   * @param {number} totalSeconds - Total exam duration in seconds
   */
  const startTimer = (totalSeconds) => {
    stopTimer();
    timeLeft.value = totalSeconds;
    reminderSent.value = false;
    timerHandle = setInterval(() => {
      if (timeLeft.value > 0) {
        timeLeft.value--;
        if (timeLeft.value <= 300 && !reminderSent.value) {
          notification.warning({
            message: '考试提醒',
            description: '距离考试结束还有不到 5 分钟，请妥善安排答题进度并及时交卷。',
            duration: 10,
          });
          reminderSent.value = true;
        }
      } else {
        stopTimer();
        if (typeof onTimeUp === 'function') {
          onTimeUp();
        }
      }
    }, 1000);
  };

  /**
   * Stop the countdown and clear the interval handle.
   * Safe to call multiple times or when no timer is running.
   */
  const stopTimer = () => {
    if (timerHandle !== null) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  };

  onUnmounted(() => {
    stopTimer();
  });

  return {
    timeLeft,
    reminderSent,
    startTimer,
    stopTimer,
    formatTime,
  };
}
