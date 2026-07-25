package com.exam.service;

import com.exam.dto.HeartbeatRequest;
import com.exam.dto.HeartbeatResponse;
import com.exam.entity.User;
import com.exam.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

/**
 * Handles student exam heartbeats.
 *
 * <p>Responsibilities are intentionally narrow (kept out of {@code ExamService} /
 * {@code SubmissionService} per COMPAT-006):
 * <ul>
 *   <li>AUTH-004 / LOG-088: only STUDENT may call; TEACHER/ADMIN get 403 and a
 *       {@code ROLE_FORBIDDEN_HEARTBEAT} log line.</li>
 *   <li>API-042: returns a {@code resumeToken} (String) and {@code serverTs} (epoch millis).</li>
 *   <li>RESUME-009: the resume token is deterministic per exam+student so it stays
 *       valid across a page refresh within the grace window.</li>
 *   <li>API-077: heartbeats never touch teacher grades/comments (this service does
 *       not write any submission fields).</li>
 * </ul>
 */
@Service
public class HeartbeatService {

    private static final Logger log = LoggerFactory.getLogger(HeartbeatService.class);

    private final UserRepository userRepository;

    public HeartbeatService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * Processes one heartbeat from the current authenticated user.
     *
     * @param examId   the exam id from the path
     * @param username the authenticated principal name
     * @param request  the fixed heartbeat payload (clientTs/tabSwitchCount/unansweredCount)
     * @return the heartbeat response carrying the resume token and server timestamp
     * @throws ResponseStatusException 403 when the caller is not a STUDENT (AUTH-004)
     */
    public HeartbeatResponse handle(Long examId, String username, HeartbeatRequest request) {
        User user = userRepository.findByUsername(username).orElse(null);
        if (user == null || !"STUDENT".equals(user.getRole())) {
            // LOG-088: keyword ROLE_FORBIDDEN_HEARTBEAT must appear when rejecting non-students
            log.warn("ROLE_FORBIDDEN_HEARTBEAT examId={} user={} role={}",
                    examId, username, user != null ? user.getRole() : "UNKNOWN");
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "ROLE_FORBIDDEN_HEARTBEAT");
        }

        String resumeToken = buildResumeToken(examId, username);
        return new HeartbeatResponse(resumeToken, System.currentTimeMillis());
    }

    /**
     * Builds a deterministic resume token for an exam+student pair so that a page
     * refresh yields the same token semantics within the grace window (RESUME-009).
     *
     * @param examId   the exam id
     * @param username the student username
     * @return a URL-safe base64 resume token
     */
    public String buildResumeToken(Long examId, String username) {
        String raw = "resume:" + examId + ":" + username;
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }
}
