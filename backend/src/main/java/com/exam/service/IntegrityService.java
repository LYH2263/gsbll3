package com.exam.service;

import com.exam.dto.IntegrityFeedItem;
import com.exam.entity.Submission;
import com.exam.repository.SubmissionRepository;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Teacher integrity board (IG-1). Aggregates per-student proctoring signals for
 * one exam into a readable feed with an integer risk score, and exports the same
 * data to CSV.
 *
 * <p>Kept as a standalone service (IG-COMPAT-009 / IG-7): it does not modify the
 * first-round auto-grading / randomizer classes nor the second-round heartbeat
 * logic, and it never writes teacher grades (IG-6). The heartbeat-failure count
 * is reused from the second-round signal source rather than recomputed
 * (IG-APP-051): failures are logged into {@code cheatingLogs} with
 * {@code type=HEARTBEAT_FAIL} and {@code detail=连续失败次数=N}.
 */
@Service
public class IntegrityService {

    /** Weight applied to tab-switch count (IG-SEED-011). */
    public static final int WEIGHT_TAB_SWITCH = 3;
    /** Weight applied to consecutive heartbeat failures (IG-SEED-011). */
    public static final int WEIGHT_HEARTBEAT_FAIL = 5;
    /** Weight applied when the student is within the resume grace window (IG-SEED-011). */
    public static final int WEIGHT_IN_GRACE = 8;

    /** Risk threshold for the 「关注」 label (IG-APP-029). */
    public static final int THRESHOLD_ATTENTION = 40;
    /** Risk threshold for the 「高风险」 label (IG-APP-029). */
    public static final int THRESHOLD_HIGH = 70;

    private static final Pattern HEARTBEAT_FAIL_PATTERN =
            Pattern.compile("连续失败次数=(\\d+)");

    private final SubmissionRepository submissionRepository;
    private final SubmissionService submissionService;
    private final com.exam.repository.ExamRepository examRepository;

    public IntegrityService(SubmissionRepository submissionRepository, SubmissionService submissionService, com.exam.repository.ExamRepository examRepository) {
        this.submissionRepository = submissionRepository;
        this.submissionService = submissionService;
        this.examRepository = examRepository;
    }

    /**
     * Post-exam settlement (SM-1..SM-3). Marks the exam as closed and returns an
     * integer-only summary. This writes ONLY the exam closing state
     * ({@code settled=true} + {@code state=SETTLED}); it never modifies any
     * student score, teacher comment or grading result (SM-2 / IG-6).
     *
     * <p>Reuses the round-3 integrity data source (this same service's
     * {@link #getIntegrityFeed}/{@code cheatingLogs} parsing) rather than
     * recomputing aggregates elsewhere (SM-6).
     *
     * @param examId the exam id to settle
     * @return the integer settlement summary
     */
    @org.springframework.transaction.annotation.Transactional
    public com.exam.dto.SettlementSummary settleSession(Long examId) {
        com.exam.entity.Exam exam = examRepository.findById(examId)
                .orElseThrow(() -> new RuntimeException("Exam not found"));

        List<Submission> submissions = submissionRepository.findByExamId(examId);
        List<IntegrityFeedItem> feed = getIntegrityFeed(examId);

        int totalStudents = submissions.size();
        int heartbeatForcedCount = 0;
        int proctorForcedCount = 0;
        for (Submission s : submissions) {
            String logs = s.getCheatingLogs();
            if (logs == null) continue;
            // 心跳达到上限的强制交卷：第二轮 HEARTBEAT_FAIL 记录到达 5 次 (APP-017)
            if (parseHeartbeatFailCount(logs) >= 5) heartbeatForcedCount++;
            // 教师强制结束：第三轮 PROCTOR_FORCE_SUBMIT 日志 (IG-LOG-021)
            if (logs.contains("PROCTOR_FORCE_SUBMIT")) proctorForcedCount++;
        }
        int highRiskCount = (int) feed.stream()
                .filter(i -> i.getRiskScore() != null && i.getRiskScore() >= THRESHOLD_HIGH)
                .count();

        // SM-2：仅写收场状态，不动任何得分/评语
        exam.setSettled(true);
        exam.setState("SETTLED");
        examRepository.save(exam);

        return new com.exam.dto.SettlementSummary(
                totalStudents, heartbeatForcedCount, proctorForcedCount, highRiskCount);
    }

