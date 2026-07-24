import { ref } from 'vue';
import { message, Modal } from 'ant-design-vue';
import { recordCheating } from '@/api';

/**
 * Anti-cheating logic for the exam-taking flow: tab-switch detection with
 * configurable limits and forced submission, copy/paste/cut lockdown, optional
 * webcam monitoring and periodic snapshots, and server-side violation logging.
 *
 * All behaviour is a straight extraction from the original ExamView so semantics
 * (event types "TAB_SWITCH" / "LOCKDOWN_VIOLATION" / "SNAPSHOT", limits, forced
 * auto-submit) are unchanged.
 *
 * @param {Object} opts configuration
 * @param {string|number} opts.examId the exam id used for violation reporting
 * @param {import('vue').Ref} opts.exam ref to the loaded exam entity
 * @param {import('vue').ComputedRef<boolean>} opts.isAnalysis whether the view is in read-only analysis mode
 * @param {import('vue').Ref<number>} opts.timeLeft ref to remaining seconds (guards logging after end)
 * @param {() => void} opts.onForceSubmit callback to force auto-submit on severe violation
 * @returns {{
 *   tabSwitchCount: import('vue').Ref<number>,
 *   videoRef: import('vue').Ref<HTMLVideoElement|null>,
 *   startMonitoring: () => void,
 *   stopMonitoring: () => void
 * }} anti-cheat state and lifecycle controls
 */
export function useAntiCheat({ examId, exam, isAnalysis, timeLeft, onForceSubmit }) {
  const tabSwitchCount = ref(0);
  const videoRef = ref(null);
  const stream = ref(null);
  const snapshotInterval = ref(null);

  /**
   * Reports a cheating event to the backend. Failures are logged but never
   * interrupt the exam.
   * @param {string} type event type, e.g. "TAB_SWITCH"
   * @param {string} detail human-readable detail
   */
  const recordCheatingEvent = async (type, detail) => {
    try {
      await recordCheating(examId, { type, detail });
    } catch (e) {
      console.error('Failed to record cheating event', e);
    }
  };

  /**
   * Handles document visibility changes; counts tab switches and forces
   * submission once the configured limit is reached.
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
            onOk: () => onForceSubmit && onForceSubmit(),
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
   * Prevents copy/paste/cut and logs the attempt.
   * @param {ClipboardEvent} e the clipboard event
   */
  const handleCopyPaste = (e) => {
    e.preventDefault();
    recordCheatingEvent('LOCKDOWN_VIOLATION', `Attempted ${e.type} operation`);
    message.warning('为了考试公平，系统已禁用复制、粘贴和剪切功能');
  };

  /**
   * Prevents the browser context menu inside the exam canvas.
   * @param {Event} e the contextmenu event
   */
  const handleContextMenu = (e) => e.preventDefault();

  /**
   * Attaches copy/paste/cut/contextmenu lockdown listeners to the question canvas.
   */
  const initLockdown = () => {
    const canvas = document.querySelector('.question-canvas');
    if (canvas) {
      canvas.addEventListener('copy', handleCopyPaste);
      canvas.addEventListener('paste', handleCopyPaste);
      canvas.addEventListener('cut', handleCopyPaste);
      canvas.addEventListener('contextmenu', handleContextMenu);
    }
  };

  /**
   * Requests webcam access and binds the stream to the video element.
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
   * Captures a periodic camera snapshot and logs the event. In a real system
   * the captured frame would be uploaded; here the event is logged only.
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
   * Enables anti-cheat monitoring: tab-switch listener and, when the exam
   * enables the camera, webcam capture plus a 5-minute snapshot interval.
   * No-op in analysis mode.
   */
  const startMonitoring = () => {
    if (isAnalysis.value) return;
    document.addEventListener('visibilitychange', handleVisibilityChange);
    initLockdown();
    if (exam.value?.enableCamera) {
      initCamera();
      snapshotInterval.value = setInterval(takeSnapshot, 5 * 60 * 1000); // Every 5 mins
    }
  };

  /**
   * Tears down all monitoring: removes listeners, stops the snapshot interval,
   * and releases the camera stream.
   */
  const stopMonitoring = () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    clearInterval(snapshotInterval.value);

    const canvas = document.querySelector('.question-canvas');
    if (canvas) {
      canvas.removeEventListener('copy', handleCopyPaste);
      canvas.removeEventListener('paste', handleCopyPaste);
      canvas.removeEventListener('cut', handleCopyPaste);
      canvas.removeEventListener('contextmenu', handleContextMenu);
    }

    if (stream.value) {
      stream.value.getTracks().forEach((track) => track.stop());
      stream.value = null;
    }
  };

  return { tabSwitchCount, videoRef, startMonitoring, stopMonitoring };
}
