import { ref, watch } from 'vue';

/**
 * @typedef {Object} UseExamProgressReturn
 * @property {import('vue').Ref<Object>} answers - Reactive map of { questionId: studentAnswer }
 * @property {import('vue').Ref<Set<number|string>>} flagged - Reactive Set of flagged question IDs
 * @property {function(): void} restoreFromStorage - Load saved answers/flagged from localStorage
 * @property {function(): void} clearStorage - Remove saved progress from localStorage
 * @property {function(number|string): void} toggleFlag - Toggle flagged state for a question ID
 */

/**
 * Composable managing local exam progress persistence.
 *
 * Responsibilities:
 * - Auto-save answers and flagged-question set to localStorage on every change
 * - Restore progress on mount when returning to an in-progress exam
 * - Clear saved state after successful submission
 *
 * @param {string|number} examId - The exam identifier used as part of the storage key
 * @param {string|number} userId - The current user identifier used as part of the storage key
 * @param {import('vue').Ref<boolean>} enabled - Whether persistence is active (false in analysis mode)
 * @returns {UseExamProgressReturn} Reactive progress state and control functions
 */
export function useExamProgress(examId, userId, enabled) {
  const answers = ref({});
  const flagged = ref(new Set());

  const storageKey = `exam_progress_${examId}_${userId}`;

  /**
   * Serialize and persist the current progress snapshot to localStorage.
   */
  const persist = () => {
    if (!enabled.value) return;
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        savedAnswers: answers.value,
        savedFlagged: Array.from(flagged.value),
      })
    );
  };

  watch(
    answers,
    () => {
      persist();
    },
    { deep: true }
  );

  /**
   * Restore previously saved answers and flagged set from localStorage.
   * If no saved data exists or parsing fails, state remains at defaults.
   */
  const restoreFromStorage = () => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const { savedAnswers, savedFlagged } = JSON.parse(saved);
        answers.value = savedAnswers || {};
        flagged.value = new Set(savedFlagged || []);
      }
    } catch (e) {
      console.error('Failed to restore exam progress from localStorage', e);
    }
  };

  /**
   * Remove persisted progress from localStorage (called after successful submission).
   */
  const clearStorage = () => {
    localStorage.removeItem(storageKey);
  };

  /**
   * Toggle the flagged (marked-for-review) state of a given question.
   * Also triggers an immediate persistence of the flagged set.
   * @param {number|string} questionId
   */
  const toggleFlag = (questionId) => {
    if (flagged.value.has(questionId)) {
      flagged.value.delete(questionId);
    } else {
      flagged.value.add(questionId);
    }
    persist();
  };

  return {
    answers,
    flagged,
    restoreFromStorage,
    clearStorage,
    toggleFlag,
  };
}
