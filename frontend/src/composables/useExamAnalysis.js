/**
 * @typedef {Object} UseExamAnalysisReturn
 * @property {function(number|string): string|null} getCorrectAnswer - Retrieve the correct answer for a question (masks if analysis hidden)
 * @property {function(number|string): string|null} getAnalysis - Retrieve the explanation text for a question
 * @property {function(number|string): string|null} getTeacherComment - Retrieve the teacher's comment for a specific answer
 * @property {function(number|string): number} getQuestionScore - Retrieve the awarded score for a specific answer
 * @property {function(number|string): boolean} isCorrect - Determine if the student's answer matches the correct answer
 */

/**
 * Composable providing read-only analysis-mode helpers for score review.
 *
 * Used when a student (or teacher) views a past submission. All helpers
 * respect the `exam.allowViewAnalysis` flag — when analysis is hidden,
 * sensitive fields are masked.
 *
 * @param {import('vue').Ref<Object|null>} exam - Reactive exam object
 * @param {import('vue').Ref<Array>} questions - Reactive list of ExamQuestion objects
 * @param {import('vue').Ref<Object|null>} submissionData - Reactive submission object (contains answers[])
 * @param {import('vue').ComputedRef<boolean>} isAnalysis - Whether analysis mode is active
 * @param {import('vue').Ref<Object>} answersRef - Reactive answers map { questionId: studentAnswer }
 * @returns {UseExamAnalysisReturn} Helper functions for analysis display
 */
export function useExamAnalysis(exam, questions, submissionData, isAnalysis, answersRef) {
  /**
   * Find an ExamQuestion wrapper by its inner question ID.
   * @param {number|string} qId
   * @returns {Object|undefined}
   */
  const findExamQuestion = (qId) => {
    return questions.value.find((i) => i.question.id === qId);
  };

  /**
   * Find a SubmissionAnswer entry by its question ID.
   * @param {number|string} qId
   * @returns {Object|null}
   */
  const findSubmissionAnswer = (qId) => {
    if (!submissionData.value || !submissionData.value.answers) return null;
    return (
      submissionData.value.answers.find((a) => (a.question.id || a.question) === qId) || null
    );
  };

  /**
   * Get the correct answer for a question. Returns '***' when analysis is hidden by teacher.
   * @param {number|string} qId
   * @returns {string|null}
   */
  const getCorrectAnswer = (qId) => {
    if (!isAnalysis.value) return null;
    const q = findExamQuestion(qId);
    if (exam.value && !exam.value.allowViewAnalysis) return '***';
    return q ? q.question.answer : '';
  };

  /**
   * Get the explanation / analysis text for a question.
   * @param {number|string} qId
   * @returns {string|null}
   */
  const getAnalysis = (qId) => {
    if (!isAnalysis.value) return null;
    const q = findExamQuestion(qId);
    if (exam.value && !exam.value.allowViewAnalysis) return '教师设置了隐藏解析';
    return q ? q.question.analysis : '';
  };

  /**
   * Get the teacher's handwritten comment for a specific answer.
   * @param {number|string} qId
   * @returns {string|null}
   */
  const getTeacherComment = (qId) => {
    if (!isAnalysis.value || !submissionData.value?.answers) return null;
    const sa = findSubmissionAnswer(qId);
    if (exam.value && !exam.value.allowViewAnalysis) return null;
    return sa ? sa.teacherComment : null;
  };

  /**
   * Get the score awarded for a specific answer.
   * @param {number|string} qId
   * @returns {number}
   */
  const getQuestionScore = (qId) => {
    if (!isAnalysis.value || !submissionData.value?.answers) return 0;
    const sa = findSubmissionAnswer(qId);
    return sa ? sa.score : 0;
  };

  /**
   * Compare the student's answer to the correct answer.
   * @param {number|string} qId
   * @returns {boolean}
   */
  const isCorrect = (qId) => {
    if (!isAnalysis.value) return false;
    const studentAns = answersRef.value[qId];
    const correctAns = getCorrectAnswer(qId);
    return studentAns === correctAns;
  };

  return {
    getCorrectAnswer,
    getAnalysis,
    getTeacherComment,
    getQuestionScore,
    isCorrect,
  };
}
