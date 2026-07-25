package com.exam.dto;

import lombok.Data;

/**
 * Response DTO for exam settlement (SM-3).
 * All count fields are integers per SM-3 / IG-DB-008.
 */
@Data
public class SettlementResult {
    /** Total number of students who have a submission (any state) for this exam. */
    private Integer totalStudents;

    /** Number of students whose exam was ended by consecutive heartbeat failures (HEARTBEAT_FAIL logs). */
    private Integer heartbeatForcedCount;

    /** Number of students force-submitted by a proctor (PROCTOR_FORCE_SUBMIT logs). */
    private Integer proctorForcedCount;

    /** Number of students with risk score >= 70 (高风险) at settlement time. */
    private Integer highRiskCount;
}
