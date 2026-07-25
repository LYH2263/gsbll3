import { ref, watch } from 'vue';

/**
 * Local-storage backed answer/flag progress for an in-progress exam. Restores
 * any previously saved answers on load, auto-saves answers on change, and
 * exposes helpers to persist flags and clear progress on submit.
 *
 * The storage key is scoped per exam and per user to avoid cross-account leaks:
 * {@code exam_progress_{examId}_{userId}}.
 *
 * @param {string|number} examId the exam id
 * @param {import('vue').Ref} userIdRef ref/getter resolving to the current user id
 * @returns {{
 *   answers: import('vue').Ref<Object>,
 *   flagged: import('vue').Ref<Set<any>>,
 *   restore: () => void,
 *   save: () => void,
 *   clear: () => void
 * }} reactive progress state and persistence controls
 */
export function useExamProgress(examId, userIdRef) {
  const answers = ref({});
  const flagged = ref(new Set());

  /**
   * Builds the per-exam, per-user localStorage key.
   * @returns {string} the storage key
   */
  const storageKey = () => `exam_progress_${examId}_${userIdRef?.value}`;

  /**
   * Restores previously saved answers and flags from localStorage, if present.
   */
  const restore = () => {
    const saved = localStorage.getItem(storageKey());
    if (saved) {
      try {
        const { savedAnswers, savedFlagged } = JSON.parse(saved);
        answers.value = savedAnswers || {};
        flagged.value = new Set(savedFlagged || []);
      } catch (e) {
        console.error('Failed to restore progress', e);
      }
    }
  };

  /**
   * Persists the current answers and flags to localStorage.
   */
  const save = () => {
    localStorage.setItem(storageKey(), JSON.stringify({
      savedAnswers: answers.value,
      savedFlagged: Array.from(flagged.value),
    }));
  };

  /**
   * Removes any saved progress for this exam/user (called after submit).
   */
  const clear = () => {
    localStorage.removeItem(storageKey());
  };

  // Auto-save answers whenever they change
  watch(answers, save, { deep: true });

  return { answers, flagged, restore, save, clear };
}
