import { ref, unref, onUnmounted } from 'vue';
import { notification } from 'ant-design-vue';

/**
 * @typedef {Object} ExamTimerOptions
 * @property {number|import('vue').Ref<number>|import('vue').ComputedRef<number>} duration - Total exam duration in minutes. May be a plain number, ref, or computed ref.
 * @property {() => void} onTimeout - Callback invoked when the countdown reaches zero.
 */

/**
 * @typedef {Object} ExamTimerReturn
 * @property {import('vue').Ref<number>} timeLeft - Reactive remaining seconds.
 * @property {import('vue').Ref<boolean>} reminderSent - Whether the 5-minute reminder has been shown.
 * @property {(seconds: number) => string} formatTime - Formats seconds to "M:SS".
 * @property {() => void} startTimer - Starts the countdown interval.
 * @property {() => void} stopTimer - Clears the countdown interval.
 */

/**
 * Composable that manages the exam countdown timer, including the five-minute
 * remaining warning notification and automatic submission when time expires.
 *
 * @param {ExamTimerOptions} options - Timer configuration and timeout callback.
 * @returns {ExamTimerReturn} Reactive timer state and control functions.
 */
export function useExamTimer({ duration, onTimeout }) {
  const timeLeft = ref(0);
  const reminderSent = ref(false);
  let timerId = null;

  /**
   * Formats a number of seconds into a "M:SS" string for display.
   * @param {number} seconds - The seconds value to format.
   * @returns {string} Formatted time string.
   */
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' + s : s}`;
  };

  /**
   * Starts the one-second countdown interval. When fewer than 300 seconds
   * remain and the reminder has not been sent yet, a warning notification is
   * displayed. When time reaches zero the interval is cleared and the
   * onTimeout callback is invoked.
   * @returns {void}
   */
  const startTimer = () => {
    const mins = unref(duration) || 0;
    timeLeft.value = mins * 60;
    reminderSent.value = false;
    timerId = setInterval(() => {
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
        clearInterval(timerId);
        timerId = null;
        if (typeof onTimeout === 'function') {
          onTimeout();
        }
      }
    }, 1000);
  };

  /**
   * Clears the countdown interval so the timer stops ticking.
   * Safe to call multiple times or when the timer is already stopped.
   * @returns {void}
   */
  const stopTimer = () => {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  };

  onUnmounted(() => {
    stopTimer();
  });

  return {
    timeLeft,
    reminderSent,
    formatTime,
    startTimer,
    stopTimer,
  };
}
