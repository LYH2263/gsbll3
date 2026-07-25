import { message, Modal } from 'ant-design-vue';
import { submitExam as submitExamApi } from '@/api';

/**
 * @typedef {Object} UseExamSubmissionReturn
 * @property {function(boolean=): void} handleSubmit - Public entry point; pass `true` for auto-submit (no confirmation dialog)
 * @property {function(function): void} setOnSuccess - Register a callback to run after a successful submission
 * @property {function(Object): Promise<Object>} doSubmit - Execute the actual submission API call
 */

/**
 * Composable encapsulating exam submission logic.
 *
 * Responsibilities:
 * - Confirmation dialog for manual submission
 * - Normalize multi-select answers (sort + comma-join)
 * - Call the submit API
 * - Clean up timer / anti-cheat / local storage via callbacks
 * - Show success/failure feedback and redirect
 *
 * @param {string|number} examId
 * @param {import('vue').Ref<Object>} answersRef - Reactive answers map { questionId: answer }
 * @param {function(): void} cleanupFn - Called before submission to stop timers, listeners, etc.
 * @param {function(): void} clearStorageFn - Called after successful submission to wipe local progress
 * @param {function(Object): void} onSuccessRedirect - Called with the API response to navigate away
 * @returns {UseExamSubmissionReturn}
 */
export function useExamSubmission(examId, answersRef, cleanupFn, clearStorageFn, onSuccessRedirect) {
  let onSuccessCallback = null;

  /**
   * Register an optional callback invoked after a successful API submission.
   * @param {function(Object): void} cb
   */
  const setOnSuccess = (cb) => {
    onSuccessCallback = cb;
  };

  /**
   * Build the normalized answer payload expected by the backend.
   * Multi-select answers (arrays) are sorted and joined with commas.
   * @returns {Object} Map of { questionId: normalizedAnswerString }
   */
  const buildPayload = () => {
    const finalAnswers = {};
    Object.keys(answersRef.value).forEach((qId) => {
      const val = answersRef.value[qId];
      finalAnswers[qId] = Array.isArray(val) ? val.slice().sort().join(',') : val;
    });
    return finalAnswers;
  };

  /**
   * Execute the submission HTTP request and handle the response lifecycle.
   * @returns {Promise<Object>} The API response data containing score, etc.
   */
  const doSubmit = async () => {
    try {
      cleanupFn();

      const finalAnswers = buildPayload();
      const res = await submitExamApi(examId, finalAnswers);

      clearStorageFn();

      Modal.success({
        title: '交卷成功',
        content: `您的考试得分：${res.data.score} 分。点击确定后将返回成绩单。`,
        onOk: () => {
          if (typeof onSuccessRedirect === 'function') {
            onSuccessRedirect(res.data);
          }
        },
      });

      if (typeof onSuccessCallback === 'function') {
        onSuccessCallback(res.data);
      }

      return res.data;
    } catch (e) {
      message.error('提交失败');
      throw e;
    }
  };

  /**
   * Trigger the submission flow.
   * @param {boolean} [auto=false] - If true, skip the confirmation dialog (auto-submit on timeout)
   */
  const handleSubmit = (auto = false) => {
    if (!auto) {
      Modal.confirm({
        title: '确认交卷',
        content: '确定要提交试卷吗？提交前请检查是否还有遗漏。',
        okText: '确认交卷',
        cancelText: '继续检查',
        onOk: async () => {
          await doSubmit();
        },
      });
    } else {
      message.info('考试时间到，自动交卷');
      doSubmit();
    }
  };

  return {
    handleSubmit,
    doSubmit,
    setOnSuccess,
  };
}
