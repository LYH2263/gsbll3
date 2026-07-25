package com.exam.service;

import com.exam.entity.Question;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Encapsulates the automatic (objective) grading logic for each question type.
 *
 * <p>Scoring rules preserved from the original SubmissionService:</p>
 * <ul>
 *   <li><b>SINGLE / JUDGE</b> — exact string match with the stored answer → full score; otherwise 0.</li>
 *   <li><b>MULTI</b> — split both student and correct answers by comma/whitespace,
 *       sort, and compare as lists; exact set match → full score; otherwise 0
 *       (no partial credit).</li>
 *   <li><b>SHORT</b> — split the correct answer into keywords by {@code ;} or whitespace;
 *       score is proportional to keyword-matching ratio, rounded to nearest integer.</li>
 * </ul>
 *
 * <p>This class is stateless and safe to inject as a singleton Spring component.</p>
 */
@Component
public class AnswerGrader {

    /**
     * Grade a single answer automatically.
     *
     * @param question       the question entity containing type, correct answer, etc.
     * @param studentAnswer  the student's submitted answer string (may be {@code null})
     * @param maxScore       the maximum score achievable for this question
     * @return the awarded score, in range [0, maxScore]
     */
    public int grade(Question question, String studentAnswer, int maxScore) {
        if (question == null || studentAnswer == null) {
            return 0;
        }

        String type = question.getType();

        if ("SINGLE".equals(type) || "JUDGE".equals(type)) {
            return gradeExactMatch(studentAnswer, question.getAnswer(), maxScore);
        }

        if ("MULTI".equals(type)) {
            return gradeMultiChoice(studentAnswer, question.getAnswer(), maxScore);
        }

        if ("SHORT".equals(type)) {
            return gradeShortAnswer(studentAnswer, question.getAnswer(), maxScore);
        }

        return 0;
    }

    /**
     * Grade SINGLE / JUDGE via exact string equality.
     */
    int gradeExactMatch(String studentAnswer, String correctAnswer, int maxScore) {
        if (correctAnswer == null) {
            return 0;
        }
        return studentAnswer.trim().equals(correctAnswer.trim()) ? maxScore : 0;
    }

    /**
     * Grade MULTI by splitting, trimming, sorting, and comparing the two option sets.
     * All-or-nothing: any mismatch yields 0 points.
     */
    int gradeMultiChoice(String studentAnswer, String correctAnswer, int maxScore) {
        if (correctAnswer == null || studentAnswer == null) {
            return 0;
        }

        List<String> userOpts = splitAndSort(studentAnswer);
        List<String> correctOpts = splitAndSort(correctAnswer);

        return userOpts.equals(correctOpts) ? maxScore : 0;
    }

    /**
     * Grade SHORT via keyword matching. Keywords in the stored correct answer
     * are separated by {@code ;} or whitespace; the student earns a proportional
     * score based on how many keywords appear in their response.
     */
    int gradeShortAnswer(String studentAnswer, String correctAnswer, int maxScore) {
        if (correctAnswer == null || correctAnswer.isEmpty()) {
            return 0;
        }

        String[] keywords = correctAnswer.split("[;\\s]+");
        int total = 0;
        int matched = 0;

        for (String keyword : keywords) {
            String trimmed = keyword.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            total++;
            if (studentAnswer.contains(trimmed)) {
                matched++;
            }
        }

        if (total == 0) {
            return 0;
        }
        return (int) Math.round((double) matched / total * maxScore);
    }

    /**
     * Split a comma-or-whitespace-delimited option string into a sorted, trimmed list.
     */
    private List<String> splitAndSort(String raw) {
        return Stream.of(raw.split("[,\\s]+"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .sorted()
                .collect(Collectors.toList());
    }
}
