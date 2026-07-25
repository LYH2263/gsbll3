package com.exam.dto;

/**
 * Post-exam settlement summary (SM-3).
 *
 * <p>Field set and integer types are fixed by SM-3: exactly {@code totalStudents},
 * {@code heartbeatForcedCount}, {@code proctorForcedCount}, {@code highRiskCount},
 * all integers (no float/double — consistent with IG-DB-008 and the round-4 ban).
 * Settlement never touches student scores/comments (SM-2 / IG-6 / API-077).
 */
public class SettlementSummary {
    private Integer totalStudents;
    private Integer heartbeatForcedCount;
    private Integer proctorForcedCount;
    private Integer highRiskCount;

    public SettlementSummary() {}

    /**
     * @param totalStudents number of submissions (participating students) in this exam
     * @param heartbeatForcedCount count of sessions force-submitted by the heartbeat limit (「网络异常达到上限」)
     * @param proctorForcedCount count of sessions force-ended by a teacher (PROCTOR_FORCE_SUBMIT)
     * @param highRiskCount count of students whose risk score reached the 高风险 threshold
     */
    public SettlementSummary(Integer totalStudents, Integer heartbeatForcedCount,
                             Integer proctorForcedCount, Integer highRiskCount) {
        this.totalStudents = totalStudents;
        this.heartbeatForcedCount = heartbeatForcedCount;
        this.proctorForcedCount = proctorForcedCount;
        this.highRiskCount = highRiskCount;
    }

    public Integer getTotalStudents() { return totalStudents; }
    public void setTotalStudents(Integer totalStudents) { this.totalStudents = totalStudents; }

    public Integer getHeartbeatForcedCount() { return heartbeatForcedCount; }
    public void setHeartbeatForcedCount(Integer heartbeatForcedCount) { this.heartbeatForcedCount = heartbeatForcedCount; }

    public Integer getProctorForcedCount() { return proctorForcedCount; }
    public void setProctorForcedCount(Integer proctorForcedCount) { this.proctorForcedCount = proctorForcedCount; }

    public Integer getHighRiskCount() { return highRiskCount; }
    public void setHighRiskCount(Integer highRiskCount) { this.highRiskCount = highRiskCount; }
}
