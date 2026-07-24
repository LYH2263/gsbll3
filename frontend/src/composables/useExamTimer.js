import { ref } from 'vue';
import { notification } from 'ant-design-vue';

/**
 * Exam countdown timer logic. Owns the remaining-time state and the interval,
 * fires a one-time "5 minutes left" reminder, and invokes a callback when the
 * time runs out (used to trigger auto-submit).
 *
 * @param {() => void} onTimeout callback invoked once when the countdown reaches 0
 * @returns {{
 *   timeLeft: import('vue').Ref<number>,
 *   start: (seconds: number) => void,
 *   stop: () => void,
 *   formatTime: (seconds: number) => string
 * }} timer state and controls
 */
export function useExamTimer(onTimeout) {
  const timeLeft = ref(0);
  const timer = ref(null);
  const reminderSent = ref(false);

  /**
   * Starts (or restarts) the countdown from the given number of seconds.
   * @param {number} seconds initial remaining time in seconds
   */
  const start = (seconds) => {
    timeLeft.value = seconds;
    reminderSent.value = false;
    timer.value = setInterval(() => {
      if (timeLeft.value > 0) {
        timeLeft.value--;

        // 5-minute reminder
        if (timeLeft.value <= 300 && !reminderSent.value) {
          notification.warning({
            message: '考试提醒',
            description: '距离考试结束还有不到 5 分钟，请妥善安排答题进度并及时交卷。',
            duration: 10,
          });
          reminderSent.value = true;
        }
      } else {
        stop();
        if (typeof onTimeout === 'function') onTimeout();
      }
    }, 1000);
  };

  /**
   * Stops and clears the countdown interval. Safe to call multiple times.
   */
  const stop = () => {
    clearInterval(timer.value);
    timer.value = null;
  };

  /**
   * Formats a seconds value as {@code m:ss}.
   * @param {number} seconds the seconds to format
   * @returns {string} formatted {@code m:ss} string
   */
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' + s : s}`;
  };

  return { timeLeft, start, stop, formatTime };
}