    /**
     * Teacher-triggered force-end of a student's exam (IG-5 / IG-APP-074). This
     * reuses the round-1 locked forced-submit entry {@link SubmissionService#submitExam}
     * — it does NOT introduce a new submit/grading path — and then appends a
     * {@code PROCTOR_FORCE_SUBMIT} entry to the student's cheating logs (IG-LOG-021).
     *
     * <p>Because in-progress answers live client-side (round-1 local progress),
     * a force-end finalizes with whatever answers are supplied (typically empty),
     * matching the existing submit semantics without altering them (IG-TEST-006).
     *
     * @param examId the exam id
     * @param studentUsername the target student's username
     * @param answers the answers to finalize with (may be empty)
     * @return the finalized submission
     */
    @org.springframework.transaction.annotation.Transactional
    public Submission proctorForceSubmit(Long examId, String studentUsername,
                                         java.util.Map<Long, String> answers) {
        Submission submission = submissionService.submitExam(
                examId, answers != null ? answers : java.util.Collections.emptyMap(), studentUsername);

        String logEntry = String.format("[%s] %s: %s",
                java.time.LocalDateTime.now(), "PROCTOR_FORCE_SUBMIT",
                "教师强制结束该生考试");
        if (submission.getCheatingLogs() == null) {
            submission.setCheatingLogs(logEntry);
        } else {
            submission.setCheatingLogs(submission.getCheatingLogs() + "\n" + logEntry);
        }
        return submissionRepository.save(submission);
    }
    /**
     * Builds the integrity feed for an exam. Returns one row per submission of
     * this exam (进行中或本场相关学生, IG-API-016).
     *
     * @param examId the exam id
     * @return the list of per-student integrity rows
     */
    public List<IntegrityFeedItem> getIntegrityFeed(Long examId) {
        List<Submission> submissions = submissionRepository.findByExamId(examId);
        List<IntegrityFeedItem> feed = new ArrayList<>();
        for (Submission s : submissions) {
            int tabSwitch = s.getTabSwitchCount() != null ? s.getTabSwitchCount() : 0;
            int hbFail = parseHeartbeatFailCount(s.getCheatingLogs());
            boolean inGrace = isInGrace(s, hbFail);
            int risk = computeRiskScore(tabSwitch, hbFail, inGrace);
            String label = statusLabel(risk);
            feed.add(new IntegrityFeedItem(
                    s.getStudent() != null ? s.getStudent().getId() : null,
                    s.getStudent() != null ? s.getStudent().getUsername() : null,
                    tabSwitch, hbFail, risk, label));
        }
        return feed;
    }

    /**
     * Computes the integer risk score (IG-SEED-011):
     * {@code tabSwitch*3 + heartbeatFail*5 + (inGrace?1:0)*8}.
     *
     * @param tabSwitchCount tab-switch count
     * @param heartbeatFailCount consecutive heartbeat-failure count
     * @param inGrace whether the student is currently within the resume grace window
     * @return the integer risk score
     */
    public int computeRiskScore(int tabSwitchCount, int heartbeatFailCount, boolean inGrace) {
        return tabSwitchCount * WEIGHT_TAB_SWITCH
                + heartbeatFailCount * WEIGHT_HEARTBEAT_FAIL
                + (inGrace ? WEIGHT_IN_GRACE : 0);
    }

    /**
     * Maps a risk score to its Chinese status label (IG-APP-029): {@code >=70}
     * 「高风险」, {@code >=40}「关注」, otherwise「正常」.
     *
     * @param riskScore the integer risk score
     * @return the Chinese status label
     */
    public String statusLabel(int riskScore) {
        if (riskScore >= THRESHOLD_HIGH) return "高风险";
        if (riskScore >= THRESHOLD_ATTENTION) return "关注";
        return "正常";
    }

    /**
     * Extracts the largest {@code 连续失败次数=N} value recorded in the cheating
     * logs, reusing the second-round heartbeat-failure signal (IG-APP-051).
     *
     * @param cheatingLogs the raw cheating-log text (may be {@code null})
     * @return the highest recorded consecutive-failure count, or 0 when none
     */
    public int parseHeartbeatFailCount(String cheatingLogs) {
        if (cheatingLogs == null || cheatingLogs.isEmpty()) return 0;
        int max = 0;
        Matcher m = HEARTBEAT_FAIL_PATTERN.matcher(cheatingLogs);
        while (m.find()) {
            try {
                max = Math.max(max, Integer.parseInt(m.group(1)));
            } catch (NumberFormatException ignored) {}
        }
        return max;
    }

    /**
     * Server-side proxy for "within resume grace" (IG-SEED-011 weight): a still
     * IN_PROGRESS submission that has recorded heartbeat failures but not yet hit
     * the second-round 5-failure forced-submit limit is treated as in grace.
     *
     * @param submission the submission
     * @param heartbeatFailCount the parsed consecutive-failure count
     * @return whether the student is considered within the grace window
     */
    public boolean isInGrace(Submission submission, int heartbeatFailCount) {
        return "IN_PROGRESS".equals(submission.getState())
                && heartbeatFailCount >= 1 && heartbeatFailCount < 5;
    }

    /**
     * Exports the integrity feed to CSV with a UTF-8 BOM (IG-EXPORT-005).
     *
     * @param examId the exam id
     * @return CSV bytes (UTF-8, BOM-prefixed)
     */
    public byte[] exportIntegrityCsv(Long examId) {
        List<IntegrityFeedItem> feed = getIntegrityFeed(examId);
        StringBuilder sb = new StringBuilder();
        sb.append("\uFEFF"); // UTF-8 BOM for Excel
        sb.append("学号,切屏次数,心跳失败次数,风险分,状态\n");
        for (IntegrityFeedItem item : feed) {
            sb.append(item.getUsername()).append(",")
              .append(item.getTabSwitchCount()).append(",")
              .append(item.getHeartbeatFailCount()).append(",")
              .append(item.getRiskScore()).append(",")
              .append(item.getStatusLabel()).append("\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }
}
