import { ref, onMounted, onUnmounted, nextTick } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { recordCheating } from '@/api';

/**
 * @typedef {Object} UseExamAntiCheatReturn
 * @property {import('vue').Ref<number>} tabSwitchCount - Number of detected tab switches
 * @property {import('vue').Ref<MediaStream|null>} stream - Active camera media stream (if enabled)
 * @property {import('vue').Ref<HTMLVideoElement|null>} videoRef - Template ref bound to the <video> element
 * @property {function(): void} initLockdown - Attach copy/paste/cut/contextmenu blockers to question canvas
 * @property {function(): void} destroyLockdown - Remove all attached lockdown event listeners
 * @property {function(): Promise<void>} initCamera - Request webcam access and bind to videoRef
 * @property {function(): void} stopCamera - Stop all camera tracks
 * @property {function(): void} startSnapshotTimer - Begin periodic camera snapshots (5-minute interval)
 * @property {function(): void} stopSnapshotTimer - Stop the snapshot interval
 * @property {function(string, string): Promise<void>} recordCheatingEvent - Send a cheating event to the backend
 */

/**
 * Composable encapsulating all client-side anti-cheating mechanisms.
 *
 * Covers:
 * - Tab/window switch detection via visibilitychange
 * - Copy / paste / cut / right-click blocking on the answer area
 * - Webcam capture with periodic snapshot event logging
 * - Cheating event reporting to the backend API
 *
 * @param {string|number} examId - The exam identifier for event reporting
 * @param {import('vue').Ref<Object|null>} exam - Reactive exam metadata object (for limits/flags)
 * @param {import('vue').Ref<boolean>} isAnalysis - Whether the view is in read-only analysis mode
 * @param {import('vue').Ref<number>} timeLeft - Reactive remaining seconds (guard against submission after time=0)
 * @param {function(boolean): void | Promise<void>} onForceSubmit - Callback to trigger forced auto-submission
 * @returns {UseExamAntiCheatReturn} Anti-cheat state and lifecycle methods
 */
export function useExamAntiCheat(examId, exam, isAnalysis, timeLeft, onForceSubmit) {
  const tabSwitchCount = ref(0);
  const stream = ref(null);
  const videoRef = ref(null);
  let snapshotHandle = null;

  /**
   * Report a cheating event to the backend.
   * @param {string} type - Event type code (e.g. TAB_SWITCH, LOCKDOWN_VIOLATION, SNAPSHOT)
   * @param {string} detail - Human-readable description
   */
  const recordCheatingEvent = async (type, detail) => {
    try {
      await recordCheating(examId, { type, detail });
    } catch (e) {
      console.error('Failed to record cheating event', e);
    }
  };

  /**
   * Event handler for the `visibilitychange` DOM event.
   * Increments tab switch count, warns the student, and forces
   * submission when the configured limit is reached.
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
            onOk: () => onForceSubmit(true),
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
   * Unified interceptor for copy / paste / cut events.
   * Prevents default, logs the violation, and shows a warning toast.
   * @param {ClipboardEvent} e
   */
  const handleCopyPaste = (e) => {
    e.preventDefault();
    recordCheatingEvent('LOCKDOWN_VIOLATION', `Attempted ${e.type} operation`);
    message.warning('为了考试公平，系统已禁用复制、粘贴和剪切功能');
  };

  /**
   * Attach copy/paste/cut/contextmenu listeners to the `.question-canvas` element.
   * Should be called after the component mounts and DOM is available.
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
   * Remove all lockdown event listeners from the question canvas.
   */
  const destroyLockdown = () => {
    const canvas = document.querySelector('.question-canvas');
    if (canvas) {
      canvas.removeEventListener('copy', handleCopyPaste);
      canvas.removeEventListener('paste', handleCopyPaste);
      canvas.removeEventListener('cut', handleCopyPaste);
    }
  };

  /**
   * Request webcam access via getUserMedia and bind the resulting stream
   * to the <video> element referenced by videoRef.
   */
  const initCamera = async () => {
    try {
      stream.value = await navigator.mediaDevices.getUserMedia({ video: true });
      if (videoRef.value) {
        videoRef.value.srcObject = stream.value;
      }
    } catch (e) {
      message.warning('无法访问摄像头，无法进行智能监考');
    }
  };

  /**
   * Stop all tracks on the active camera stream.
   */
  const stopCamera = () => {
    if (stream.value) {
      stream.value.getTracks().forEach((track) => track.stop());
      stream.value = null;
    }
  };

  /**
   * Capture a single camera frame to a canvas and log a SNAPSHOT event.
   * In this implementation the frame itself is not uploaded; only the
   * event is recorded (consistent with the original behavior).
   */
  const takeSnapshot = () => {
    if (!videoRef.value || !stream.value) return;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoRef.value, 0, 0, 320, 240);
    recordCheatingEvent('SNAPSHOT', 'Periodic camera snapshot captured');
  };

  /**
   * Start the periodic snapshot timer (one frame every 5 minutes).
   */
  const startSnapshotTimer = () => {
    stopSnapshotTimer();
    snapshotHandle = setInterval(takeSnapshot, 5 * 60 * 1000);
  };

  /**
   * Stop the periodic snapshot timer.
   */
  const stopSnapshotTimer = () => {
    if (snapshotHandle !== null) {
      clearInterval(snapshotHandle);
      snapshotHandle = null;
    }
  };

  /**
   * Initialize all anti-cheat features appropriate for the current exam config.
   * - Registers the visibilitychange listener
   * - Initializes input lockdown
   * - Starts camera + snapshot timer if enabled
   */
  const activate = () => {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    nextTick(() => {
      initLockdown();
      if (!isAnalysis.value && exam.value?.enableCamera) {
        initCamera();
        startSnapshotTimer();
      }
    });
  };

  /**
   * Tear down every anti-cheat mechanism: remove listeners, stop camera, clear timers.
   */
  const deactivate = () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    destroyLockdown();
    stopSnapshotTimer();
    stopCamera();
  };

  onUnmounted(() => {
    deactivate();
  });

  return {
    tabSwitchCount,
    stream,
    videoRef,
    initLockdown,
    destroyLockdown,
    initCamera,
    stopCamera,
    startSnapshotTimer,
    stopSnapshotTimer,
    recordCheatingEvent,
    activate,
    deactivate,
  };
}
