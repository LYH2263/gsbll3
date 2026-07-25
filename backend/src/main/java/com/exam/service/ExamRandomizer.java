package com.exam.service;

import com.exam.entity.Exam;
import com.exam.entity.ExamQuestion;
import com.exam.entity.Question;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Produces the per-student "千人千卷" (unique-paper-per-student) view of an
 * exam by deterministically shuffling questions and/or their options.
 *
 * <p>Extracted from {@code ExamService} so the randomization policy is isolated
 * and reusable. The behaviour is preserved exactly: the shuffle seed is derived
 * from {@code username.hashCode() + examId}, guaranteeing that a given student
 * always sees the same ordering for a given exam, while different students get
 * different orderings.
 */
@Service
public class ExamRandomizer {

    private final ObjectMapper objectMapper = new ObjectMapper();

    /**
     * Applies the exam's shuffle settings to the supplied question list for a
     * specific student. Mutates and returns the same list instance so callers
     * can use it in-place, matching the previous behaviour.
     *
     * <p>When {@code exam} is {@code null} the list is returned untouched.
     *
     * @param exam      the exam whose {@code shuffleQuestions}/{@code shuffleOptions}
     *                  flags drive the randomization
     * @param questions the exam questions (already ordered by sequence) to randomize
     * @param username  the current student's username, used to derive the per-student seed
     * @return the (possibly reordered) question list
     */
    public List<ExamQuestion> randomizeForStudent(Exam exam, List<ExamQuestion> questions, String username) {
        if (exam == null) {
            return questions;
        }

        Random random = new Random(seedFor(username, exam.getId()));

        if (Boolean.TRUE.equals(exam.getShuffleQuestions())) {
            Collections.shuffle(questions, random);
        }

        if (Boolean.TRUE.equals(exam.getShuffleOptions())) {
            for (ExamQuestion eq : questions) {
                shuffleOptions(eq.getQuestion(), random);
            }
        }

        return questions;
    }

    /**
     * Computes the deterministic shuffle seed for a student/exam pair.
     *
     * @param username the student's username
     * @param examId   the exam id
     * @return a stable seed value for {@link Random}
     */
    public long seedFor(String username, Long examId) {
        return (long) username.hashCode() + examId;
    }

    /**
     * Shuffles the JSON-encoded option list of a question in place using the
     * supplied random source. Silently leaves the question untouched if it has
     * no options or the JSON cannot be parsed (preserving original behaviour).
     *
     * @param question the question whose options JSON should be shuffled
     * @param random   the seeded random source shared across the exam
     */
    public void shuffleOptions(Question question, Random random) {
        if (question.getOptions() == null || question.getOptions().isEmpty()) {
            return;
        }
        try {
            List<Map<String, Object>> options = objectMapper.readValue(
                    question.getOptions(), new TypeReference<List<Map<String, Object>>>() {});
            Collections.shuffle(options, random);
            question.setOptions(objectMapper.writeValueAsString(options));
        } catch (Exception e) {
            // Log error or ignore
        }
    }
}
