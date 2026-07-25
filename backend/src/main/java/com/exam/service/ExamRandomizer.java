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
 * Service that handles per-student question and option shuffling so that every
 * student receives a deterministic yet unique variant of the same exam.
 *
 * <p>The shuffle seed is derived from the combination of the student's
 * username and the exam id:
 * <pre>
 *   long seed = (long) username.hashCode() + examId;
 * </pre>
 * This guarantees that the same student always sees the same question/option
 * order for a given exam (important when resuming or reviewing), while
 * different students see different orders.
 *
 * <p>Both question-level and option-level shuffling are controlled by the
 * corresponding boolean flags on the {@link Exam} entity. Option shuffling
 * mutates the in-memory {@link Question} entity's JSON options string but
 * does not persist the change.
 */
@Service
public class ExamRandomizer {

    private final ObjectMapper objectMapper = new ObjectMapper();

    /**
     * Applies deterministic shuffling to the list of exam questions and their
     * options according to the exam's shuffle configuration.
     *
     * @param exam      the exam entity whose flags control shuffling behaviour
     * @param questions the ordered list of {@link ExamQuestion} for the exam
     * @param username  the authenticated student's username, used to derive the seed
     * @param examId    the exam id, used together with the username to derive the seed
     * @return the same list reference, shuffled in place
     */
    public List<ExamQuestion> shuffleForStudent(Exam exam, List<ExamQuestion> questions,
                                                String username, Long examId) {
        if (exam == null || questions == null || questions.isEmpty()) {
            return questions;
        }

        long seed = (long) username.hashCode() + examId;
        Random random = new Random(seed);

        if (Boolean.TRUE.equals(exam.getShuffleQuestions())) {
            Collections.shuffle(questions, random);
        }

        if (Boolean.TRUE.equals(exam.getShuffleOptions())) {
            shuffleOptions(questions, random);
        }

        return questions;
    }

    /**
     * Shuffles the options array within each question that has a non-empty
     * JSON options string. The {@link Question#getOptions()} field is
     * deserialised, shuffled with the provided {@link Random}, and
     * re-serialised back onto the same question object.
     *
     * @param questions the list of exam questions whose options may be shuffled
     * @param random    the seeded random instance to use for deterministic shuffling
     */
    private void shuffleOptions(List<ExamQuestion> questions, Random random) {
        for (ExamQuestion eq : questions) {
            Question q = eq.getQuestion();
            if (q.getOptions() != null && !q.getOptions().isEmpty()) {
                try {
                    List<Map<String, Object>> options = objectMapper.readValue(
                            q.getOptions(),
                            new TypeReference<List<Map<String, Object>>>() {}
                    );
                    Collections.shuffle(options, random);
                    q.setOptions(objectMapper.writeValueAsString(options));
                } catch (Exception e) {
                    // If the options JSON cannot be parsed, leave it untouched
                }
            }
        }
    }
}
