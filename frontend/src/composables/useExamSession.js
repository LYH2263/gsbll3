import { ref, computed, nextTick } from 'vue';
import { message, Modal } from 'ant-design-vue';
import {
  getExam, getExamQuestions, submitExam, getSubmission,
} from '@/api';

/**
 * Core exam-session orchestration shared by ExamView: loads exam data in either
 * "exam" or "analysis" mode, manages navigation/flagging, handles submission
 * (manual, auto and forced), and exposes analysis lookups for the review UI.
 *
 * The view supplies the reactive progress state (answers/flagged) and the timer
 * and anti-cheat controllers so this composable can coordinate them without
 * owning cross-cutting concerns.
 *
 * @param {Object} opts orchestration dependencies
 * @param {string|number} opts.examId the exam id from the route
 * @param {string|number|undefined} opts.submissionId submission id present only in analysis mode
 * @param {import('vue-router').Router} opts.router the router instance for post-submit navigation
 * @param {Object} opts.progress the {@link useExamProgress} controller (answers/flagged/restore/clear)
 * @param {Object} opts.timer the {@link useExamTimer} controller (start/stop)
 * @param {Object} opts.antiCheat the {@link useAntiCheat} controller (startMonitoring/stopMonitoring)
 * @returns {Object} exam session state, computed helpers and action handlers
 */
