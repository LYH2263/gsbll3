package com.exam.dto;

import lombok.Data;

/**
 * Read-only summary DTO for the teacher integrity dashboard (IG-1 / IG-API-033).
 *
 * <p>All score fields are integer 「分」 per IG-DB-008 — no float or double is used.</p>
 *
 * <p>Risk score formula (IG-SEED-011):
 * {@code riskScore = tabSwitchCount*3 + heartbeatFailCount*5 + (inGraceResume ? 8 : 0)}</p>
 */
@Data
public class IntegrityStatus {
    private Long studentId;
    private String username;
    private String fullName;
    private Long submissionId;

    /** Number of tab-switch events recorded (integer). */
    private Integer tabSwitchCount;

    /** Consecutive heartbeat failure count at last check (integer). */
    private Integer heartbeatFailCount;

    /** Computed integer risk score (see class doc). */
    private Integer riskScore;

    /** Status label: 「正常」 / 「关注」 / 「高风险」 (IG-APP-029; threshold 40 / 70). */
    private String statusLabel;

    /** Whether the student is currently within the 180-second resume grace window. */
    private Boolean inGraceResume;
}
