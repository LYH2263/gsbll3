package com.exam.service;

import com.exam.entity.Exam;
import com.exam.entity.ExamQuestion;
import com.exam.entity.Question;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Encapsulates the deterministic per-student question/option shuffling logic
 * (the "千人千卷" — thousand-student-thousand-paper — feature).
 *
 * <p>The same student will always receive the same question order and option order
 * for a given exam, because shuffling is driven by a seed derived from
 * {@code username.hashCode() + examId}.</p>
 *
 * <p>This class is a stateless Spring component; it can be injected wherever
 * exam questions are served to students.</p>
 */
@Component
public class QuestionShuffler {

    private final ObjectMapper objectMapper = new ObjectMapper();

    /**
     * Compute the deterministic random seed for a given student and exam.
     *
     * @param username the authenticated student's username
     * @param examId   the exam identifier
     * @return a long seed combining username hash code and exam id
     */
    public long computeSeed(String username, Long examId) {
        return (long) username.hashCode() + examId;
    }

    /**
     * Shuffle the question list and/or each question's options in-place,
     * according to the exam's shuffle configuration flags.
     *
     * <p>This method mutates the passed list and the {@code options} JSON string
     * on each {@link Question} entity. It is the caller's responsibility to
     * ensure that these are detached or copy-on-read entities so that the
     * canonical order stored in the database is not corrupted.</p>
     *
     * @param exam      the exam whose {@code shuffleQuestions} / {@code shuffleOptions} flags drive behaviour
     * @param questions the ordered list of exam questions (will be mutated)
     * @param username  the authenticated username (used for seed)
     */
    public void shuffleForStudent(Exam exam, List<ExamQuestion> questions, String username) {
        if (exam == null || questions == null || questions.isEmpty()) {
            return;
        }

        long seed = computeSeed(username, exam.getId());
        Random random = new Random(seed);

        if (Boolean.TRUE.equals(exam.getShuffleQuestions())) {
            Collections.shuffle(questions, random);
        }

        if (Boolean.TRUE.equals(exam.getShuffleOptions())) {
            shuffleAllOptions(questions, random);
        }
    }

    /**
     * Shuffle only the options of each question, leaving question order intact.
     *
     * @param questions the list of exam questions
     * @param random    the seeded Random instance to use (shared with question shuffle)
     */
    private void shuffleAllOptions(List<ExamQuestion> questions, Random random) {
        for (ExamQuestion eq : questions) {
            Question q = eq.getQuestion();
            if (q.getOptions() == null || q.getOptions().isEmpty()) {
                continue;
            }
            try {
                List<Map<String, Object>> options = objectMapper.readValue(
                        q.getOptions(), new TypeReference<List<Map<String, Object>>>() {}
                );
                Collections.shuffle(options, random);
                q.setOptions(objectMapper.writeValueAsString(options));
            } catch (Exception e) {
                // Silently skip malformed options JSON — the question will render in original order
            }
        }
    }
}