export function useExamSession({ examId, submissionId, router, progress, timer, antiCheat }) {
  const exam = ref(null);
  const questions = ref([]);
  const currentIndex = ref(0);
  const loading = ref(true);
  const submissionData = ref(null);

  const { answers, flagged } = progress;

  const isAnalysis = computed(() => !!submissionId);
  const currentQuestion = computed(() => questions.value[currentIndex.value]);
  const totalScore = computed(() => questions.value.reduce((sum, q) => sum + (q.score || 0), 0));

  /**
   * Loads exam data. In analysis mode it fetches the submission and its answers;
   * in exam mode it fetches the paper, restores saved progress, and starts the
   * timer and anti-cheat monitoring.
   */
  const fetchData = async () => {
    try {
      if (isAnalysis.value) {
        const subRes = await getSubmission(submissionId);
        submissionData.value = subRes.data;
        exam.value = subRes.data.exam;

        const qRes = await getExamQuestions(subRes.data.exam.id);
        questions.value = qRes.data;

        if (submissionData.value.answers) {
          submissionData.value.answers.forEach((sa) => {
            const qId = sa.question.id || sa.question;
            answers.value[qId] = sa.studentAnswer;
          });
        }
      } else {
        const [examRes, qRes] = await Promise.all([
          getExam(examId),
          getExamQuestions(examId),
        ]);
        exam.value = examRes.data;
        questions.value = qRes.data;

        progress.restore();

        timer.start(exam.value.duration * 60); // seconds
      }
    } catch (e) {
      console.error(e);
      message.error('加载失败');
      router.push('/dashboard');
    } finally {
      loading.value = false;
    }
  };

  /**
   * Toggles the flagged state of the current question and persists it.
   */
  const toggleFlag = () => {
    const qId = currentQuestion.value.question.id;
    if (flagged.value.has(qId)) {
      flagged.value.delete(qId);
    } else {
      flagged.value.add(qId);
    }
    progress.save();
  };

  /**
   * Jumps directly to a question by index.
   * @param {number} index the target question index
   */
  const jumpTo = (index) => { currentIndex.value = index; };

  /** Advances to the next question, if any. */
  const nextQuestion = () => {
    if (currentIndex.value < questions.value.length - 1) currentIndex.value++;
  };

  /** Returns to the previous question, if any. */
  const prevQuestion = () => {
    if (currentIndex.value > 0) currentIndex.value--;
  };

  /**
   * Serializes answers (array answers joined and sorted), submits them, clears
   * local progress and monitoring, and shows the resulting score.
   */
  const doSubmit = async () => {
    try {
      timer.stop();
      antiCheat.stopMonitoring();
      progress.clear();

      const finalAnswers = {};
      Object.keys(answers.value).forEach((qId) => {
        const val = answers.value[qId];
        finalAnswers[qId] = Array.isArray(val) ? val.sort().join(',') : val;
      });

      const res = await submitExam(examId, finalAnswers);

      Modal.success({
        title: '交卷成功',
        content: `您的考试得分：${res.data.score} 分。点击确定后将返回成绩单。`,
        onOk: () => {
          router.push({ path: '/dashboard', query: { tab: 'scores' } });
        },
      });
    } catch (e) {
      message.error('提交失败');
    }
  };

  /**
   * Handles submission. Manual submits ask for confirmation; auto/forced submits
   * proceed immediately.
   * @param {boolean} [auto=false] whether this is an automatic (time-up/forced) submit
   */
  const handleSubmit = (auto = false) => {
    if (!auto) {
      Modal.confirm({
        title: '确认交卷',
        content: '确定要提交试卷吗？提交前请检查是否还有遗漏。',
        okText: '确认交卷',
        cancelText: '继续检查',
        onOk: async () => { await doSubmit(); },
      });
    } else {
      message.info('考试时间到，自动交卷');
      doSubmit();
    }
  };

  // ----- Analysis-mode lookups -----

  /**
   * Returns the correct answer for a question in analysis mode, honoring the
   * exam's analysis-visibility setting.
   * @param {number} qId question id
   * @returns {?string} correct answer, "***" when hidden, or null outside analysis
   */
  const getCorrectAnswer = (qId) => {
    if (!isAnalysis.value) return null;
    const q = questions.value.find((i) => i.question.id === qId);
    if (exam.value && !exam.value.allowViewAnalysis) return '***';
    return q ? q.question.answer : '';
  };

  /**
   * Returns the analysis text for a question, honoring analysis visibility.
   * @param {number} qId question id
   * @returns {?string} analysis text, a hidden notice, or null outside analysis
   */
  const getAnalysis = (qId) => {
    if (!isAnalysis.value) return null;
    const q = questions.value.find((i) => i.question.id === qId);
    if (exam.value && !exam.value.allowViewAnalysis) return '教师设置了隐藏解析';
    return q ? q.question.analysis : '';
  };

  /**
   * Returns the teacher comment for a question, honoring analysis visibility.
   * @param {number} qId question id
   * @returns {?string} teacher comment or null when unavailable/hidden
   */
  const getTeacherComment = (qId) => {
    if (!isAnalysis.value || !submissionData.value.answers) return null;
    const sa = submissionData.value.answers.find((a) => (a.question.id || a.question) === qId);
    if (exam.value && !exam.value.allowViewAnalysis) return null;
    return sa ? sa.teacherComment : null;
  };

  /**
   * Returns the score earned on a question in analysis mode.
   * @param {number} qId question id
   * @returns {number} earned score, or 0 when unavailable
   */
  const getQuestionScore = (qId) => {
    if (!isAnalysis.value || !submissionData.value.answers) return 0;
    const sa = submissionData.value.answers.find((a) => (a.question.id || a.question) === qId);
    return sa ? sa.score : 0;
  };

  /**
   * Whether the student's answer matches the correct answer (analysis mode).
   * @param {number} qId question id
   * @returns {boolean} true when the answer is correct
   */
  const isCorrect = (qId) => {
    if (!isAnalysis.value) return false;
    const studentAns = answers.value[qId];
    const correctAns = getCorrectAnswer(qId);
    return studentAns === correctAns;
  };

  /**
   * Runs the full initialization sequence: load data then, once the DOM is
   * ready, start anti-cheat monitoring (exam mode only).
   */
  const init = () => {
    fetchData().then(() => {
      nextTick(() => {
        antiCheat.startMonitoring();
      });
    });
  };

  return {
    exam, questions, currentIndex, loading, submissionData,
    isAnalysis, currentQuestion, totalScore,
    init, toggleFlag, jumpTo, nextQuestion, prevQuestion, handleSubmit,
    getCorrectAnswer, getAnalysis, getTeacherComment, getQuestionScore, isCorrect,
  };
}
