package com.exam.service;

import com.exam.dto.IntegrityStatus;
import com.exam.entity.Submission;
import org.springframework.stereotype.Component;

/**
 * Standalone utility for computing academic-integrity risk scores for in-progress exam
 * sessions. Kept as an independent component per IG-COMPAT-009 (parallel to
 * {@link AnswerGrader} and {@link QuestionShuffler} from rounds 1 & 2).
 *
 * <p>The risk score is an integer (IG-SEED-011 / IG-DB-008):
 * <pre>
 *   risk = tabSwitchCount * 3 + heartbeatFailCount * 5 + (inGraceResume ? 8 : 0)
 * </pre>
 *
 * <p>Status label thresholds (IG-APP-029):
 * <ul>
 *   <li>{@code risk >= 70} → 「高风险」</li>
 *   <li>{@code risk >= 40} → 「关注」</li>
 *   <li>otherwise → 「正常」</li>
 * </ul>
 */
@Component
public class IntegrityScorer {

    private static final int TAB_WEIGHT = 3;
    private static final int HEARTBEAT_FAIL_WEIGHT = 5;
    private static final int GRACE_RESUME_WEIGHT = 8;

    private static final int HIGH_RISK_THRESHOLD = 70;
    private static final int WATCH_THRESHOLD = 40;

    /**
     * Compute an {@link IntegrityStatus} record from an in-progress submission.
     *
     * @param s the IN_PROGRESS submission (must have exam and student fetched)
     * @return computed integrity status; never null
     */
    public IntegrityStatus score(Submission s) {
        IntegrityStatus status = new IntegrityStatus();
        status.setStudentId(s.getStudent().getId());
        status.setUsername(s.getStudent().getUsername());
        status.setFullName(s.getStudent().getFullName());
        status.setSubmissionId(s.getId());

        int tab = s.getTabSwitchCount() != null ? s.getTabSwitchCount() : 0;
        int hbFail = s.getHeartbeatFailCount() != null ? s.getHeartbeatFailCount() : 0;

        // A student is in the resume-grace window when heartbeat failures have been recorded
        // but the submission has not yet been force-finalized (i.e. heartbeatFailCount > 0).
        boolean inGrace = hbFail > 0;

        int risk = tab * TAB_WEIGHT + hbFail * HEARTBEAT_FAIL_WEIGHT + (inGrace ? GRACE_RESUME_WEIGHT : 0);

        status.setTabSwitchCount(tab);
        status.setHeartbeatFailCount(hbFail);
        status.setRiskScore(risk);
        status.setInGraceResume(inGrace);
        status.setStatusLabel(labelFor(risk));
        return status;
    }

    private String labelFor(int risk) {
        if (risk >= HIGH_RISK_THRESHOLD) return "高风险";
        if (risk >= WATCH_THRESHOLD) return "关注";
        return "正常";
    }
}
