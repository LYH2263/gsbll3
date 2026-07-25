import { watch } from 'vue';

/**
 * @typedef {Object} ExamProgressReturn
 * @property {() => {savedAnswers: Object, savedFlagged: number[]} | null} restore - Reads and returns saved progress from localStorage, or null.
 * @property {() => void} save - Persists current answers and flagged set to localStorage.
 * @property {() => void} clear - Removes saved progress from localStorage.
 */

/**
 * Builds the localStorage key used to persist exam progress for a given
 * student and exam combination.
 * @param {string|number} examId - The exam identifier.
 * @param {string|number|undefined} userId - The authenticated user's identifier.
 * @returns {string} The localStorage key.
 */
function progressKey(examId, userId) {
  return `exam_progress_${examId}_${userId ?? 'anonymous'}`;
}

/**
 * Composable that persists and restores in-progress exam answers and
 * flagged-question state to localStorage so that a page refresh does not
 * lose the student's work.
 *
 * @param {import('vue').Ref<string|number>} examId - Reactive exam identifier.
 * @param {import('vue').Ref<string|number|undefined>} userId - Reactive user identifier.
 * @param {import('vue').Ref<Object>} answers - Reactive answers map keyed by question id.
 * @param {import('vue').Ref<Set<number>>} flagged - Reactive set of flagged question ids.
 * @param {import('vue').Ref<boolean>} isAnalysis - Reactive flag; no persistence in analysis mode.
 * @returns {ExamProgressReturn} Functions to restore, save, and clear progress.
 */
export function useExamProgress(examId, userId, answers, flagged, isAnalysis) {
  /**
   * Reads the saved progress blob from localStorage and returns it parsed.
   * If no saved data exists or parsing fails, returns null.
   * @returns {{savedAnswers: Object, savedFlagged: number[]} | null}
   */
  const restore = () => {
    const raw = localStorage.getItem(progressKey(examId.value, userId.value));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return {
        savedAnswers: parsed.savedAnswers || {},
        savedFlagged: parsed.savedFlagged || [],
      };
    } catch (e) {
      console.error('Failed to restore progress', e);
      return null;
    }
  };

  /**
   * Serializes the current answers and flagged-question set into localStorage.
   * Does nothing when in analysis mode.
   * @returns {void}
   */
  const save = () => {
    if (isAnalysis.value) return;
    localStorage.setItem(
      progressKey(examId.value, userId.value),
      JSON.stringify({
        savedAnswers: answers.value,
        savedFlagged: Array.from(flagged.value),
      })
    );
  };

  /**
   * Removes the persisted progress entry from localStorage.
   * @returns {void}
   */
  const clear = () => {
    localStorage.removeItem(progressKey(examId.value, userId.value));
  };

  watch(
    answers,
    () => {
      if (!isAnalysis.value && examId.value) {
        save();
      }
    },
    { deep: true }
  );

  return { restore, save, clear };
}
