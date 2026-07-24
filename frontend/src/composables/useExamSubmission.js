import { submitExam as submitExamApi } from '@/api';
import { message, Modal } from 'ant-design-vue';

/**
 * @typedef {Object} ExamSubmissionOptions
 * @property {string|number} examId - The exam identifier to submit against.
 * @property {import('vue').Ref<Object>} answers - Reactive answers map keyed by question id.
 * @property {() => void} onBeforeSubmit - Hook invoked before the network request (e.g. stop timer).
 * @property {(score: number) => void} onSubmitted - Hook invoked after a successful submission with the returned score.
 * @property {() => void} [onError] - Optional hook invoked when submission fails.
 */

/**
 * @typedef {Object} ExamSubmissionReturn
 * @property {() => void} requestSubmit - Shows a confirmation dialog and submits when confirmed.
 * @property {(auto?: boolean) => Promise<void>} forceSubmit - Submits immediately without confirmation (used by timer/anti-cheat).
 */

/**
 * Normalises the answers map into the wire format expected by the backend.
 * Multi-select answers (arrays) are sorted and joined with commas; all other
 * answers are passed through as-is.
 * @param {Object} answers - The raw answers map.
 * @returns {Object} The formatted payload.
 */
function formatAnswers(answers) {
  const finalAnswers = {};
  Object.keys(answers).forEach((qId) => {
    const val = answers[qId];
    finalAnswers[qId] = Array.isArray(val) ? val.sort().join(',') : val;
  });
  return finalAnswers;
}

/**
 * Composable that encapsulates the exam-submission flow: confirmation dialog,
 * answer formatting, API call, and success/error feedback.
 *
 * @param {ExamSubmissionOptions} options - Submission configuration and callbacks.
 * @returns {ExamSubmissionReturn} Functions to trigger submission.
 */
export function useExamSubmission({ examId, answers, onBeforeSubmit, onSubmitted, onError }) {
  /**
   * Performs the actual submission: invokes the onBeforeSubmit hook,
   * formats answers, calls the API, and notifies the caller via callbacks.
   * @returns {Promise<void>}
   */
  const doSubmit = async () => {
    try {
      if (typeof onBeforeSubmit === 'function') {
        onBeforeSubmit();
      }
      const payload = formatAnswers(answers.value);
      const res = await submitExamApi(examId, payload);

      Modal.success({
        title: '交卷成功',
        content: `您的考试得分：${res.data.score} 分。点击确定后将返回成绩单。`,
        onOk: () => {
          if (typeof onSubmitted === 'function') {
            onSubmitted(res.data.score);
          }
        },
      });
    } catch (e) {
      message.error('提交失败');
      if (typeof onError === 'function') {
        onError(e);
      }
    }
  };

  /**
   * Triggers submission with a confirmation dialog (manual student action).
   * @returns {void}
   */
  const requestSubmit = () => {
    Modal.confirm({
      title: '确认交卷',
      content: '确定要提交试卷吗？提交前请检查是否还有遗漏。',
      okText: '确认交卷',
      cancelText: '继续检查',
      onOk: async () => {
        await doSubmit();
      },
    });
  };

  /**
   * Triggers immediate submission without confirmation. Used when the timer
   * expires or the anti-cheat system forces a submission.
   * @param {boolean} [auto=false] - If true, shows an informational message before submitting.
   * @returns {Promise<void>}
   */
  const forceSubmit = async (auto = false) => {
    if (auto) {
      message.info('考试时间到，自动交卷');
    }
    await doSubmit();
  };

  return { requestSubmit, forceSubmit };
}
