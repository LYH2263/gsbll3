package com.exam.service;

import com.exam.entity.Question;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Encapsulates the automatic scoring rules for every objective/short-answer
 * question type. Extracted from {@code SubmissionService} so that the grading
 * policy for each question type lives in a single, independently testable place.
 *
 * <p>The business semantics are kept identical to the original inline logic:
 * <ul>
 *   <li>SINGLE / JUDGE: exact match against the stored answer awards full score.</li>
 *   <li>MULTI: order-insensitive set comparison (split on comma or whitespace) awards full score.</li>
 *   <li>SHORT: proportional score based on how many answer keywords are contained
 *       in the student's text.</li>
 *   <li>Any other/unknown type scores 0 (left for manual teacher grading).</li>
 * </ul>
 */
@Service
public class AutoGradingService {

    /**
     * Computes the auto-graded score for a single answered question.
     *
     * @param question        the question being answered; its {@code type} and
     *                        {@code answer} drive the scoring rule
     * @param studentAnswer   the raw answer text submitted by the student (may be {@code null})
     * @param fullScore       the full score configured for this question in the exam
     * @return the awarded score, always in the range {@code [0, fullScore]}
     */
    public int grade(Question question, String studentAnswer, int fullScore) {
        if (question == null || question.getType() == null) {
            return 0;
        }
        switch (question.getType()) {
            case "SINGLE":
            case "JUDGE":
                return gradeExactMatch(studentAnswer, question.getAnswer(), fullScore);
            case "MULTI":
                return gradeMultiChoice(studentAnswer, question.getAnswer(), fullScore);
            case "SHORT":
                return gradeShortAnswer(studentAnswer, question.getAnswer(), fullScore);
            default:
                return 0;
        }
    }

    /**
     * Awards full score when the student answer exactly equals the correct answer.
     * Used for SINGLE choice and JUDGE (true/false) questions.
     *
     * @param studentAnswer the student's answer text
     * @param correctAnswer the stored correct answer
     * @param fullScore     the full score for the question
     * @return {@code fullScore} on an exact match, otherwise {@code 0}
     */
    public int gradeExactMatch(String studentAnswer, String correctAnswer, int fullScore) {
        if (studentAnswer != null && studentAnswer.equals(correctAnswer)) {
            return fullScore;
        }
        return 0;
    }

    /**
     * Awards full score only when the set of chosen options matches the set of
     * correct options exactly. Options are split on comma or whitespace, trimmed
     * and compared order-insensitively.
     *
     * @param studentAnswer the student's selected options (e.g. {@code "A,C"})
     * @param correctAnswer the correct options (e.g. {@code "ABC"} style or comma separated)
     * @param fullScore     the full score for the question
     * @return {@code fullScore} when the option sets are identical, otherwise {@code 0}
     */
    public int gradeMultiChoice(String studentAnswer, String correctAnswer, int fullScore) {
        if (studentAnswer == null || correctAnswer == null) {
            return 0;
        }
        List<String> userOpts = Stream.of(studentAnswer.split(",|\\s+"))
                .map(String::trim).sorted().collect(Collectors.toList());
        List<String> correctOpts = Stream.of(correctAnswer.split(",|\\s+"))
                .map(String::trim).sorted().collect(Collectors.toList());
        return userOpts.equals(correctOpts) ? fullScore : 0;
    }

    /**
     * Awards a proportional score for short-answer questions based on how many of
     * the expected keywords appear in the student's text. Keywords are separated
     * by {@code ;} or whitespace in the stored answer.
     *
     * @param studentAnswer the student's free-text answer
     * @param correctAnswer the keyword list expected in the answer
     * @param fullScore     the full score for the question
     * @return a score in {@code [0, fullScore]} proportional to matched keywords
     */
    public int gradeShortAnswer(String studentAnswer, String correctAnswer, int fullScore) {
        if (studentAnswer == null || correctAnswer == null) {
            return 0;
        }
        String[] keywords = correctAnswer.split(";|\\s+");
        int matches = 0;
        for (String keyword : keywords) {
            if (!keyword.isEmpty() && studentAnswer.contains(keyword)) {
                matches++;
            }
        }
        if (keywords.length > 0) {
            return (int) Math.round((double) matches / keywords.length * fullScore);
        }
        return 0;
    }
}
