package com.exam.dto;

import lombok.Data;

/**
 * Read-only integrity-feed row for the teacher proctoring dashboard (IG-1).
 * Field names and types are fixed by IG-API-033:
 * studentId, username, tabSwitchCount, heartbeatFailCount, riskScore, statusLabel.
 * riskScore is an integer (IG-SEED-011, IG-DB-008):
 *   tabSwitchCount * 3 + heartbeatFailCount * 5 + (inGraceResume ? 8 : 0).
 * statusLabel is one of 「正常」/「关注」(>=40) /「高风险」(>=70) per IG-APP-029.
 */
@Data
public class IntegrityFeedItem {
    private Long studentId;
    private String username;
    private String fullName;
    private Integer tabSwitchCount;
    private Integer heartbeatFailCount;
    private Integer riskScore;
    private String statusLabel;
    private Long submissionId;
}
