/**
 * @typedef {Object} ExamAnalysisOptions
 * @property {import('vue').Ref<Array>} questions - Reactive list of ExamQuestion objects.
 * @property {import('vue').Ref<Object>} answers - Reactive answers map keyed by question id.
 * @property {import('vue').Ref<Object|null>} submissionData - Reactive submission data (with answers array).
 * @property {import('vue').Ref<Object|null>} exam - Reactive exam object (used for allowViewAnalysis flag).
 */

/**
 * @typedef {Object} ExamAnalysisReturn
 * @property {(qId: number) => string|null} getCorrectAnswer - Returns the correct answer for a question, or masked text.
 * @property {(qId: number) => string|null} getAnalysis - Returns the analysis text for a question, or masked text.
 * @property {(qId: number) => string|null} getTeacherComment - Returns the teacher's comment for a question answer.
 * @property {(qId: number) => number} getQuestionScore - Returns the awarded score for a specific question answer.
 * @property {(qId: number) => boolean} isCorrect - Determines whether the student's answer matches the correct answer.
 */

/**
 * Composable that provides helper functions for analysis/review mode. All
 * functions return null or zero when the required data is not yet loaded or
 * when analysis viewing is disabled by the exam configuration.
 *
 * @param {ExamAnalysisOptions} options - Dependencies needed for analysis queries.
 * @returns {ExamAnalysisReturn} Helper functions bound to the provided reactive state.
 */
export function useExamAnalysis({ questions, answers, submissionData, exam }) {
  /**
   * Finds a question in the loaded list by its id.
   * @param {number} qId - The question identifier.
   * @returns {Object|undefined}
   */
  const findQuestion = (qId) =>
    questions.value.find((i) => i.question.id === qId);

  /**
   * Finds a SubmissionAnswer entry by question id.
   * @param {number} qId - The question identifier.
   * @returns {Object|undefined}
   */
  const findAnswer = (qId) => {
    if (!submissionData.value || !submissionData.value.answers) return undefined;
    return submissionData.value.answers.find(
      (a) => (a.question.id || a.question) === qId
    );
  };

  /**
   * Returns the correct answer for the given question. If the exam has
   * analysis viewing disabled, returns a mask string instead.
   * @param {number} qId - The question identifier.
   * @returns {string|null} The correct answer, a mask, or null.
   */
  const getCorrectAnswer = (qId) => {
    const q = findQuestion(qId);
    if (!q) return '';
    if (exam.value && !exam.value.allowViewAnalysis) return '***';
    return q.question.answer;
  };

  /**
   * Returns the explanation/analysis text for the given question. If analysis
   * viewing is disabled, returns a notice string.
   * @param {number} qId - The question identifier.
   * @returns {string|null} The analysis text or a notice.
   */
  const getAnalysis = (qId) => {
    const q = findQuestion(qId);
    if (!q) return '';
    if (exam.value && !exam.value.allowViewAnalysis) return '教师设置了隐藏解析';
    return q.question.analysis;
  };

  /**
   * Returns the teacher's comment on the student's answer for the given
   * question, or null if no comment exists or analysis is hidden.
   * @param {number} qId - The question identifier.
   * @returns {string|null}
   */
  const getTeacherComment = (qId) => {
    const sa = findAnswer(qId);
    if (!sa) return null;
    if (exam.value && !exam.value.allowViewAnalysis) return null;
    return sa.teacherComment;
  };

  /**
   * Returns the score awarded for the given question answer.
   * @param {number} qId - The question identifier.
   * @returns {number}
   */
  const getQuestionScore = (qId) => {
    const sa = findAnswer(qId);
    return sa ? sa.score : 0;
  };

  /**
   * Determines whether the student's answer exactly matches the correct
   * answer for the given question.
   * @param {number} qId - The question identifier.
   * @returns {boolean}
   */
  const isCorrect = (qId) => {
    const studentAns = answers.value[qId];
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
