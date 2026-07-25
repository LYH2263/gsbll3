package com.exam.dto;

/**
 * One row of the teacher integrity board (IG-1).
 *
 * <p>Field set is fixed by appendix clause IG-API-033 to exactly:
 * {@code studentId}, {@code username}, {@code tabSwitchCount},
 * {@code heartbeatFailCount}, {@code riskScore}, {@code statusLabel}.
 *
 * <p>{@code riskScore} is an integer (IG-DB-008 / IG-SEED-011); {@code statusLabel}
 * is Chinese-only (IG-APP-029).
 */
public class IntegrityFeedItem {
    private Long studentId;
    private String username;
    private Integer tabSwitchCount;
    private Integer heartbeatFailCount;
    private Integer riskScore;
    private String statusLabel;

    public IntegrityFeedItem() {}

    /**
     * @param studentId student primary key
     * @param username student username / 学号
     * @param tabSwitchCount tab-switch count sourced from the submission
     * @param heartbeatFailCount consecutive heartbeat-failure count parsed from cheating logs (IG-APP-051)
     * @param riskScore integer risk score (IG-SEED-011)
     * @param statusLabel Chinese status label 正常 / 关注 / 高风险 (IG-APP-029)
     */
    public IntegrityFeedItem(Long studentId, String username, Integer tabSwitchCount,
                             Integer heartbeatFailCount, Integer riskScore, String statusLabel) {
        this.studentId = studentId;
        this.username = username;
        this.tabSwitchCount = tabSwitchCount;
        this.heartbeatFailCount = heartbeatFailCount;
        this.riskScore = riskScore;
        this.statusLabel = statusLabel;
    }

    public Long getStudentId() { return studentId; }
    public void setStudentId(Long studentId) { this.studentId = studentId; }

    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }

    public Integer getTabSwitchCount() { return tabSwitchCount; }
    public void setTabSwitchCount(Integer tabSwitchCount) { this.tabSwitchCount = tabSwitchCount; }

    public Integer getHeartbeatFailCount() { return heartbeatFailCount; }
    public void setHeartbeatFailCount(Integer heartbeatFailCount) { this.heartbeatFailCount = heartbeatFailCount; }

    public Integer getRiskScore() { return riskScore; }
    public void setRiskScore(Integer riskScore) { this.riskScore = riskScore; }

    public String getStatusLabel() { return statusLabel; }
    public void setStatusLabel(String statusLabel) { this.statusLabel = statusLabel; }
}
