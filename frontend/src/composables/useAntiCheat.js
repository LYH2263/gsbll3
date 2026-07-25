import { ref, onUnmounted } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { recordCheating } from '@/api';

/**
 * @typedef {Object} AntiCheatOptions
 * @property {string|number} examId - The exam identifier used when reporting events.
 * @property {import('vue').Ref<boolean>} isAnalysis - Reactive flag indicating analysis mode (anti-cheat disabled).
 * @property {import('vue').Ref<number>} timeLeft - Reactive remaining seconds (used to avoid events after time-out).
 * @property {import('vue').Ref<Object|null>} exam - Reactive exam object containing security settings.
 * @property {() => void} onForceSubmit - Callback invoked when the tab-switch limit is reached.
 */

/**
 * @typedef {Object} AntiCheatReturn
 * @property {import('vue').Ref<number>} tabSwitchCount - Number of tab-switch violations recorded this session.
 * @property {import('vue').Ref<MediaStream|null>} stream - Active camera media stream, if enabled.
 * @property {(videoEl: HTMLVideoElement) => void} initCamera - Requests camera access and attaches to the given video element.
 * @property {() => void} initLockdown - Attaches copy/paste/cut/context-menu guards to the question canvas.
 * @property {() => void} initVisibilityGuard - Registers the visibility-change (tab-switch) listener.
 * @property {() => void} startSnapshots - Begins periodic camera snapshot logging (5-minute interval).
 * @property {() => void} cleanup - Tears down all listeners, intervals, and media tracks.
 */

/**
 * Composable that encapsulates all client-side anti-cheating mechanisms for
 * the exam-taking experience: tab-switch detection with forced submission,
 * clipboard/context-menu lock-down, camera monitoring, and periodic snapshot
 * event reporting.
 *
 * @param {AntiCheatOptions} options - Configuration and callbacks for anti-cheat behavior.
 * @returns {AntiCheatReturn} State and lifecycle functions for anti-cheat features.
 */
export function useAntiCheat({ examId, isAnalysis, timeLeft, exam, onForceSubmit }) {
  const tabSwitchCount = ref(0);
  const stream = ref(null);
  const videoRef = ref(null);
  let snapshotIntervalId = null;

  /**
   * Sends a cheating event record to the backend and logs locally on failure.
   * @param {string} type - Event type identifier (e.g. TAB_SWITCH, LOCKDOWN_VIOLATION, SNAPSHOT).
   * @param {string} detail - Human-readable description of the event.
   * @returns {Promise<void>}
   */
  const recordCheatingEvent = async (type, detail) => {
    try {
      await recordCheating(examId, { type, detail });
    } catch (e) {
      console.error('Failed to record cheating event', e);
    }
  };

  /**
   * Visibility-change handler. When the document becomes hidden during an
   * active exam it records a TAB_SWITCH event. If tab switching is disallowed
   * (allowTabSwitch === false) it increments the counter, warns the student,
   * and triggers a forced submission once the configured limit is reached.
   * @returns {void}
   */
  const handleVisibilityChange = () => {
    if (document.hidden && !isAnalysis.value && timeLeft.value > 0 && exam.value) {
      recordCheatingEvent('TAB_SWITCH', 'Student switched tab/minimized window');

      if (exam.value.allowTabSwitch === false) {
        tabSwitchCount.value++;
        const limit = exam.value.tabSwitchLimit || 3;

        if (tabSwitchCount.value >= limit) {
          Modal.error({
            title: '考试由于严重违规已强制结束',
            content: `由于您切屏次数达到上限 (${limit} 次)，系统已自动交卷。`,
            onOk: () => onForceSubmit(),
          });
        } else {
          Modal.warning({
            title: '警告：检测到切屏行为',
            content: `您已切出考试界面 ${tabSwitchCount.value} 次！限制次数为 ${limit} 次，超出后将自动交卷。`,
            centered: true,
          });
        }
      }
    }
  };

  /**
   * Event handler that blocks clipboard and context-menu actions and records
   * a LOCKDOWN_VIOLATION event.
   * @param {Event} e - The DOM event to prevent.
   * @returns {void}
   */
  const handleCopyPaste = (e) => {
    e.preventDefault();
    recordCheatingEvent('LOCKDOWN_VIOLATION', `Attempted ${e.type} operation`);
    message.warning('为了考试公平，系统已禁用复制、粘贴和剪切功能');
  };

  /**
   * Attaches copy/paste/cut and context-menu preventers to the `.question-canvas`
   * element. The element must exist in the DOM before calling this method.
   * @returns {void}
   */
  const initLockdown = () => {
    const canvas = document.querySelector('.question-canvas');
    if (canvas) {
      canvas.addEventListener('copy', handleCopyPaste);
      canvas.addEventListener('paste', handleCopyPaste);
      canvas.addEventListener('cut', handleCopyPaste);
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  };

  /**
   * Registers the document visibility-change listener that detects tab
   * switching. This is separate from {@link initLockdown} because it must be
   * active regardless of whether the canvas element exists yet.
   * @returns {void}
   */
  const initVisibilityGuard = () => {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  };

  /**
   * Requests video media access and binds the resulting stream to a hidden
   * or displayed video element for live proctoring. Displays a warning on
   * failure.
   * @returns {Promise<void>}
   */
  const initCamera = async () => {
    try {
      stream.value = await navigator.mediaDevices.getUserMedia({ video: true });
    } catch (e) {
      message.warning('无法访问摄像头，无法进行智能监考');
    }
  };

  /**
   * Assigns the active media stream to a video element reference so that
   * the live feed is rendered. Should be called after the component mounts
   * and after {@link initCamera} resolves.
   * @param {HTMLVideoElement} el - The target <video> element.
   * @returns {void}
   */
  const attachCameraTo = (el) => {
    if (el && stream.value) {
      el.srcObject = stream.value;
    }
  };

  /**
   * Captures a single frame from the camera onto an off-screen canvas and
   * records a SNAPSHOT cheating event. In this implementation the image
   * data is not uploaded; only the event log entry is created.
   * @returns {void}
   */
  const takeSnapshot = () => {
    const videoEl = videoRef.value;
    if (!videoEl || !stream.value) return;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, 320, 240);
    recordCheatingEvent('SNAPSHOT', 'Periodic camera snapshot captured');
  };

  /**
   * Starts an interval that captures a camera snapshot every 5 minutes.
   * @returns {void}
   */
  const startSnapshots = () => {
    if (snapshotIntervalId) return;
    snapshotIntervalId = setInterval(takeSnapshot, 5 * 60 * 1000);
  };

  /**
   * Removes all event listeners, stops the snapshot interval, and releases
   * all camera media tracks. Safe to call multiple times.
   * @returns {void}
   */
  const cleanup = () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    const canvas = document.querySelector('.question-canvas');
    if (canvas) {
      canvas.removeEventListener('copy', handleCopyPaste);
      canvas.removeEventListener('paste', handleCopyPaste);
      canvas.removeEventListener('cut', handleCopyPaste);
    }
    if (snapshotIntervalId) {
      clearInterval(snapshotIntervalId);
      snapshotIntervalId = null;
    }
    if (stream.value) {
      stream.value.getTracks().forEach((track) => track.stop());
      stream.value = null;
    }
  };

  onUnmounted(cleanup);

  return {
    tabSwitchCount,
    stream,
    videoRef,
    recordCheatingEvent,
    initCamera,
    attachCameraTo,
    initLockdown,
    initVisibilityGuard,
    startSnapshots,
    cleanup,
  };
}
