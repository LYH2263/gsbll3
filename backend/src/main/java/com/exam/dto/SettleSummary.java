package com.exam.dto;

import lombok.Data;

/**
 * Round 4 (SM-3): Response payload for POST /api/exams/{examId}/settle-session.
 * All four summary fields are integers (not floats/doubles):
 * <ul>
 *   <li>{@code totalStudents} – total submissions recorded for the exam (all states).</li>
 *   <li>{@code heartbeatForcedCount} – submissions whose heartbeatFailCount reached 5 (round 2 limit).</li>
 *   <li>{@code proctorForcedCount} – submissions whose cheatingLogs contain PROCTOR_FORCE_SUBMIT (round 3).</li>
 *   <li>{@code highRiskCount} – submissions whose risk score (tab×3 + hbFail×5 + inGrace×8) reached 70 or more.</li>
 * </ul>
 * Field names are fixed by the SM contract and must not be renamed.
 */
@Data
public class SettleSummary {
    /** Total number of student submissions (any state) for the exam. */
    private Integer totalStudents;
    /** Number of students forced to submit by heartbeat failure (R2 FAIL_LIMIT=5). */
    private Integer heartbeatForcedCount;
    /** Number of students force-submitted by a proctor (R3 PROCTOR_FORCE_SUBMIT). */
    private Integer proctorForcedCount;
    /** Number of students with risk score ≥ 70 at settlement time. */
    private Integer highRiskCount;
}
