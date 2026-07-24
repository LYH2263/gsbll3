import { ref, computed } from 'vue';
import { getExam, getExamQuestions, getSubmission } from '@/api';

/**
 * @typedef {Object} UseExamDataReturn
 * @property {import('vue').Ref<Object|null>} exam - The exam metadata object
 * @property {import('vue').Ref<Array>} questions - List of ExamQuestion objects
 * @property {import('vue').Ref<Object|null>} submissionData - Submission data (analysis mode only)
 * @property {import('vue').Ref<boolean>} loading - Loading state flag
 * @property {import('vue').Ref<number>} currentIndex - Index of the currently displayed question
 * @property {import('vue').ComputedRef<Object|null>} currentQuestion - The currently visible ExamQuestion
 * @property {import('vue').ComputedRef<number>} totalScore - Sum of all question scores
 * @property {function(): Promise<void>} fetchExamData - Load exam data for the live exam mode
 * @property {function(): Promise<void>} fetchAnalysisData - Load submission + questions for analysis mode
 * @property {function(number): void} jumpTo - Jump to a specific question index
 * @property {function(): void} nextQuestion - Advance to the next question
 * @property {function(): void} prevQuestion - Go back to the previous question
 */

/**
 * Composable managing exam data fetching and question navigation.
 *
 * Supports two modes:
 * - **Exam mode** (`fetchExamData`): loads exam metadata + question list
 * - **Analysis mode** (`fetchAnalysisData`): loads a past submission + its exam + questions
 *
 * @param {string|number} examId - Route param exam id
 * @param {string|number|undefined} submissionId - Route query submission id (if analysis mode)
 * @param {import('vue').Ref<Object>} answersRef - Reactive answers map (populated in analysis mode)
 * @param {function(string): void} onError - Error handler called on fetch failure
 * @returns {UseExamDataReturn}
 */
export function useExamData(examId, submissionId, answersRef, onError) {
  const exam = ref(null);
  const questions = ref([]);
  const submissionData = ref(null);
  const loading = ref(true);
  const currentIndex = ref(0);

  const isAnalysis = computed(() => !!submissionId);

  const currentQuestion = computed(() => questions.value[currentIndex.value] || null);

  const totalScore = computed(() =>
    questions.value.reduce((sum, q) => sum + (q.score || 0), 0)
  );

  /**
   * Load exam + questions for the live exam-taking mode.
   */
  const fetchExamData = async () => {
    try {
      loading.value = true;
      const [examRes, qRes] = await Promise.all([
        getExam(examId),
        getExamQuestions(examId),
      ]);
      exam.value = examRes.data;
      questions.value = qRes.data;
    } catch (e) {
      console.error(e);
      if (typeof onError === 'function') onError('加载失败');
    } finally {
      loading.value = false;
    }
  };

  /**
   * Load a past submission (with answers) and its exam + questions for analysis/review.
   * Populates `answersRef` with the student's submitted answers.
   */
  const fetchAnalysisData = async () => {
    try {
      loading.value = true;
      const subRes = await getSubmission(submissionId);
      submissionData.value = subRes.data;
      exam.value = subRes.data.exam;

      const qRes = await getExamQuestions(subRes.data.exam.id);
      questions.value = qRes.data;

      if (submissionData.value.answers) {
        submissionData.value.answers.forEach((sa) => {
          const qId = sa.question.id || sa.question;
          answersRef.value[qId] = sa.studentAnswer;
        });
      }
    } catch (e) {
      console.error(e);
      if (typeof onError === 'function') onError('加载失败');
    } finally {
      loading.value = false;
    }
  };

  /**
   * Load whichever dataset is appropriate for the current mode.
   */
  const fetchData = async () => {
    if (isAnalysis.value) {
      await fetchAnalysisData();
    } else {
      await fetchExamData();
    }
  };

  /**
   * Navigate directly to a question by index.
   * @param {number} index - Zero-based question index
   */
  const jumpTo = (index) => {
    currentIndex.value = index;
  };

  /**
   * Advance to the next question if not already at the end.
   */
  const nextQuestion = () => {
    if (currentIndex.value < questions.value.length - 1) {
      currentIndex.value++;
    }
  };

  /**
   * Go back to the previous question if not already at the start.
   */
  const prevQuestion = () => {
    if (currentIndex.value > 0) {
      currentIndex.value--;
    }
  };

  return {
    exam,
    questions,
    submissionData,
    loading,
    currentIndex,
    currentQuestion,
    totalScore,
    isAnalysis,
    fetchData,
    fetchExamData,
    fetchAnalysisData,
    jumpTo,
    nextQuestion,
    prevQuestion,
  };
}
