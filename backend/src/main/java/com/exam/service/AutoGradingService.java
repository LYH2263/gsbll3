package com.exam.service;

import com.exam.entity.Question;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Service responsible for automatic scoring of objective and semi-objective
 * question types. This class encapsulates the per-type grading algorithms that
 * were previously embedded directly in {@link SubmissionService}.
 *
 * <p>Supported question types:
 * <ul>
 *   <li>{@code SINGLE} – exact string match against the reference answer.</li>
 *   <li>{@code JUDGE} – exact string match (e.g. {@code TRUE} / {@code FALSE}).</li>
 *   <li>{@code MULTI} – answer tokens split by comma or whitespace, sorted and
 *       compared as sets; all-or-nothing scoring.</li>
 *   <li>{@code SHORT} – keyword matching; the reference answer contains
 *       keywords separated by semicolons or whitespace, and the score is
 *       proportional to the fraction of keywords found in the student's
 *       response, rounded to the nearest integer.</li>
 * </ul>
 *
 * <p>This service is stateless and can be safely shared across threads.
 */
@Service
public class AutoGradingService {

    /**
     * Grades a single answer automatically based on the question type.
     *
     * @param question       the question entity containing type, reference answer, etc.
     * @param studentAnswer  the student's submitted answer text, may be {@code null}
     * @param maxScore       the maximum score achievable for this question
     * @return the automatically awarded score between 0 and {@code maxScore}
     */
    public int grade(Question question, String studentAnswer, int maxScore) {
        if (question.getType() == null) {
            return 0;
        }
        return switch (question.getType()) {
            case "SINGLE", "JUDGE" -> gradeExactMatch(question, studentAnswer, maxScore);
            case "MULTI" -> gradeMultiChoice(question, studentAnswer, maxScore);
            case "SHORT" -> gradeShortAnswer(question, studentAnswer, maxScore);
            default -> 0;
        };
    }

    /**
     * Grades SINGLE and JUDGE questions by exact string comparison.
     *
     * @param question       the question containing the reference answer
     * @param studentAnswer  the student's answer, may be {@code null}
     * @param maxScore       full marks for the question
     * @return {@code maxScore} if the answer matches exactly, otherwise 0
     */
    private int gradeExactMatch(Question question, String studentAnswer, int maxScore) {
        if (studentAnswer != null && studentAnswer.equals(question.getAnswer())) {
            return maxScore;
        }
        return 0;
    }

    /**
     * Grades MULTI questions by splitting both the student's answer and the
     * reference answer on commas or whitespace, normalising, sorting, and
     * comparing the resulting token lists. Scoring is all-or-nothing.
     *
     * @param question       the question containing the reference answer
     * @param studentAnswer  the student's answer as a comma/space separated string, may be {@code null}
     * @param maxScore       full marks for the question
     * @return {@code maxScore} if the selected options exactly match, otherwise 0
     */
    private int gradeMultiChoice(Question question, String studentAnswer, int maxScore) {
        if (studentAnswer == null || question.getAnswer() == null) {
            return 0;
        }
        List<String> userOpts = normalizeTokens(studentAnswer);
        List<String> correctOpts = normalizeTokens(question.getAnswer());
        if (userOpts.equals(correctOpts)) {
            return maxScore;
        }
        return 0;
    }

    /**
     * Grades SHORT questions via keyword matching. The reference answer is
     * treated as a list of keywords separated by semicolons or whitespace.
     * The score is proportional to the number of keywords found in the
     * student's response text.
     *
     * @param question       the question whose answer field contains keywords
     * @param studentAnswer  the student's free-text answer, may be {@code null}
     * @param maxScore       full marks for the question
     * @return a score between 0 and {@code maxScore} based on keyword hit rate
     */
    private int gradeShortAnswer(Question question, String studentAnswer, int maxScore) {
        if (studentAnswer == null || question.getAnswer() == null) {
            return 0;
        }
        String[] keywords = question.getAnswer().split(";|\\s+");
        if (keywords.length == 0) {
            return 0;
        }
        int matches = 0;
        for (String keyword : keywords) {
            if (!keyword.isEmpty() && studentAnswer.contains(keyword)) {
                matches++;
            }
        }
        return (int) Math.round((double) matches / keywords.length * maxScore);
    }

    /**
     * Splits a delimited answer string into a sorted list of trimmed tokens.
     * Tokens are delimited by commas or whitespace.
     *
     * @param answer the raw answer string to normalise
     * @return a sorted list of non-empty, trimmed tokens
     */
    private List<String> normalizeTokens(String answer) {
        return Stream.of(answer.split(",|\\s+"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .sorted()
                .collect(Collectors.toList());
    }
}
